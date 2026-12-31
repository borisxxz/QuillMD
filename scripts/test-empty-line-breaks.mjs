import assert from 'node:assert/strict'
import { Schema } from '@milkdown/prose/model'
import { EditorState, TextSelection } from '@milkdown/prose/state'
import { history, undo, redo } from '@milkdown/prose/history'
import { micromark } from 'micromark'
import { toMarkdown } from 'mdast-util-to-markdown'
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import { rememberParsedSource, reprintSource } from '../src/renderer/src/lib/source-reprint/reprint.js'
import { safeTrailingWhitespaceTextHandler } from '../src/renderer/src/lib/remark-text-handler.js'
import { emptyLineBreaksPlugin } from '../src/renderer/src/components/editor-empty-line-breaks.js'
import { tableCellBreakHandler } from '../src/renderer/src/components/editor-tablebreak.js'
import { applySerializerStyleToRemark, createSerializerStyleHolder } from '../src/renderer/src/lib/serializer-style.js'

const schema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: { group: 'block', content: 'inline*' },
    heading: { group: 'block', content: 'inline*' },
    table_cell: { group: 'block', content: 'paragraph+' },
    table_header: { group: 'block', content: 'paragraph+' },
    hardbreak: { inline: true, group: 'inline', attrs: { isInline: { default: true } } },
    text: { group: 'inline' }
  },
  marks: { strong: {}, emphasis: {}, strike_through: {} }
})
const text = s => schema.text(s)
const paragraph = (...children) => schema.node('paragraph', null, children)
const br = (soft = true, marks = []) => schema.node('hardbreak', { isInline: soft }, null, marks)
const editor = (content, opts = {}) => EditorState.create({
  doc: schema.node('doc', null, content), plugins: [history(), emptyLineBreaksPlugin(opts)]
})
const breaks = state => {
  const out = []
  state.doc.descendants(node => {
    if (node.type === schema.nodes.hardbreak) out.push(node.attrs.isInline ? 'soft' : 'hard')
  })
  return out.join(' ')
}
const sample = paragraph(text('a'), br(), text('b'))
let state = editor([paragraph(text('ab'))])
state = state.apply(state.tr.insert(2, br()))
assert.equal(breaks(state), 'soft')
state = state.apply(state.tr.insert(3, br()))
assert.equal(breaks(state), 'hard hard')
state = state.apply(state.tr.insert(4, br()))
assert.equal(breaks(state), 'hard hard hard')
assert.equal(state.doc.textContent, 'ab')

// Only the caret immediately after this specific new gap inherits the mark
// after a redo. A later toolbar command or a move to plain text wins.
for (const kind of ['strong', 'emphasis', 'strike_through']) {
  for (const action of ['continue', 'unmark', 'move', 'moveAfterRedo']) {
    const mark = schema.mark(kind)
    let current = editor([paragraph(schema.text('one', [mark]), text('two'))])
    const setCaret = at => {
      current = current.apply(current.tr.setSelection(TextSelection.create(current.doc, at)))
    }
    setCaret(4)
    for (let i = 0; i < 2; i++) current = current.apply(current.tr.replaceSelectionWith(br(), true))
    assert.deepEqual(current.storedMarks, [mark])
    assert.ok(current.doc.nodeAt(4).marks.length === 0)
    if (action === 'unmark') current = current.apply(current.tr.setStoredMarks([]))
    if (action === 'move') setCaret(current.doc.content.size - 1)
    const expected = current.doc
    assert.ok(undo(current, tr => { current = current.apply(tr) }))
    assert.ok(redo(current, tr => { current = current.apply(tr) }))
    assert.ok(current.doc.eq(expected))
    if (action === 'moveAfterRedo') setCaret(current.doc.content.size - 1)
    const pos = current.selection.from
    const typed = current.apply(current.tr.insertText('Z'))
    assert.equal(Boolean(mark.isInSet(typed.doc.nodeAt(pos).marks)), action === 'continue', kind + ' ' + action)
  }
}
console.log('PASS redo inherits typing style only at the original gap and respects toolbar cancellation and cursor moves')

state = editor([sample])
const bold = schema.mark('strong')
state = state.apply(state.tr.insert(3, br(true, [bold])).setStoredMarks([bold]))
assert.equal(breaks(state), 'hard hard')
assert.deepEqual(state.doc.nodeAt(3).marks, [])
assert.deepEqual(state.storedMarks, [bold])
assert.ok(undo(state, tr => { state = state.apply(tr) }))
assert.ok(state.doc.firstChild.eq(sample))
assert.ok(redo(state, tr => { state = state.apply(tr) }))
assert.equal(breaks(state), 'hard hard')

