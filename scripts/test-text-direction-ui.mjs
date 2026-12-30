// Run after a desktop build. No user profile, clipboard or existing document.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launchBuiltElectron, stopBuiltElectron } from './lib/electron-test-app.mjs'
import { chooseContextExportFormat } from './lib/context-menu.mjs'
import { sleep } from './lib/cdp.mjs'

const root = await mkdtemp(join(tmpdir(), 'quill-direction-'))
const profileDir = join(root, 'profile')
const file = join(root, 'directions.md')
const markdown = ['---', 'dir: ltr', '---', '', '# Directions', '', 'Hello 中文', '', 'שלום עולם', '',
  '```js', 'const x = 1', '```', ''].join('\r\n')
const editor = `[...document.querySelectorAll('.ProseMirror')].find(n => n.offsetParent)`
const source = `[...document.querySelectorAll('textarea.source-editor')].find(n => n.offsetParent)`
const layout = `document.querySelector('.hm-layout > .status-btn')`
const select = `document.querySelector('.hm-layout-pop select[data-text-direction]')`
let app
const waitFor = async (expr) => {
  for (let i = 0; i < 200; i++) {
    if (await app.evaluate(`Boolean(${expr})`)) return
    await sleep(150)
  }
  throw new Error('Timed out waiting for ' + expr)
}
const pick = async (value) => {
  await app.evaluate(`${layout}.click()`)
  await waitFor(select)
  await app.evaluate(`(() => {
    const control = ${select}
    if (!control.labels.length) throw new Error('Missing direction label')
    control.value = ${JSON.stringify(value)}
    control.dispatchEvent(new Event('change', { bubbles: true }))
  })()`)
  await app.evaluate(`${layout}.click()`)
}
const toggleSource = () => app.evaluate(`[...document.querySelectorAll('.statusbar button')].find(n => /源码|source/i.test(n.title)).click()`)
try {
  await mkdir(profileDir)
  await writeFile(join(profileDir, 'offline-mode.json'), JSON.stringify({ offlineMode: true }))
  await writeFile(file, markdown)
  app = await launchBuiltElectron({ profileDir, cleanProfile: false, port: 29600 + process.pid % 100, appArgs: [file] })
  await waitFor(`${editor}?.dir === 'ltr' && ${editor}.textContent.includes('Hello 中文')`)
  await pick('rtl')
  await waitFor(`${editor}?.dir === 'rtl'`)
  assert.equal(await app.evaluate(`getComputedStyle(${editor}.querySelector('.milkdown-code-block')).direction`), 'ltr')
  await toggleSource()
  await waitFor(`${source}?.dir === 'rtl'`)
  assert.equal(await app.evaluate(`${source}.value`), markdown.replaceAll('\r\n', '\n'))
  await pick('auto')
  await waitFor(`${source}?.dir === 'auto'`)
  await toggleSource()
  await waitFor(`${editor}?.dir === 'ltr'`)
  assert.equal(await app.evaluate(`Boolean(document.querySelector('.status-dot.mod, .hm-save-fab'))`), false)
  console.log('PASS source round trip, YAML direction restored, clean tab and code direction')

  await pick('rtl')
  await waitFor(`${editor}?.dir === 'rtl'`)
  const copied = await app.evaluate(`(() => {
    const node = ${editor}
    node.focus()
    getSelection().selectAllChildren(node)
    const data = new DataTransfer()
    node.dispatchEvent(new ClipboardEvent('copy', { clipboardData: data, bubbles: true, cancelable: true }))
    getSelection().collapse(node, 0)
    return data.getData('text/html')
  })()`)
  assert.match(copied, /<p\b[^>]*dir="rtl"/i)
  await app.evaluate('window.__HORSEMD_TEST_CAPTURE_PDF__ = true')
  const point = await app.evaluate(`(() => {
    const tab = [...document.querySelectorAll('.tab')].find(n => n.offsetParent && n.textContent.includes('directions'))
    const r = tab.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })()`)
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
    await app.send('Input.dispatchMouseEvent', { type, ...point, button: 'right', clickCount: 1 })
  }
  await chooseContextExportFormat(app.evaluate, 'PDF')
  await waitFor('window.__horsemdLastPdfPreview?.result?.ok === true')
  assert.match(await app.evaluate('window.__horsemdLastPdfPreview.source.html'), /<p\b[^>]*dir="rtl"/i)
  assert.equal(await readFile(file, 'utf8'), markdown)
  console.log('PASS rich clipboard and PDF snapshot retain the override, original CRLF file untouched')
} finally {
  if (app) await stopBuiltElectron(app, { removeProfile: true })
  await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 })
}
