import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launchBuiltElectron, stopBuiltElectron } from './lib/electron-test-app.mjs'
import { sleep } from './lib/cdp.mjs'
import { pressKey, typeTextLikeUser } from './lib/human-input.mjs'

// Milkdown debounces markdownUpdated for 200ms. HorseMD must show unsaved state
// from the committed rich-editor input event instead of making people wait for
// source serialization. This deliberately checks disk, tab dot, source view,
// save, and an edit-revert sequence independently.
const dir = await mkdtemp(join(tmpdir(), 'quillmd-rich-dirty-'))
const file = join(dir, 'dirty-indicator.md')
const source = '# 未保存提示\n\n正文锚点。\n\ncat and cat and cat!\n'
const port = Number(process.env.CDP_PORT || 9874)

async function waitFor(check, message, attempts = 80, delay = 25) {
  for (let index = 0; index < attempts; index += 1) {
    const result = await check()
    if (result) return result
    await sleep(delay)
  }
  throw new Error(message)
}

async function putCaretAfter(evaluate, text) {
  const target = JSON.stringify(text)
  const placed = await evaluate(`(() => {
    const editor = [...document.querySelectorAll('.ProseMirror')].find((node) => node.offsetParent)
    if (!editor) return false
    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      const node = walker.currentNode
      const offset = node.nodeValue.indexOf(${target})
      if (offset < 0) continue
      const range = document.createRange()
      range.setStart(node, offset + ${target}.length)
      range.collapse(true)
      const selection = getSelection()
      selection.removeAllRanges()
      selection.addRange(range)
      editor.focus()
      return true
    }
    return false
  })()`)
  assert.equal(placed, true, `Could not place caret after ${text}`)
}

async function toggleSource(evaluate) {
  const toggled = await evaluate(`(() => {
    const button = [...document.querySelectorAll('.status-btn')]
      .find((node) => node.offsetParent && /源码|Source|Ctrl\\+\\/|⌘\\//.test(node.title || node.textContent || ''))
    button?.click()
    return Boolean(button)
  })()`)
  assert.equal(toggled, true, 'Could not find the rich/source toggle')
}

// Run before any typing in the editor. A recent editor keystroke would mask a
// FindBar transaction that skipped the user-edit notification.
async function checkRichReplace({ evaluate, send }) {
  const modifiers = await evaluate("navigator.platform.toLowerCase().includes('mac') ? 4 : 2")
  await pressKey(send, { key: 'f', code: 'KeyF', modifiers })
  await waitFor(() => evaluate(`!!document.querySelector('.findbar textarea') &&
    document.activeElement === document.querySelector('.findbar textarea')`), 'FindBar did not take focus')
  await typeTextLikeUser(send, 'cat')
  await waitFor(() => evaluate(`document.querySelector('.findbar-count')?.textContent === '1/3'`), 'Missing rich matches')
  const dirty = () => evaluate(`!!document.querySelector('.tab.active .tab-close.dirty')`)
  const replace = async (text, all) => {
    await evaluate(`document.querySelectorAll('.findbar textarea')[1].select()`)
    await typeTextLikeUser(send, text)
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('.findbar textarea'), t => t.value)`), ['cat', text])
    await evaluate(`document.querySelectorAll('.findbar-textbtn')[${all ? 1 : 0}].click()`)
  }
  assert.equal(await dirty(), false, 'Searching alone marked the tab dirty')
  await replace('cat', true)
  assert.equal(await dirty(), false, 'An identical replacement marked the tab dirty')
  await evaluate(`window.__originalConfirm = window.confirm
    window.__closeAttempts = 0
    window.confirm = () => { window.__closeAttempts++; return false }
    true`)
  let saved = source
  for (const all of [false, true]) {
    const expected = all ? saved.replaceAll('cat', 'dog') : saved.replace('cat', 'dog')
    await replace('dog', all)
    assert.equal(await dirty(), true, 'Rich replacement did not immediately mark the tab dirty')
    assert.ok(await evaluate(`!!document.querySelector('.hm-save-fab')`), 'Replace did not enable Save')
    const attempts = await evaluate('window.__closeAttempts')
    if (all) {
      await sleep(400)
      await evaluate('window.api.windowClose()')
    } else {
      await evaluate(`document.querySelector('.tab.active .tab-close').click()`)
    }
    await waitFor(() => evaluate(`window.__closeAttempts > ${attempts}`), 'Close skipped the unsaved changes prompt')
    assert.equal(await dirty(), true, 'Cancelling close lost the dirty state')
    assert.equal(await readFile(file, 'utf8'), saved, 'Replace or cancelled close wrote to disk')
    await evaluate(`document.querySelector('.hm-save-fab').click()`)
    await waitFor(async () => !(await dirty()), 'Save did not clear the replacement dirty state')
    assert.equal(await readFile(file, 'utf8'), expected, 'Saved replacement differs from the displayed edit')
    saved = expected
  }
  await evaluate(`window.confirm = window.__originalConfirm
    document.querySelector('.findbar textarea').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
  await waitFor(() => evaluate(`!document.querySelector('.findbar')`), 'FindBar did not close')
  console.log('PASS rich replace: identical text stays clean, replace and replace-all prompt on close, cancel and save preserve edits')
  return saved
}

