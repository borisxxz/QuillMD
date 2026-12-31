import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launchBuiltElectron, stopBuiltElectron } from './lib/electron-test-app.mjs'
import { sleep } from './lib/cdp.mjs'

const scratch = await mkdtemp(join(tmpdir(), 'quill-wiki-ui-'))
const profileDir = join(scratch, 'profile')
const a = join(scratch, '资料')
const b = join(scratch, '补充')
const source = join(a, '首页.md')
const text = '# Source\n\n[[./会议|Missing]] [[会议#结果|Choose]] [[外部|Other]] [[越界|Denied]]\n'
const shown = `[...document.querySelectorAll('.ProseMirror[data-horsemd-ready="true"]')].find(n => n.offsetParent)`
const dialog = `document.querySelector('dialog.wiki-choice[open]')`
const options = `[...document.querySelectorAll('.wiki-choice-options button')]`
let app
const waitFor = async (condition) => {
  for (let i = 0; i < 150; i++) {
    if (await app.evaluate(`Boolean(${condition})`)) return
    await sleep(100)
  }
  throw new Error('Timed out waiting for ' + condition)
}
const click = async (alias) => {
  const point = await app.evaluate(`(() => {
    const link = ${shown}.querySelectorAll('.hm-wiki-text')
    const node = [...link].find(el => el.textContent.endsWith(${JSON.stringify('|' + alias + ']]')}))
    const r = node.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })()`)
  for (const type of ['mousePressed', 'mouseReleased']) {
    await app.send('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1,
      modifiers: process.platform === 'darwin' ? 4 : 2 })
  }
}
const key = async (key, code) => {
  for (const type of ['keyDown', 'keyUp']) {
    await app.send('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: code,
      nativeVirtualKeyCode: code, text: key === 'Enter' && type === 'keyDown' ? '\r' : '' })
  }
}
try {
  for (const dir of [profileDir, join(a, 'A'), join(a, 'B'), b]) await mkdir(dir, { recursive: true })
  await writeFile(join(profileDir, 'offline-mode.json'), JSON.stringify({ offlineMode: true }))
  await writeFile(source, text)
  await writeFile(join(a, 'A', '会议.md'), '# First note\n\n## 结果\n')
  await writeFile(join(a, 'B', '会议.md'), '# Second note\n\n## 结果\n\n[[首页|Return]]\n')
  await writeFile(join(b, '外部.md'), '# Other root\n')
  await writeFile(join(scratch, '越界.md'), '# Outside all roots\n')
  app = await launchBuiltElectron({ profileDir, cleanProfile: false, port: 28800 + process.pid % 100 })
  const session = { folderRoots: [a, b], openPaths: [source], activePath: source, lang: 'zh', sidebarOpen: false }
  await app.send('Page.enable')
  await app.send('Page.addScriptToEvaluateOnNewDocument', { source: `
    localStorage.setItem('horsemd.onboarded.v1', '1')
    localStorage.setItem('horsemd.settings.v1', JSON.stringify({ restoreSession: true }))
    localStorage.setItem('minimd.session.v1', ${JSON.stringify(JSON.stringify(session))})
    window.addEventListener('hm:toast', e => { window.__wikiToast = e.detail })
  ` })
  await app.send('Page.reload')
  await sleep(500)
  const atSource = `${shown}?.textContent.includes('Source')`
  await waitFor(atSource)
  for (const alias of ['Missing', 'Denied']) {
    await app.evaluate('window.__wikiToast = null')
    await click(alias)
    await waitFor(`/未找到匹配|No matching Markdown/.test(window.__wikiToast)`)
    assert.equal(await app.evaluate(atSource), true)
  }
  await click('Choose')
  await waitFor(`${dialog} && ${options}.length === 2`)
  assert.equal(await app.evaluate(`${options}[0] === document.activeElement`), true)
  await key('Escape', 27)
  await waitFor(`!${dialog} && ${atSource}`)
  await click('Choose')
  await waitFor(dialog)
  await key('ArrowDown', 40)
  assert.equal(await app.evaluate(`${options}[1] === document.activeElement`), true)
  await key('Enter', 13)
  await waitFor(`${shown}?.textContent.includes('Second note')`)
  await click('Return')
  await waitFor(atSource)
  await click('Other')
  await waitFor(`${shown}?.textContent.includes('Other root')`)
  assert.equal(await readFile(source, 'utf8'), text)
  assert.equal(await app.evaluate(`!!document.querySelector('.status-dot.mod, .hm-save-fab')`), false)
  console.log('PASS wiki workspace UI: exact paths, parent excluded, modal keyboard choice and cross-root navigation')
} finally {
  if (app) await stopBuiltElectron(app, { removeProfile: true })
  await rm(scratch, { recursive: true, force: true })
}
