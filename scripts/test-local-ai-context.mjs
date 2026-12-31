import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { copyToClipboard } from '../src/renderer/src/ui.js'
import { mountEditorInputTrace } from '../src/renderer/src/components/editor-input-trace.js'
import {
  appendMessage, estimateTokens, MESSAGE_COUNT, MESSAGE_LIMIT, newLocalContext,
  previewContext, readLocalSelection, removeMessage, summariseMessages
} from '../src/renderer/src/lib/local-ai-context.js'

const fresh = newLocalContext()
assert.deepEqual(previewContext(fresh), { text: '', low: 0, high: 0, remaining: 8192 })
assert.deepEqual(estimateTokens('中文AB😃'), { low: 2, high: 4 })
assert.deepEqual(estimateTokens('abc123'), { low: 2, high: 3 })
assert.deepEqual(estimateTokens('汉字한글'), { low: 2, high: 4 })
for (const text of ['', ' \n ', null, { content: 'text' }, '\ud834', 'bad\0text']) {
  assert.ok(appendMessage(fresh, 'user', text).error)
}
assert.equal(appendMessage(fresh, 'system', 'system').error, 'invalid')
assert.equal(appendMessage(fresh, 'user', '字'.repeat(MESSAGE_LIMIT + 1)).error, 'tooLong')
const full = Array.from({ length: MESSAGE_COUNT }).reduce(c => appendMessage(c, 'user', 'x'), fresh)
assert.equal(appendMessage(full, 'assistant', 'x').error, 'full')
const huge = '字'.repeat(MESSAGE_LIMIT)
const large = [1, 2, 3].reduce(c => appendMessage(c, 'user', huge), fresh)
assert.equal(appendMessage(large, 'user', huge).error, 'full')
assert.ok(previewContext(large).remaining < 0)
assert.equal(previewContext(large).text.split('字').length - 1, 3 * MESSAGE_LIMIT)

const first = appendMessage(fresh, 'selection', '  Selected text\n'.repeat(12))
const second = appendMessage(first, 'assistant', '  Manual reply\n')
const third = appendMessage(second, 'user', 'next')
const original = previewContext(third)
assert.equal(original.text, '[selection]\n' + '  Selected text\n'.repeat(12) + '\n\n[assistant]\n  Manual reply\n\n\n[user]\nnext')
assert.equal(original.high, estimateTokens(original.text).high)
assert.deepEqual(fresh.messages, [])
for (const n of [0, -1, 0.5, 3, NaN, Infinity]) {
  assert.equal(summariseMessages(third, n, 'short').error, 'range')
}
assert.equal(summariseMessages(third, 1, ' ').error, 'empty')
assert.equal(summariseMessages(third, 1, huge).error, 'longSummary')
const compact = summariseMessages(third, 2, 'brief')
assert.equal(previewContext(compact).text, '[summary]\nbrief\n\n[user]\nnext')
assert.equal(removeMessage(compact, 0), compact)
assert.deepEqual(previewContext({ ...compact, summary: null }), original)
assert.equal(removeMessage(third, 1).messages.length, 2)
assert.equal(third.messages.length, 3)
const fourth = appendMessage(compact, 'assistant', 'more')
assert.equal(previewContext(fourth).text, '[summary]\nbrief\n\n[user]\nnext\n\n[assistant]\nmore')
assert.deepEqual(fourth.messages.slice(0, 3), third.messages)

let reads = 0
const ta = { get value() { reads++; return 'no WORD hidden' }, selectionStart: 3, selectionEnd: 7 }
const view = {
  selection: { from: 5, to: 8, empty: false },
  doc: { textBetween(...args) { assert.deepEqual(args, [5, 8, '\n']); reads++; return '文\n字' } }
}
const options = {
  outlineId: 'right', outlineSourceMode: true,
  sourceTextareas: { current: { right: ta } },
  editorApis: { current: { right: { getView: () => ({ state: view }) } } }
}
assert.equal(readLocalSelection('left', options).error, 'noSelection')
assert.equal(reads, 0)
assert.deepEqual(readLocalSelection('right', options), { text: 'WORD' })
assert.equal(reads, 1)
ta.selectionEnd = 3
assert.equal(readLocalSelection('right', options).error, 'noSelection')
ta.selectionEnd = MESSAGE_LIMIT + 4
assert.equal(readLocalSelection('right', options).error, 'tooLong')
assert.equal(reads, 1)
options.outlineSourceMode = false
assert.deepEqual(readLocalSelection('right', options), { text: '文\n字' })
view.selection.empty = true
assert.equal(readLocalSelection('right', options).error, 'noSelection')
options.editorApis.current.right = null
assert.equal(readLocalSelection('right', options).error, 'noSelection')
assert.equal(reads, 2)

// Renderer networking, storage and the global bridge stay outside these
// modules. Only the injected local chat API and explicit copy helper are used.
for (const path of ['lib/local-ai-context.js', 'hooks/useLocalAiContext.jsx', 'components/LocalAiContext.jsx',
  'lib/local-model-chat.js', 'components/LocalModelChat.jsx']) {
  const code = await readFile(new URL('../src/renderer/src/' + path, import.meta.url), 'utf8')
  assert.doesNotMatch(code, /\b(?:fetch|WebSocket|XMLHttpRequest|localStorage|sessionStorage|indexedDB|dangerouslySetInnerHTML|innerHTML|getMarkdown|replaceMarkdown|navigator|window\.api)\b/)
}
// This is a Node process with a fake write-only bridge. The clipboard
// fallback must never run, including after an explicit bridge refusal.
assert.equal(typeof window, 'undefined')
const written = []
globalThis.window = { api: { copyText: text => written.push(text) }, dispatchEvent() {} }
try {
  assert.equal(await copyToClipboard(previewContext(compact).text, 'done'), true)
  assert.deepEqual(written, ['[summary]\nbrief\n\n[user]\nnext'])
  window.api.copyText = () => false
  assert.equal(await copyToClipboard(original.text, 'done'), false)
  assert.equal(written.length, 1)
} finally {
  delete globalThis.window
}
// Explicit input diagnostics must not snapshot a click inside the organizer.
const traces = []
const cleanups = []
const doc = new EventTarget()
globalThis.window = { api: { inputTraceEnabled: true, writeInputTrace: event => traces.push(event) } }
globalThis.document = doc
globalThis.Element = class {}
try {
  mountEditorInputTrace({ host: new EventTarget(), view: null, cleanups })
  assert.equal(traces.shift().type, 'input-trace-mounted')
  doc.closest = selector => selector === '.local-ai'
  doc.dispatchEvent(new Event('click'))
  assert.equal(traces.length, 0)
  doc.closest = () => null
  doc.dispatchEvent(new Event('click'))
  assert.equal(traces.length, 1)
  assert.equal(traces[0].type, 'click')
} finally {
  for (const cleanup of cleanups) cleanup()
  delete globalThis.Element
  delete globalThis.document
  delete globalThis.window
}
console.log('PASS local AI context: role and length guards, estimates, non-destructive summaries, pane isolation, local-only boundary')
await import('./test-local-model-chat.mjs')
