// Adapted from HorseMD 3e797a5 scripts/test-empty-line-breaks-ui.mjs (MIT).
// Synthetic drafts, real Shift+Enter input, no access to the user's profile.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { micromark } from 'micromark'
import { launchBuiltElectron, stopBuiltElectron } from './lib/electron-test-app.mjs'
import { sleep } from './lib/cdp.mjs'
import { pressKey, typeTextLikeUser } from './lib/human-input.mjs'

const baseline = process.env.QUILL_BREAKS_BASELINE === '1'
const only = process.env.QUILL_BREAKS_ONLY?.split(',')
const shift = { key: 'Enter', code: 'Enter', modifiers: 8 }
const back = { key: 'Backspace' }
const undo = { key: 'z', code: 'KeyZ', modifiers: process.platform === 'darwin' ? 4 : 2 }
const redo = { ...undo, modifiers: undo.modifiers | 8 }
const twoBreaks = 'one  \n\\\ntwo'
const cases = [
  ['double', 'one', 'one', [shift, shift, 'two'], twoBreaks, 2],
  ['middle', 'onetwo', 'one', [shift, shift], twoBreaks, 2],
  ['delete', 'one\nx\ntwo', 'x', [back], twoBreaks, 2],
  ['single', 'one', 'one', [shift, 'two'], 'one\ntwo', 0],
  ['third', 'one', 'one', [shift, shift, shift, 'two'], 'one  \n\\\n\\\ntwo', 3],
  ['existing', 'one\ntwo', 'one', [shift], twoBreaks, 2],
  ['undo', 'one\ntwo', 'one', [shift, undo, '!'], 'one!\ntwo', 0],
  ['redo', 'one\ntwo', 'one', [shift, undo, redo], twoBreaks, 2],
  ['legacy', 'one\n&#10;two', 'one', ['!'], 'one!\n&#10;two', 0],
  ['spaces', 'one  \ntwo', 'two', ['!'], 'one  \ntwo!', 1],
  ['slash', 'one\n\\\ntwo', 'two', ['!'], 'one\n\\\ntwo!', 1],
  ['quote', '> one', 'one', [shift, shift, 'two'], '> one  \n> \\\n> two', 2],
  ['list', '- one', 'one', [shift, shift, 'two'], '- one  \n  \\\n  two', 2],
  ['strong', '**one**two', 'one', [shift, shift], '**one**  \n\\\ntwo', 2],
  ['emphasis', '*one*two', 'one', [shift, shift], '*one*  \n\\\ntwo', 2],
  ['strike', '~~one~~two', 'one', [shift, shift], '~~one~~  \n\\\ntwo', 2],
  // Make the document dirty before pressing Shift+Enter so Save actually
  // runs even when the trailing breaks themselves have no source spelling.
  ['end', 'one', 'one', ['!', shift, shift, shift], 'one!', 0, true],
  ['end-slash', 'first\\\nsecond\n\none', 'one', ['!', shift, shift], 'first\\\nsecond\n\none!', 1, true],
  ['empty', 'x', 'x', [back, shift, shift], '', 0, true],
  ['vacant', 'x', 'x', [back, shift], '', 0, true],
  ['cleared', 'x', 'x', [back, shift, shift], '', 0, true],
  ['gaps', '\n\n\none\n\n\n\nnext', 'one', ['!'], '\n\n\none!\n\n\n\nnext', 0]
]
const port = Number(process.env.CDP_PORT || 31900 + process.pid % 200)
const root = await mkdtemp(join(tmpdir(), 'quill-breaks-'))
const profileDir = join(root, 'profile')
const files = []
const pm = `[...document.querySelectorAll('.ProseMirror')].find(e => e.offsetParent && e.isContentEditable)`
async function until(check, name) {
  for (let i = 0; i < 120; i++) {
    if (await check()) return
    await sleep(75)
  }
  throw new Error('Timeout: ' + name)
}

