import assert from 'node:assert/strict'
import { Schema } from '@milkdown/prose/model'
import { EditorState } from '@milkdown/prose/state'
import { history, undo, undoDepth } from '@milkdown/prose/history'
import { createDocumentDirections } from '../src/renderer/src/lib/document-directions.js'
import { applyTextDirection, textDirectionPlugin } from '../src/renderer/src/components/editor-text-direction.js'

const { directionOf, directionWeight, fileDirectionOf, frontmatterDirection, hasRtl, markdownDirection } =
  await import('../src/renderer/src/lib/text-direction.js')

const block = (text) => directionOf(directionWeight(text))
for (const [text, want] of [
  ['سلام دنیا', 'rtl'], ['שלום עולם', 'rtl'], ['مرحبا بالعالم', 'rtl'], ['ܫܠܡܐ', 'rtl'], ['𐤀𐤁 𐤂', 'rtl'],
  ['Hello world', 'ltr'], ['你好，世界', 'ltr'], ['Привет', 'ltr'],
  ['HorseMD یک ویرایشگر است', 'rtl'], // the first word does not decide
  ['The word سلام means hello', 'ltr'],
  ['这一段中文里有两个词 שלום עולם', 'ltr'], // no spaces: each character counts
  ['', ''], ['123 — ۱۲۳ ...', ''], ['٪ ، ؟', ''], ['https://example.com/a سلام', 'rtl']
]) assert.equal(block(text), want, text)
assert.equal(hasRtl('漢字 abc é ± 😀 𝒳'), false)
assert.equal(fileDirectionOf({ rtl: 9, ltr: 11 }), 'ltr', 'a file goes the way of most of it')
assert.equal(fileDirectionOf({ rtl: 0, ltr: 0 }), 'ltr')

assert.equal(markdownDirection('# سلام\n\nمتن فارسی\n\n```js\nconst a = one + two + three + four + five\n```\n'), 'rtl', 'code does not count')
assert.equal(markdownDirection('Text\n\n`سلام دنیا خوب`'), 'ltr')
for (const eol of ['\n', '\r\n']) {
  assert.equal(markdownDirection(['---', 'title: x', 'dir: rtl', '---', '', 'English'].join(eol)), 'rtl')
  assert.equal(markdownDirection(['---', 'dir: "LTR"', '---', '', 'سلام'].join(eol)), 'ltr')
}
assert.equal(frontmatterDirection('dir: sideways'), '')
console.log('PASS mixed-script directions, code exclusion and YAML direction overrides')

// File choices survive a restart and a rename. A draft must never leak
// through storage to another tab or override an existing Save As target.
let stored = ''
let storageEvent
const host = {
  localStorage: {
    getItem: () => stored,
    setItem: (_, value) => { stored = value },
    removeItem: () => { stored = '' }
  },
  addEventListener: (_, handler) => { storageEvent = handler }
}
const draft = { id: 'new' }
const a = { path: 'C:/notes/sub/a.md' }
const b = { path: 'C:/notes-old/b.md' }
const choices = createDocumentDirections(host)
choices.set(draft, 'rtl')
assert.equal(choices.of(draft), 'rtl')
assert.equal(choices.of({ id: 'another' }), 'auto')
assert.equal(stored, '')
choices.saved(draft, a.path)
assert.equal(choices.of(draft), 'auto')
assert.equal(choices.of(a), 'rtl')
choices.set(b, 'ltr')
choices.saved(a, b.path)
assert.equal(choices.of(b), 'ltr')
choices.moved('C:\\notes\\', 'C:/docs')
assert.equal(choices.of(a), 'auto')
assert.equal(choices.of(b), 'ltr')
const moved = { path: 'C:/docs/sub/a.md' }
const reopened = createDocumentDirections(host)
assert.equal(reopened.of(moved), 'rtl')
let notifications = 0
const off = reopened.subscribe(() => notifications++)
choices.set(moved, 'auto')
storageEvent({ key: 'quillmd.documentDirections.v1' })
assert.equal(reopened.of(moved), 'auto')
assert.equal(notifications, 1)
off()
storageEvent({ key: null })
assert.equal(notifications, 1)
const temporary = createDocumentDirections({ get localStorage() { throw new Error('disabled') } })
temporary.set(a, 'rtl')
temporary.set(a, 'invalid')
assert.equal(temporary.of(a), 'rtl')
temporary.set(a, 'auto')
assert.equal(temporary.of(a), 'auto')
console.log('PASS per-file direction, temporary drafts, Save As, directory move, storage events and fallback')

// Exercise a real ProseMirror state and history, without rendering a browser.
const schema = new Schema({ nodes: {
  doc: { content: 'block+' },
  paragraph: { group: 'block', content: 'text*' },
  frontmatter: { group: 'block', attrs: { value: {} } },
  code_block: { group: 'block', content: 'text*', code: true },
  text: {}
} })
const plugin = textDirectionPlugin()
const paragraph = (text) => schema.node('paragraph', null, schema.text(text))
const makeView = (...blocks) => ({
  state: EditorState.create({ doc: schema.node('doc', null, blocks), plugins: [plugin, history()] }),
  dispatch(tr) {
    assert.equal(tr.docChanged, false)
    assert.equal(tr.getMeta('addToHistory'), false)
    this.state = this.state.apply(tr)
  }
})
const base = (view) => plugin.props.attributes(view.state)?.dir || ''
const marks = (view) => plugin.props.decorations(view.state).find().map((mark) => mark.type.attrs.dir)
const view = makeView(paragraph('中文 English text'), paragraph('שלום עולם'),
  schema.node('code_block', null, schema.text('سلام دنیا')))
const initial = view.state
assert.deepEqual(marks(view), ['rtl'])
applyTextDirection(view, 'rtl')
assert.equal(base(view), 'rtl')
assert.deepEqual(marks(view), [])
assert.equal(view.state.doc, initial.doc)
assert.equal(view.state.selection, initial.selection)
assert.equal(undoDepth(view.state), 0)
view.state = view.state.apply(view.state.tr.insertText('X', 1))
assert.equal(base(view), 'rtl')
applyTextDirection(view, 'ltr')
assert.equal(base(view), 'ltr')
assert.deepEqual(marks(view), [])
assert.equal(undoDepth(view.state), 1)
undo(view.state, (tr) => { view.state = view.state.apply(tr) })
assert.ok(view.state.doc.eq(initial.doc))
assert.equal(base(view), 'ltr')
applyTextDirection(view, 'auto')
assert.equal(base(view), '')
assert.deepEqual(marks(view), ['rtl'])
const yaml = makeView(schema.node('frontmatter', { value: 'dir: rtl' }), paragraph('English'))
assert.equal(base(yaml), 'rtl')
applyTextDirection(yaml, 'ltr')
assert.equal(base(yaml), 'ltr')
applyTextDirection(yaml, 'auto')
assert.equal(base(yaml), 'rtl')
assert.equal(yaml.state.doc.firstChild.attrs.value, 'dir: rtl')
console.log('PASS direction changes leave document, selection, undo and YAML intact across edits')
