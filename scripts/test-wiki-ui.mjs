import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launchBuiltElectron, stopBuiltElectron } from './lib/electron-test-app.mjs'
import { sleep } from './lib/cdp.mjs'

const root = await mkdtemp(join(tmpdir(), 'quill-workspace-'))
const profileDir = join(root, 'profile')
const file = join(root, 'A long research document with spaces and a date.md')
const text = '# QuillMD test document\n\n[[Notes#结果|Go]] and `[[ignored]]` and ![[embed]]\n'
const spacer = 'Text before the next heading.\n\n'.repeat(65)
const destination = `# Target document\n\n[[A long research document with spaces and a date#Absent|Missing]]\n\n${spacer}## 结果\n\n[[#Target document|Back]]\n\n${spacer}## 结果\n\n${spacer}`
let app
const waitFor = async (expr) => {
  for (let i = 0; i < 150; i++) {
    if (await app.evaluate(`Boolean(${expr})`)) return
    await sleep(100)
  }
  throw new Error('Timed out waiting for ' + expr)
}
const notes = join(root, 'Notes.md')
try {
  await mkdir(profileDir)
  await writeFile(join(profileDir, 'offline-mode.json'), JSON.stringify({ offlineMode: true }))
  await writeFile(file, text)
  await writeFile(notes, destination)
  app = await launchBuiltElectron({ profileDir, cleanProfile: false, port: 28500 + process.pid % 100, appArgs: [notes, file] })
  await waitFor(`[...document.querySelectorAll('.hm-wiki-text')].some(n => n.offsetParent)`)
  const links = await app.evaluate(`[...document.querySelectorAll('.hm-wiki-text')].filter(n => n.offsetParent).map(n => n.textContent)`)
  assert.deepEqual(links, ['[[Notes#结果|Go]]'])
  const clickLink = async (alias) => {
    const point = await app.evaluate(`(() => {
      const link = [...document.querySelectorAll('.hm-wiki-text')].find(n => n.offsetParent && n.textContent.endsWith(${JSON.stringify('|' + alias + ']]')}))
      const r = link.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    })()`)
    for (const type of ['mousePressed', 'mouseReleased']) {
      await app.send('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1, modifiers: process.platform === 'darwin' ? 4 : 2 })
    }
  }
  await clickLink('Go')
  await waitFor(`[...document.querySelectorAll('.ProseMirror')].some(n => n.offsetParent && n.textContent.includes('Target document'))`)
  const visible = (tag) => `(() => {
    const heading = [...document.querySelectorAll('.ProseMirror ' + ${JSON.stringify(tag)})].find(n => n.offsetParent)
    if (!heading) return false
    const rect = heading.getBoundingClientRect()
    const pane = heading.closest('.editor-scroll').getBoundingClientRect()
    return rect.top >= pane.top && rect.bottom <= pane.bottom
  })()`
  await waitFor(visible('h2'))
  await sleep(350)
  assert.ok(await app.evaluate(visible('h2')), 'first matching heading remains in view')
  await clickLink('Back')
  await waitFor(visible('h1'))
  await app.evaluate(`window.addEventListener('hm:toast', e => { window.__wikiToast = e.detail })`)
  await clickLink('Missing')
  await waitFor(`['本文中没有匹配的标题。', 'No matching heading in this document.'].includes(window.__wikiToast)`)
  await waitFor(`[...document.querySelectorAll('.ProseMirror')].some(n => n.offsetParent && n.textContent.includes('QuillMD test document'))`)
  await clickLink('Go')
  await waitFor(visible('h2'))
  await app.evaluate(`[...document.querySelectorAll('button')].find((n) => n.offsetParent && /大纲|Outline/i.test(n.title || n.getAttribute('aria-label') || ''))?.click()`)
  const toggle = '.wiki-incoming-head button:first-child'
  const row = '.wiki-incoming-list button'
  await waitFor(`document.querySelector('${toggle}')`)
  assert.equal(await app.evaluate(`document.querySelector('${toggle}').getAttribute('aria-expanded')`), 'false')
  await app.evaluate(`document.querySelector('${toggle}').focus()`)
  const enter = async () => {
    for (const type of ['keyDown', 'keyUp']) await app.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: type === 'keyDown' ? '\r' : '' })
  }
  await enter()
  await waitFor(`document.querySelector('${row}')`)
  assert.equal(await app.evaluate(`document.querySelectorAll('${row}').length`), 1)
  assert.equal(await app.evaluate(`document.querySelector('${row}').title`), file)
  assert.match(await app.evaluate(`document.querySelector('${row} small').textContent`), /3.*1/)
  assert.ok(await app.evaluate(`(() => { const n = document.querySelector('.wiki-incoming'); return n.scrollWidth <= n.clientWidth && n.offsetHeight > 44 })()`))
  await app.evaluate(`document.querySelector('.wiki-incoming-head button:last-child').click()`)
  await waitFor(`document.querySelector('${row}')`)
  await app.evaluate(`document.querySelector('${row}').focus()`)
  await enter()
  await waitFor(`[...document.querySelectorAll('.ProseMirror')].some(n => n.offsetParent && n.textContent.includes('QuillMD test document'))`)
  await waitFor(`document.querySelector('${toggle}')?.getAttribute('aria-expanded') === 'false'`)
  await app.evaluate(`document.querySelector('${toggle}').click()`)
  await waitFor(`document.querySelector('${row}')`)
  assert.equal(await app.evaluate(`document.querySelector('${row}').title`), notes)
  console.log('PASS keyboard backlinks, refresh, long names, source switch, stale results cleared')
  assert.equal(await readFile(notes, 'utf8'), destination)
  assert.equal(await readFile(file, 'utf8'), text)
  console.log('PASS cross-document and local wiki heading navigation, code and embeds skipped, file untouched')
} finally {
  if (app) await stopBuiltElectron(app, { removeProfile: true })
  await rm(root, { recursive: true, force: true })
}