let app
async function open(profileDir) {
  await mkdir(profileDir)
  await writeFile(join(profileDir, 'offline-mode.json'), JSON.stringify({ offlineMode: true }))
  app = await launchBuiltElectron({ profileDir, port, cleanProfile: false, appArgs: [
    ...files.map(item => item.file), '--horsemd-input-trace', '--disable-background-networking',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'
  ] })
  // The startup file list is opened asynchronously and the last file wins.
  await until(() => app.evaluate(`document.querySelectorAll('.tab[title$=".md"]').length >= ${files.length} &&
    !!document.querySelector('.tab[title$="${files.at(-1).label}.md"]')`), 'all startup tabs')
  await sleep(250)
}
async function activate(label) {
  const tab = `document.querySelector('.tab[title$="${label}.md"]')`
  await until(() => app.evaluate(`!!${tab}`), 'tab ' + label)
  await app.evaluate(`${tab}.click()`)
  const active = `(${tab}).classList.contains('active') && (${pm})?.textContent.includes('AUDIT-${label}')`
  await until(() => app.evaluate(`${active} && !document.querySelector('.hm-save-fab')`), 'open ' + label)
  await sleep(180)
  assert.ok(await app.evaluate(active), 'fixture focus ' + label)
  return active
}
try {
  for (const eol of baseline ? ['\n'] : ['\n', '\r\n']) {
    for (const [name, before, at, steps, expected, br, edge] of baseline ? cases.slice(0, 4) : cases) {
      if (only && !only.includes(name)) continue
      const label = name + (eol === '\n' ? '-LF' : '-CRLF')
      const file = join(root, label + '.md')
      // Put the audit marker before a cleared final paragraph, so the
      // original file ends in its last character without a terminal LF.
      const prefix = name === 'cleared' ? 'AUDIT-' + label + '\n\n' : ''
      const tail = prefix ? '' : '\n\nAUDIT-' + label + '\n'
      const source = (prefix + before + tail).replaceAll('\n', eol)
      await writeFile(file, source)
      files.push({ label, file, source, at, steps, expected: (prefix + expected + tail).replaceAll('\n', eol), br, edge })
    }
  }
  assert.ok(files.length)
  await open(profileDir)
  const js = app.evaluate
  const failures = []
  for (const item of files) {
    const { label, file, source, at, steps, expected, br } = item
    const active = await activate(label)
    const before = await readFile(file)
    assert.deepEqual(before, Buffer.from(source))
    assert.ok(await js(`(() => {
      const editor = ${pm}
      const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT)
      while (walker.nextNode()) {
        const node = walker.currentNode
        const start = node.data.indexOf(${JSON.stringify(at)})
        if (start < 0) continue
        editor.focus()
        getSelection().collapse(node, start + ${at.length})
        document.dispatchEvent(new Event('selectionchange'))
        return true
      }
      return false
    })()`), 'caret ' + label)
    await sleep(110)
    for (const step of steps) {
      if (typeof step === 'string') await typeTextLikeUser(app.send, step)
      else await pressKey(app.send, step)
      await sleep(60)
    }
    await until(() => js(`!!document.querySelector('.hm-save-fab')`), 'dirty ' + label)
    assert.ok(await js(active), 'still editing ' + label)
    await js(`document.querySelector('.hm-save-fab').click()`)
    let dirty = true
    for (let count = 0; count < 40; count++) {
      if (!await js(`!!document.querySelector('.hm-save-fab')`)) { dirty = false; break }
      await sleep(60)
    }
    const debug = dirty && await js(`(() => {
      const editor = ${pm}
      return {
        html: editor?.querySelector('p')?.innerHTML,
        toast: [...document.querySelectorAll('.toast, .hm-toast, [role=alert]')].map(n => n.textContent),
        integrity: (window.__hmSourceIntegrityTrace || []).slice(-3).map(e => [e.ok, e.preservationReason, e.validationSite]),
        preserve: (window.__hmPreserveLog || []).slice(-2).map(e => e.reason)
      }
    })()`)
    item.shown = await js(`(${pm}).innerText`)
    item.bytes = await readFile(file)
    const saved = item.bytes.toString('utf8')
    const normalized = saved.replaceAll('\r\n', '\n')
    const breaks = (micromark(normalized).match(/<br\b/g) || []).length
    console.log(JSON.stringify({ label, before: before.toString('hex'), after: item.bytes.toString('hex'), saved, breaks, dirty, debug }))
    if (dirty || saved !== expected || breaks !== br) failures.push(label)
    if (dirty) break // a recovery notice may have taken focus
  }
  if (baseline) console.log('Baseline differences:', failures.join(', '))
  else {
    assert.deepEqual(failures, [])
    await stopBuiltElectron(app)
    assert.ok(app.child.exitCode != null || app.child.signalCode != null)
    await open(join(root, 'reopen'))
    for (const { label, file, bytes, shown, edge } of files) {
      await activate(label)
      const reopened = await app.evaluate(`(${pm}).innerText`)
      const visible = text => edge ? text.replace(/\n+/g, '\n').trim() : text
      assert.equal(visible(reopened), visible(shown), 'reopened display ' + label)
      assert.deepEqual(await readFile(file), bytes)
      console.log(JSON.stringify({ label, reopened: bytes.toString('hex') }))
    }
    console.log('PASS saved and reopened', files.length, 'synthetic documents with fresh offline profiles')
  }
} finally {
  await stopBuiltElectron(app)
  await rm(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 })
}
