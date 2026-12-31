// Cold viewport, code/prose order, capture groups, undo and exact bytes.
// Run after npm run build. All documents and settings live under tmpdir().
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { launchBuiltElectron, stopBuiltElectron } from './lib/electron-test-app.mjs'
import { pressKey } from './lib/human-input.mjs'
import { sleep } from './lib/cdp.mjs'

const root = await mkdtemp(join(tmpdir(), 'quillmd-long-code-'))
const file = join(root, 'search.md')
const port = Number(process.env.CDP_PORT || 32800 + process.pid % 500)
const lines = Array.from({ length: 400 }, (_, i) => 'value = ' + (i + 1))
lines[91] = 'probe-92'
lines[269] = 'İX! probe-270 🚀'
lines[398] = 'probe-399'
const original = ['# Before', '', 'Al**ph**a probe-1', '', '~~~python', ...lines, '~~~', '', 'After probe-500', ''].join('\r\n')
const query = 'probe-(\\d+)'
const expected = original.replace(/probe-(\d+)/g, 'item$1')
await writeFile(file, original)
const pm = '[...document.querySelectorAll(".ProseMirror")].find(n => n.offsetParent)'
const bar = 'document.querySelector(".findbar textarea")'
const count = 'document.querySelector(".findbar-count")?.textContent'
const source = '[...document.querySelectorAll("textarea.source-editor")].find(n => n.offsetParent)'
const focus = '.cm-editor .hm-find-mark.current'
let app
const js = expression => app.evaluate(expression)
const mod = process.platform === 'darwin' ? 4 : 2
const key = (key, code = key, modifiers = 0) => pressKey(app.send, { key, code, modifiers })
const until = async (test, message) => {
  for (let n = 0; n < 140; n++) {
    if (await test()) return
    await sleep(75)
  }
  throw Error(message + ' (count ' + await js(count) + ')')
}
const ready = (expression, message) => until(() => js('Boolean(' + expression + ')'), message)
async function launch(profile) {
  const profileDir = join(root, profile)
  await mkdir(profileDir)
  await writeFile(join(profileDir, 'offline-mode.json'), JSON.stringify({ offlineMode: true }))
  app = await launchBuiltElectron({
    profileDir, cleanProfile: false, port, background: true, inputTrace: true,
    appArgs: [file, '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost']
  })
  assert.equal(await js('window.api.getOfflineMode()'), true)
  await ready(pm + '?.textContent.includes("After ") && document.querySelector(".cm-line")', 'editor failed to load')
}
async function open() {
  await js(pm + '.focus()')
  await key('f', 'KeyF', mod)
  await ready(bar, 'find bar did not open')
}
async function close() {
  await js(bar + '.focus()')
  await key('Escape')
  await ready('!' + bar + ' && !document.querySelector(".hm-find-mark")', 'code decorations survived closing the bar')
}
async function input(value, i = 0) {
  // Fixture assignment drives React's existing textarea input listener.
  await js('(() => { const field = document.querySelectorAll(".findbar textarea")[' + i + ']; field.focus(); ' +
    'Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(field, ' + JSON.stringify(value) +
    '); field.dispatchEvent(new Event("input", { bubbles: true })) })()')
}
async function find(value, expectedCount) {
  await input(value)
  await ready(count + ' === ' + JSON.stringify(expectedCount), 'unexpected count for ' + value)
}
const button = i => js('document.querySelectorAll(".findbar-textbtn")[' + i + '].click()')
const lineInView = (value) => ready('(() => { const mark = document.querySelector(' + JSON.stringify(focus) + '); ' +
  'if (!mark) return false; const box = mark.getBoundingClientRect(); const clip = mark.closest(".editor-scroll").getBoundingClientRect(); ' +
  'return mark.closest(".cm-line")?.textContent.includes(' + JSON.stringify(value) + ') && box.height > 0 && ' +
  'box.top < Math.min(clip.bottom, innerHeight) && box.bottom > Math.max(clip.top, 0) })()', 'code hit not visible for ' + value)
const toggleRegex = () => js('document.querySelectorAll(".findbar-toggle")[2].click()')
try {
  await launch('edit')
  const drawn = await js('document.querySelectorAll(".cm-line").length')
  assert(drawn > 0 && drawn < 270)
  assert.equal(await js(pm + '.textContent.includes("probe-270")'), false)
  await open()
  await find('probe-270', '1/1')
  await lineInView('İX! probe-270 🚀')
  await find('Alpha', '1/1')
  await ready('[...(CSS.highlights.get("hm-find") || [])].some(r => r.toString() === "Alpha")', 'formatting split a prose hit')
  await toggleRegex()
  await find(query, '1/5')
  await key('Enter')
  await lineInView('probe-92')
  await key('Enter')
  await lineInView('probe-270')
  await key('Enter', 'Enter', 8)
  await lineInView('probe-92')
  assert.equal(await js(count), '2/5')
  assert.equal(await js('Boolean(document.querySelector(".hm-save-fab"))'), false)
  console.log('PASS off-screen code, cross-mark text and previous/next in document order', { drawn })

  await input('item$1', 1)
  await button(0)
  await ready('document.querySelector(".hm-save-fab") && ' + count + '?.endsWith("/4")', 'single replacement did not reduce matches')
  await close()
  await js(pm + '.focus()')
  await key('z', 'KeyZ', mod)
  await open()
  await find(query, '1/5')
  await input('item$1', 1)
  await button(1)
  await ready(count + ' === "0/0" && document.querySelector(".hm-save-fab")', 'bulk replacement did not update the document')
  await close()
  assert.equal(await readFile(file, 'utf8'), original)
  await js('document.querySelector(".hm-save-fab").click()')
  await until(async () => await readFile(file, 'utf8') === expected, 'saved bytes differed from the CRLF original with substitutions')
  await ready('!document.querySelector(".hm-save-fab")', 'document still dirty after saving')
  await stopBuiltElectron(app)
  app = null
  await launch('reopen')
  await open()
  await find('item270', '1/1')
  await lineInView('İX! item270 🚀')
  await close()
  await js('[...document.querySelectorAll(".status-btn")].find(n => /源码|Source/i.test(n.title)).click()')
  await ready(source + '?.value.includes("item270")', 'source view failed to open')
  assert.equal(await js(source + '.value'), expected.replaceAll('\r\n', '\n'))
  assert.equal(await readFile(file, 'utf8'), expected)
  console.log('PASS single replace, undo, regex replace-all, Unicode, CRLF, restart and exact source')
} finally {
  if (app) await stopBuiltElectron(app)
}