state = editor([paragraph(text('a'), br(), text('x'), br(), text('b'))])
assert.equal(breaks(state.apply(state.tr.delete(3, 4))), 'hard hard')
state = editor([paragraph(text('ab'))])
const pasted = state.tr.insert(2, [br(), br()]).insertText('head', 1).setMeta('paste', true)
assert.equal(breaks(state.apply(pasted)), 'hard hard')

// Parsing or editing around an existing run does not rewrite it. An edit to
// another paragraph must only affect its own newly created gap.
const legacy = paragraph(text('a'), br(), br(), text('b'))
state = editor([legacy, sample])
assert.equal(breaks(state), 'soft soft soft')
for (const at of [1, 2, 4, 5]) {
  assert.equal(breaks(state.apply(state.tr.insertText('x', at))), 'soft soft soft')
}
assert.equal(breaks(state.apply(state.tr.insert(legacy.nodeSize + 3, br()))), 'soft soft hard hard')
const hard = editor([paragraph(text('a'), br(false), text('b'))])
assert.equal(breaks(hard.apply(hard.tr.insert(3, br()))), 'hard hard')

for (const [name, value] of [['composition', 0], ['composition', 12], ['hm-programmatic', true],
  ['addToHistory', false], ['history$', {}]]) {
  state = editor([sample])
  const result = state.applyTransaction(state.tr.insert(3, br()).setMeta(name, value))
  assert.equal(breaks(result.state), 'soft soft', name)
  assert.equal(result.transactions.length, 1, name)
}
for (const opts of [{ isProgrammaticChange: () => true }, { softBreaksShown: () => false }]) {
  state = editor([sample], opts)
  assert.equal(breaks(state.apply(state.tr.insert(3, br()))), 'soft soft')
}
for (const type of ['table_cell', 'table_header']) {
  state = editor([schema.node(type, null, [sample])])
  assert.equal(breaks(state.apply(state.tr.insert(4, br()))), 'soft soft')
}
state = editor([schema.node('heading', null, sample.content)])
assert.equal(breaks(state.apply(state.tr.insert(3, br()))), 'soft soft')
console.log('PASS consecutive breaks: paste, deletion, marks, undo/redo, existing runs, IME metadata, settings, tables and headings')

const remark = { stringify: input => input }
applySerializerStyleToRemark(remark, createSerializerStyleHolder('one'))
const slash = '\\'
for (const eol of ['\n', '\r\n']) {
  for (const [start, continuation] of [['', ''], ['> ', '> '], ['- ', '  '], ['> - ', '>   ']]) {
    const first = start + 'one'
    const next = eol + continuation + slash + eol + continuation + 'two' + eol
    const printed = remark.stringify(first + slash + next)
    assert.equal(printed, first + '  ' + next)
    assert.equal((micromark(printed).match(/<br\b/g) || []).length, 2)
  }
  const literal = ['one' + slash.repeat(2), 'next' + slash.repeat(4), 'a  ', 'b', 'old&#10;', ''].join(eol)
  assert.equal(remark.stringify(literal), literal)
  assert.equal(remark.stringify('one' + slash.repeat(3) + eol), 'one' + slash.repeat(2) + '  ' + eol)
  for (const fence of ['~~~', '$$']) {
    const code = [fence, 'interior' + slash, slash, 'inner' + slash.repeat(2), fence, ''].join(eol)
    assert.equal(remark.stringify(code), code)
  }
}
const inherited = { stringify: input => input }
applySerializerStyleToRemark(inherited, createSerializerStyleHolder('first\\\nsecond\n'))
assert.equal(inherited.stringify('one\\\n\\\ntwo'), 'one\\\n\\\ntwo')
console.log('PASS LF/CRLF, authored hard breaks, quoted/list continuations, escaped backslashes, code and math')

const mdText = value => ({ type: 'text', value })
const print = children => toMarkdown({ type: 'paragraph', children },
  { handlers: { text: safeTrailingWhitespaceTextHandler } })
