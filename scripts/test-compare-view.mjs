import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { readingView, acceptSnapshot } from '../src/renderer/src/components/compare/reading.js'
import { searchSnapshot } from '../src/renderer/src/components/compare/search.js'
import { createMenuHandlers, shouldBlockForSettings } from '../src/renderer/src/lib/menuHandlers.js'
import { COMMAND_BY_ID, isCommandAvailable } from '../src/renderer/src/lib/commands/command-definitions.js'

const render = (text) => renderToStaticMarkup(readingView(text, '图片'))
const markup = render([
  '# 标题', '', '正文 **bold** ~~del~~ `a < b`', '',
  '|Name|Count|', '|---|---|', '|Demo|42|', '',
  '> 阅读排版', '', '- [x] Done', '', '4. Four', '',
  '```js', 'const z = 12', '```'
].join('\n'))
for (const tag of ['h1', 'strong', 'del', 'code', 'table', 'th', 'td', 'blockquote', 'ul', 'ol', 'pre']) {
  assert.match(markup, new RegExp('<' + tag + '( |>)'))
}
assert.match(markup, /<ol start="4">/)
assert.match(markup, /☑ /)
assert.match(markup, /a &lt; b/)

const inert = render([
  '![caption](https://invalid.example/blocked.png)', '![file](file:///private.png)',
  '[external](javascript:alert%281%29)', '[link][target]', '![ref][target]', '',
  '[target]: https://invalid.example/hidden', '',
  '<img src="file:///blocked.png" onerror="alert(0)">', '',
  '<script>code()</script>', '', '<iframe src="https://invalid.example"></iframe>', '',
  '<style>body{display:none}</style>', '', '<input autofocus>'
].join('\n'))
assert.doesNotMatch(inert, /<(?:a|img|script|style|input|iframe|form|object|svg)\b/i)
assert.doesNotMatch(inert, /blocked\.png\)|private\.png|javascript:|invalid\.example\/hidden/)
assert.match(inert, /&lt;script&gt;/)
assert.match(inert, /图片 · caption/)
assert.match(inert, /图片 · ref/)
assert.match(inert, /external/)
assert.equal(readingView(' '.repeat(270000)), null)
assert.equal(readingView('> '.repeat(100) + 'nested'), null)
assert.equal(readingView('[target]: https:\/\/invalid.example'), null)
assert.equal(readingView(''), null)

// A long repeated word should not allocate a DOM Range per match.
let count = 0
const node = { ownerDocument: { createRange() {
  count++
  return {
    setStart(target, offset) { this.start = [target, offset] },
    setEnd(target, offset) { this.end = [target, offset] }
  }
} } }
const source = 'a'.repeat(16 * 1024 * 1024)
const hits = searchSnapshot({ text: source, spans: [{ from: 0, start: 0, end: source.length, node }] }, 'a')
assert.equal(hits.length, 10000)
assert.equal(hits.more, true)
assert.equal(count, 0)
assert.equal(hits.at(9999).start[1], 9999)
assert.equal(count, 1)
assert.equal(hits.at(10000), null)
const next = { ...node }
const across = searchSnapshot({ text: 'İAlpha', spans: [
  { from: 0, start: 0, end: 3, node },
  { from: 0, start: 3, end: 6, node: next }
] }, 'alpha').at(0)
assert.deepEqual(across.start, [node, 1])
assert.deepEqual(across.end, [next, 3])

const current = { revision: 2, markdown: 'alpha' }
const detached = { revision: 3, markdown: 'alpha', detached: true }
assert.equal(acceptSnapshot(null, current), current)
assert.equal(acceptSnapshot(current, null), current)
assert.equal(acceptSnapshot(current, { revision: 1, markdown: 'stale' }), current)
assert.equal(acceptSnapshot(current, { revision: 2, markdown: 'same' }), current)
assert.equal(acceptSnapshot(current, { revision: 8, markdown: null }), current)
assert.equal(acceptSnapshot(current, detached), detached)
assert.equal(acceptSnapshot(detached, { revision: 5, markdown: 'unrelated' }), detached)

const command = COMMAND_BY_ID['file.compareWindow']
assert.equal(shouldBlockForSettings(command.handler, 'settings'), true)
assert.equal(isCommandAvailable(command, { comparisonWindow: false }), false)
const calls = []
const handlers = createMenuHandlers({
  activeId: 'left', pickEditableId: () => 'right', isReadOnly: () => true,
  compareTab: (id) => calls.push(id)
})
handlers[command.handler]()
assert.deepEqual(calls, ['right'])

const html = readFileSync(new URL('../src/renderer/compare.html', import.meta.url), 'utf8')
for (const rule of ["default-src 'none'", "style-src 'self'", "script-src 'self'", "connect-src 'none'", "frame-src 'none'", "img-src 'none'"]) {
  assert.ok(html.includes(rule), rule)
}
assert.doesNotMatch(html, /unsafe-inline|unsafe-eval/)
console.log('PASS comparison view: inert Markdown/GFM, complexity fallback, 16 MiB search, revisions, detached state, split targeting and CSP')
