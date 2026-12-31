import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launchBuiltElectron, stopBuiltElectron } from './lib/electron-test-app.mjs'

// Synthetic documents only. The isolated main process starts offline. Inspect
// the actual preview and copy button state without touching the OS clipboard.
async function runInRenderer() {
  const check = (condition, message) => {
    if (!condition) throw new Error(message)
  }
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
  const until = async (query, message) => {
    for (let i = 0; i < 100; i++) {
      const value = query()
      if (value) return value
      await wait(40)
    }
    throw new Error(message)
  }
  const visible = selector => [...document.querySelectorAll(selector)].find(el => el.offsetParent)
  const tab = name => [...document.querySelectorAll('.tab')].find(el => el.querySelector('.tab-title')?.textContent.includes(name))
  const current = () => document.querySelector('dialog.local-ai[open]')
  const field = key => current()?.querySelector('[data-ai="' + key + '"]')
  const click = async (element) => {
    check(element && !element.disabled, 'Expected available control')
    element.click()
    await wait(50)
  }
  const open = async (selection = false) => {
    const button = [...document.querySelectorAll('button')].find(el => el.offsetParent && /命令面板|Command Palette/i.test(el.title))
    check(button, 'Missing command palette button')
    await click(button)
    const command = await until(() => [...document.querySelectorAll('.pi-title')].find(el =>
      (selection ? /AI · 用当前选区|AI chat with selection/ : /AI 对话整理|AI chat organizer/).test(el.textContent)
    ), 'Missing AI command')
    await click(command.closest('.palette-item'))
    await until(current, 'Organizer did not open')
    check(current().scrollWidth <= current().clientWidth + 1, 'Unexpected horizontal overflow')
  }
  const set = async (name, value) => {
    const el = field(name)
    check(el, 'Missing ' + name)
    const select = el instanceof HTMLSelectElement
    const proto = select ? HTMLSelectElement.prototype : HTMLTextAreaElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value)
    el.dispatchEvent(new Event(select ? 'change' : 'input', { bubbles: true }))
    await wait(50)
  }
  const preview = () => field('preview').textContent
  check((await window.api.getOfflineMode()) === true, 'Offline mode required')
  await until(() => tab('sample-a') && tab('sample-b'), 'Synthetic tabs missing')
  await click(tab('sample-a'))
  const source = await until(() => visible('textarea.source-editor'), 'No source editor')
  const original = source.value
  source.focus()
  source.setSelectionRange(4, 12)
  await wait(100)
  await open()
  check(!field('selection') && !preview() && field('copy').disabled, 'Opening read a document')
  await set('draft', 'draft stays local')
  await click(field('model-open'))
  check(!field('model-port').value && !field('model-name').value, 'Unexpected model defaults')
  check(!field('model-history').checked && field('model-review').disabled && field('model-status').textContent,
    'Offline model action enabled or missing offline explanation')
  check(!field('model-send'), 'Send action exposed before review')
  await click(field('model-back'))
  check(!preview() && field('draft').value === 'draft stays local', 'Model pane modified the draft')
  await click(field('close'))
  await open(true)
  check(current().querySelector('.lai-selection pre')?.textContent === 'selected', 'Wrong source selection')
  check(!preview(), 'Selection added without confirmation')
  await click(field('selection'))
  check(preview() === '[selection]\nselected', 'Selection copied extra text')
  check(field('draft').value === 'draft stays local', 'Selection replaced draft')
  await set('draft', '问题'.repeat(2200))
  await click(field('add'))
  await set('budget', '4096')
  check(field('copy').disabled && preview().endsWith('问题'.repeat(2200)), 'Overflow was truncated or allowed')
  await set('role', 'assistant')
  await set('draft', '<img src="about:blank"> mock reply')
  await click(field('add'))
  const before = preview()
  check(!current().querySelector('img') && before.includes('[assistant]'), 'Unsafe rich content or missing role')
  await click(field('summarise'))
  await set('count', '2')
  await set('summary', '合成摘要')
  await click(field('apply'))
  check(preview() === '[summary]\n合成摘要\n\n[assistant]\n<img src="about:blank"> mock reply', 'Unexpected summary')
  check(!field('copy').disabled && !field('remove'), 'Summary did not protect originals')
  await click(field('restore'))
  check(preview() === before, 'Restore discarded messages')
  await set('draft', 'A private synthetic note')
  await click(field('model-open'))
  await click(field('close'))
  check(source.value === original && source.selectionStart === 4 && source.selectionEnd === 12, 'Changed source or selection')
  await click(tab('sample-b'))
  const editor = await until(() => visible('.ProseMirror[data-horsemd-ready="true"]'), 'Rich editor not ready')
  await open()
  check(!preview() && !field('draft').value, 'Found state from another document')
  await click(field('close'))
  const node = editor.querySelector('p')?.firstChild
  check(node?.nodeType === Node.TEXT_NODE, 'Missing rich text fixture')
  editor.focus()
  window.getSelection().setBaseAndExtent(node, 4, node, 8)
  await wait(180)
  await open(true)
  check(current().querySelector('.lai-selection pre')?.textContent === 'rich', 'Wrong rich selection')
  await click(field('close'))
  await click(tab('sample-a'))
  await open()
  check(preview() === before && field('draft').value === 'A private synthetic note', 'Lost original state on tab switch')
  await click(field('clear'))
  check(preview() === before, 'Cleared without confirmation')
  await click(field('confirm'))
  check(!preview() && !field('draft').value && field('copy').disabled, 'Clear failed')
  await set('draft', 'temporary local note')
  await click(field('add'))
  await set('draft', 'temporary local draft')
  await click(field('close'))
  await click(tab('sample-a').querySelector('.tab-close'))
  await until(() => !tab('sample-a'), 'Tab did not close')
  const home = [...document.querySelectorAll('button')].find(el => el.offsetParent && /^(主页|Home)$/.test(el.title))
  await click(home)
  const recent = await until(() => [...document.querySelectorAll('.recent-open')].find(el =>
    el.querySelector('.recent-name')?.textContent === 'sample-a.txt'
  ), 'Synthetic recent item unavailable')
  await click(recent)
  const reopened = await until(() => tab('sample-a') && visible('textarea.source-editor'), 'Document did not reopen')
  reopened.focus()
  reopened.setSelectionRange(2, 2)
  await open(true)
  check(!field('selection') && current().querySelector('[role="status"]')?.textContent, 'Missing empty-selection warning')
  check(!preview() && !field('draft').value, 'Closed tab retained conversation')
  await set('draft', 'a'.repeat(300))
  await click(field('add'))
  return true
}