assert.equal(print([mdText('one!'), mdText('\n'), mdText('\n'), mdText('two')]), 'one!\n&#10;two\n')
assert.equal(print([mdText('one!\n\ntwo')]), 'one!\n&#10;two\n')
assert.equal(print([mdText('one\n'), mdText('\n\n'), mdText('two')]), 'one\n&#10;&#10;two\n')
assert.equal(print([mdText('one'), mdText('\n'), mdText('two')]), 'one\ntwo\n')
assert.equal(print([mdText('one'), { type: 'break' }, { type: 'break' }, mdText('two')]), 'one\\\n\\\ntwo\n')
assert.equal(print([{ type: 'strong', children: [mdText('one')] }, mdText('\n'), mdText('two')]), '**one**\ntwo\n')
assert.equal(print([mdText('one\n')]), 'one\n')
console.log('PASS legacy soft break entities in split and joined text nodes; explicit breaks and emphasis unchanged')

// Use the production break handler: stock remark allows backslash escapes
// at the edges which would become literal text when reopened.
const explicit = () => ({ type: 'break' })
for (const count of [2, 3, 4]) {
  const empty = Array.from({ length: count }, explicit)
  for (const start of ['one', 'first\\\nsecond']) {
    const styled = { stringify: children => toMarkdown({ type: 'paragraph', children }, {
      handlers: { text: safeTrailingWhitespaceTextHandler, break: tableCellBreakHandler }
    }) }
    applySerializerStyleToRemark(styled, createSerializerStyleHolder(start))
    assert.equal(styled.stringify(empty), '\n'.repeat(count))
    assert.equal(styled.stringify([mdText('one'), ...empty]), 'one\n')
    assert.equal(styled.stringify([...empty, mdText('one')]), 'one\n')
    assert.equal(tableCellBreakHandler(empty[0], { type: 'paragraph', children: empty }, { stack: ['tableCell'] }), '<br>')
    for (const paste of [true, false]) {
      let atStart = editor([paragraph(), paragraph(text('next'))])
      if (paste) {
        atStart = atStart.apply(atStart.tr.insert(1, empty.map(() => br())).setMeta('paste', true))
      } else {
        for (let i = 0; i < count; i++) atStart = atStart.apply(atStart.tr.replaceSelectionWith(br(), true))
      }
      assert.equal(breaks(atStart), Array(count).fill('hard').join(' '))
      assert.equal(atStart.doc.textContent, 'next')
    }
  }
}
console.log('PASS blank paragraph, leading and trailing gaps, paste and table behavior in both hard-break styles')

// The same live document can be published repeatedly before the editor
// reopens it. Supply the parsed PM fixture alongside actual source offsets.
function reprint(source, before, after) {
  const parser = unified().use(remarkParse)
  const doc = children => schema.node('doc', null, children)
  rememberParsedSource(parser, source, doc(before), parser.parse(source))
  const result = reprintSource({
    source, remark: parser, editorDoc: doc(after),
    serialize: () => assert.fail('emptying a paragraph must not reprint other blocks')
  })
  assert.ok(result.ok, result.reason)
  return result.markdown
}

for (const eol of ['\n', '\r\n']) {
  const left = paragraph(text('left'))
  const right = paragraph(text('right'))
  const removed = paragraph(text('x'))
  for (const count of [1, 2, 3]) {
    const blank = paragraph(...Array.from({ length: count }, () => br(count === 1)))
    for (const [input, before] of [
      ['x\n\nright\n', [removed, right]],
      ['left\n\nx', [left, removed]],
      ['left\n\nx\n\nright', [left, removed, right]],
      ['\n\n\nx\n\n\n\nright\n\n', [removed, right]]
    ]) {
      let source = input.replaceAll('\n', eol)
      const expected = source.replace('x', '')
      const after = before.map(node => node === removed ? blank : node)
      for (let pass = 0; pass < 4; pass++) {
        source = reprint(source, pass ? before.filter(node => node !== removed) : before, after)
        assert.equal(source, expected, 'preserve only authored gaps on every flush')
      }
    }
  }
  for (const [raw, old] of [['&#10;&#10;', paragraph(br(), br())], ['<br><br>', paragraph(br(false), br(false))]]) {
    const source = raw + eol.repeat(4) + 'right'
    assert.equal(reprint(source, [old, right], [old, right]), source)
    assert.equal(reprint(source, [old, right], [old, paragraph(text('right!'))]), source + '!')
  }
}
console.log('PASS idempotent reprint for cleared first, middle and final paragraphs, preserving authored gaps and break-only paragraphs')