async function main() {
  const profileDir = join(dir, 'profile')
  await mkdir(profileDir)
  await writeFile(join(profileDir, 'offline-mode.json'), JSON.stringify({ offlineMode: true }))
  await writeFile(file, source, 'utf8')

  const app = await launchBuiltElectron({
    profileDir,
    cleanProfile: false,
    port,
    appArgs: [file]
  })
  try {
    const { evaluate, send } = app
    await waitFor(
      () => evaluate(`[...document.querySelectorAll('.ProseMirror')].some((node) => node.offsetParent && node.dataset.horsemdReady === 'true')`),
      'Rich editor did not become ready for input'
    )
    const saved = await checkRichReplace(app)
    await putCaretAfter(evaluate, '正文锚点。')

    const startedAt = performance.now()
    await typeTextLikeUser(send, 'X')
    const dirtyAt = await waitFor(
      async () => (await evaluate(`!!document.querySelector('.tab-close.dirty')`)) ? performance.now() - startedAt : null,
      'Rich edit did not immediately show the dirty tab indicator',
      8,
      20
    )
    assert.ok(dirtyAt < 180, `Dirty indicator took ${Math.round(dirtyAt)}ms; it should not wait for Milkdown's 200ms serializer debounce`)
    assert.ok(await evaluate(`!!document.querySelector('.hm-save-fab')`), 'Save action was not available while rich serialization was pending')
    assert.ok(await evaluate(`document.querySelector('.statusbar')?.textContent.includes('已修改')`), 'Status bar did not immediately show 已修改')
    assert.equal(await readFile(file, 'utf8'), saved, 'Rich edit unexpectedly auto-saved to disk')

    // The delayed source-preserving markdown still becomes authoritative.
    await sleep(300)
    await toggleSource(evaluate)
    const sourceValue = await waitFor(() => evaluate(`
      [...document.querySelectorAll('textarea.source-editor')].find((node) => node.offsetParent)?.value ?? null
    `), 'Source mode did not become visible')
    assert.ok(sourceValue.includes('正文锚点。X'), 'Delayed rich markdown did not reach source mode')
    await toggleSource(evaluate)

    // Explicit Save, not the dirty hint, is the only disk-writing boundary.
    await evaluate(`document.querySelector('.hm-save-fab')?.click()`)
    await waitFor(async () => (await readFile(file, 'utf8')).includes('正文锚点。X'), 'Explicit save did not write rich edit')
    await waitFor(() => evaluate(`!document.querySelector('.tab-close.dirty')`), 'Dirty indicator remained after saving')

    // A fast edit-and-revert first shows feedback, then clears once the delayed
    // serializer proves that content once again equals the saved source.
    await putCaretAfter(evaluate, '正文锚点。X')
    await typeTextLikeUser(send, 'Y')
    await waitFor(() => evaluate(`!!document.querySelector('.tab-close.dirty')`), 'Re-edit did not show dirty indicator')
    await pressKey(send, { key: 'Backspace', code: 'Backspace' })
    await waitFor(() => evaluate(`!document.querySelector('.tab-close.dirty')`), 'Dirty indicator did not clear after reverting to saved content', 40, 25)
    assert.equal(await readFile(file, 'utf8'), saved.replace('正文锚点。', '正文锚点。X'), 'Edit-revert unexpectedly changed disk content')

    console.log(`PASS rich dirty indicator UI: immediate ${Math.round(dirtyAt)}ms feedback, no auto-save, delayed source preservation, explicit save, and edit-revert clearing`)
  } finally {
    await stopBuiltElectron(app, { removeProfile: true })
    await rm(dir, { recursive: true, force: true })
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