const root = await mkdtemp(join(tmpdir(), 'quillmd-local-ai-'))
const profileDir = join(root, 'profile')
const source = join(root, 'sample-a.txt')
const rich = join(root, 'sample-b.md')
let app
try {
  await mkdir(profileDir)
  await writeFile(join(profileDir, 'offline-mode.json'), JSON.stringify({ offlineMode: true }))
  await writeFile(source, 'abc selected after')
  await writeFile(rich, 'abc rich after')
  app = await launchBuiltElectron({
    profileDir, cleanProfile: false, port: 24900 + process.pid % 100,
    appArgs: [source, rich]
  })
  assert.equal(await app.evaluate('(' + runInRenderer.toString() + ')()'), true)
  await app.send('Emulation.setDeviceMetricsOverride', {
    width: 320, height: 560, deviceScaleFactor: 1, mobile: false
  })
  const narrow = await app.evaluate('(' + (async () => {
    await new Promise(resolve => setTimeout(resolve, 150))
    const dialog = document.querySelector('dialog.local-ai[open]')
    const fits = dialog.clientWidth <= 320 && dialog.scrollWidth <= dialog.clientWidth + 1 &&
      [...dialog.querySelectorAll('pre')].every(el => el.scrollWidth <= el.clientWidth + 1)
    dialog.querySelector('[data-ai="close"]').click()
    return fits
  }).toString() + ')()')
  assert.ok(narrow, 'Organizer overflows at 320 CSS px')
  assert.equal(await readFile(source, 'utf8'), 'abc selected after')
  assert.equal(await readFile(rich, 'utf8'), 'abc rich after')
  console.log('PASS offline local AI organizer: two pane types, opt-in selection, tab isolation and reopen, budget, preview, restore, clear and 320px layout')
} finally {
  if (app) await stopBuiltElectron(app, { removeProfile: true })
  await rm(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 })
}
