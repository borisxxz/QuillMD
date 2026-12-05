// Word-style rich text formatting commands built on QuillMD's native ProseMirror
// marks (`strong`, `emphasis`, `strike_through`, `inlineCode`, `highlight`,
// `subscript`, `superscript`, `html_span`), plus Format Painter, Clear Format,
// block insertions (N×M table, page break, TOC, footnote, blockquote, lists,
// code block, display math, Mermaid), and active format-state inspection.

import { undo, redo, undoDepth, redoDepth } from '@milkdown/prose/history'
import { keymap } from '@milkdown/prose/keymap'
import { TextSelection } from '@milkdown/prose/state'
import { wrapIn } from '@milkdown/prose/commands'
import { wrapInList } from '@milkdown/prose/schema-list'
import { createTable } from '@milkdown/kit/preset/gfm'
import { isUnderlineOpenTag, mergeSpanStyle, parseSpanOpenStyle } from '../lib/inline-style.js'
import { PAGE_BREAK_HTML, TOC_COMMENT_HTML } from '../lib/block-layout.js'
import { getActiveBlockStyle } from './editor-block-layout.js'
import { applyHighlightInView } from './editor-highlight.js'

function getSpanMarkAt(state) {
  const spanType = state.schema.marks.html_span
  if (!spanType) return null
  const { from, to, empty, $from } = state.selection
  if (empty) {
    const marks = state.storedMarks || $from.marks()
    return marks.find((m) => m.type === spanType) || null
  }
  let found = null
  state.doc.nodesBetween(from, to, (node) => {
    if (found) return false
    if (node.isText) {
      const hit = node.marks.find((m) => m.type === spanType)
      if (hit) found = hit
    }
  })
  return found
}

export function applyInlineStylePatchInView(view, patch, onEdit) {
  if (!view) return false
  const { state } = view
  const spanType = state.schema.marks.html_span
  if (!spanType) return false
  const { from, to, empty } = state.selection
  onEdit?.()

  if (empty) {
    const cur = getSpanMarkAt(state)
    const next = mergeSpanStyle(cur?.attrs?.open || '', patch)
    const tr = state.tr
    if (cur) tr.removeStoredMark(spanType)
    if (next) tr.addStoredMark(spanType.create(next))
    view.dispatch(tr)
    view.focus()
    return true
  }

  const tr = state.tr
  state.doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isText) return
    const start = Math.max(from, pos)
    const end = Math.min(to, pos + node.nodeSize)
    if (start >= end) return
    const cur = node.marks.find((m) => m.type === spanType)
    const next = mergeSpanStyle(cur?.attrs?.open || '', patch)
    if (cur) tr.removeMark(start, end, spanType)
    if (next) tr.addMark(start, end, spanType.create(next))
  })
  if (!tr.docChanged) return false
  view.dispatch(tr)
  view.focus()
  return true
}

export function toggleUnderlineInView(view, onEdit) {
  if (!view) return false
  const cur = getSpanMarkAt(view.state)
  const isUnder = isUnderlineOpenTag(cur?.attrs?.open || '')
  return applyInlineStylePatchInView(view, { 'text-decoration': isUnder ? null : 'underline' }, onEdit)
}

export function createUnderlineKeymapPlugin(onEdit) {
  return keymap({
    'Mod-u': (state, _dispatch, view) => {
      if (!view) return false
      return toggleUnderlineInView(view, onEdit)
    }
  })
}

export function toggleSubSupInView(view, kind, onEdit) {
  if (!view) return false
  const markName = kind === 'sup' ? 'superscript' : 'subscript'
  const otherName = kind === 'sup' ? 'subscript' : 'superscript'
  const markType = view.state.schema.marks[markName]
  const otherType = view.state.schema.marks[otherName]
  if (!markType) return false
  const { from, to, empty, $from } = view.state.selection
  onEdit?.()
  const tr = view.state.tr
  if (empty) {
    const active = (view.state.storedMarks || $from.marks()).some((m) => m.type === markType)
    if (active) tr.removeStoredMark(markType)
    else {
      if (otherType) tr.removeStoredMark(otherType)
      tr.addStoredMark(markType.create())
    }
    view.dispatch(tr)
    return true
  }
  const has = view.state.doc.rangeHasMark(from, to, markType)
  if (has) tr.removeMark(from, to, markType)
  else {
    if (otherType) tr.removeMark(from, to, otherType)
    tr.addMark(from, to, markType.create())
  }
  view.dispatch(tr)
  return true
}

const CLEARABLE_MARKS = [
  'strong',
  'emphasis',
  'strike_through',
  'inlineCode',
  'highlight',
  'subscript',
  'superscript',
  'html_span'
]

export function clearFormattingInView(view, onEdit) {
  if (!view) return false
  const { state } = view
  const { from, to, empty } = state.selection
  const tr = state.tr
  if (empty) {
    for (const name of CLEARABLE_MARKS) {
      const mt = state.schema.marks[name]
      if (mt) tr.removeStoredMark(mt)
    }
    onEdit?.()
    view.dispatch(tr)
    return true
  }
  for (const name of CLEARABLE_MARKS) {
    const mt = state.schema.marks[name]
    if (mt) tr.removeMark(from, to, mt)
  }
  if (!tr.docChanged) return false
  onEdit?.()
  view.dispatch(tr)
  view.focus()
  return true
}

/**
 * Snapshot inline formatting marks at current selection for Format Painter.
 */
export function captureFormatBrush(view) {
  if (!view) return null
  const { state } = view
  const { from, empty, $from } = state.selection
  let rawMarks = []
  if (empty) {
    rawMarks = state.storedMarks || $from.marks()
  } else {
    const resolved = state.doc.resolve(Math.min(from + 1, state.doc.content.size))
    rawMarks = resolved.marks()
  }
  const captured = rawMarks
    .filter((m) => CLEARABLE_MARKS.includes(m.type.name))
    .map((m) => ({ name: m.type.name, attrs: { ...m.attrs } }))
  return { marks: captured }
}

export function applyFormatBrush(view, brush, onEdit) {
  if (!view || !brush) return false
  const { state } = view
  const { from, to, empty } = state.selection
  if (empty) return false
  const tr = state.tr
  for (const name of CLEARABLE_MARKS) {
    const mt = state.schema.marks[name]
    if (mt) tr.removeMark(from, to, mt)
  }
  for (const item of brush.marks || []) {
    const mt = state.schema.marks[item.name]
    if (!mt) continue
    if (item.name === 'highlight') {
      // Match highlight edge-whitespace constraint (e.g. Windows double-click trailing space)
      let hf = from
      let ht = to
      const slice = state.doc.textBetween(from, to, '\n', '\ufffc')
      const lead = /^[ \t]*/.exec(slice)[0].length
      const trail = /[ \t]*$/.exec(slice)[0].length
      if (hf + lead < ht - trail) {
        hf += lead
        ht -= trail
        tr.addMark(hf, ht, mt.create(item.attrs || {}))
      }
      continue
    }
    tr.addMark(from, to, mt.create(item.attrs || {}))
  }
  onEdit?.()
  view.dispatch(tr)
  return true
}

export function applyHighlightColorInView(view, color, onEdit) {
  if (!view) return false
  const hlType = view.state.schema.marks.highlight
  if (!color) {
    if (!hlType) return false
    const { from, to, empty } = view.state.selection
    onEdit?.()
    const tr = view.state.tr
    if (empty) tr.removeStoredMark(hlType)
    else tr.removeMark(from, to, hlType)
    view.dispatch(tr)
    return true
  }
  onEdit?.()
  return applyHighlightInView(view, color)
}

export function insertTableGridInView(view, ctx, rows, cols, onEdit) {
  if (!view || !ctx) return false
  const r = Math.max(2, Math.min(20, Number(rows) || 3))
  const c = Math.max(1, Math.min(12, Number(cols) || 3))
  try {
    const table = createTable(ctx, r, c)
    const { state } = view
    const $from = state.selection.$from
    const insertPos = $from.depth >= 1 ? $from.after(1) : state.doc.content.size
    const paraAfter = state.schema.nodes.paragraph?.create()
    const tr = state.tr.insert(insertPos, paraAfter ? [table, paraAfter] : table)
    const firstCellPos = Math.min(insertPos + 4, tr.doc.content.size)
    tr.setSelection(TextSelection.near(tr.doc.resolve(firstCellPos)))
    onEdit?.()
    view.dispatch(tr.scrollIntoView())
    view.focus()
    return true
  } catch {
    return false
  }
}

export function insertHtmlBlockInView(view, htmlValue, onEdit) {
  if (!view) return false
  const { state } = view
  const htmlType = state.schema.nodes.html
  const paraType = state.schema.nodes.paragraph
  if (!htmlType || !paraType) return false
  const $from = state.selection.$from
  const blockPara = paraType.create(null, htmlType.create({ value: htmlValue }))
  const afterPara = paraType.create()
  const isEmptyPara = $from.depth === 1 && $from.parent.type.name === 'paragraph' && $from.parent.content.size === 0
  const tr = isEmptyPara
    ? state.tr.replaceWith($from.before(1), $from.after(1), [blockPara, afterPara])
    : state.tr.insert($from.depth >= 1 ? $from.after(1) : state.doc.content.size, [blockPara, afterPara])
  const caretPos = Math.min(
    (isEmptyPara ? $from.before(1) : $from.depth >= 1 ? $from.after(1) : state.doc.content.size) + blockPara.nodeSize + 1,
    tr.doc.content.size
  )
  tr.setSelection(TextSelection.near(tr.doc.resolve(caretPos)))
  onEdit?.()
  view.dispatch(tr.scrollIntoView())
  view.focus()
  return true
}

export function insertPageBreakInView(view, onEdit) {
  return insertHtmlBlockInView(view, PAGE_BREAK_HTML, onEdit)
}

export function insertTocInView(view, onEdit) {
  return insertHtmlBlockInView(view, TOC_COMMENT_HTML, onEdit)
}

export function insertHrInView(view, onEdit) {
  if (!view) return false
  const { state } = view
  const hrType = state.schema.nodes.hr
  const paraType = state.schema.nodes.paragraph
  if (!hrType || !paraType) return false
  const $from = state.selection.$from
  const pos = $from.depth >= 1 ? $from.after(1) : state.doc.content.size
  const hr = hrType.create()
  const after = paraType.create()
  const tr = state.tr.insert(pos, [hr, after])
  tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(pos + hr.nodeSize + 1, tr.doc.content.size))))
  onEdit?.()
  view.dispatch(tr.scrollIntoView())
  view.focus()
  return true
}

export function insertCodeBlockInView(view, language = '', defaultText = '', onEdit) {
  if (!view) return false
  const { state } = view
  const cbType = state.schema.nodes.code_block
  if (!cbType) return false
  const $from = state.selection.$from
  const pos = $from.depth >= 1 ? $from.after(1) : state.doc.content.size
  const content = defaultText ? state.schema.text(defaultText) : undefined
  const cb = cbType.create({ language }, content)
  const tr = state.tr.insert(pos, cb)
  tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(pos + 1, tr.doc.content.size))))
  onEdit?.()
  view.dispatch(tr.scrollIntoView())
  view.focus()
  return true
}

export function insertImageBlockInView(view, onEdit) {
  if (!view) return false
  const { state } = view
  const imgType = state.schema.nodes['image-block']
  if (!imgType) return false
  const $from = state.selection.$from
  const pos = $from.depth >= 1 ? $from.after(1) : state.doc.content.size
  const node = imgType.create({ src: '', alt: '', caption: '', ratio: 1 })
  onEdit?.()
  view.dispatch(state.tr.insert(pos, node).scrollIntoView())
  view.focus()
  return true
}

export function toggleListOrQuoteInView(view, kind, onEdit) {
  if (!view) return false
  const { state } = view
  const { nodes } = state.schema
  view.focus()
  if (kind === 'blockquote' && nodes.blockquote) {
    onEdit?.()
    return wrapIn(nodes.blockquote)(state, (tr) => view.dispatch(tr))
  }
  if (kind === 'bullet' && nodes.bullet_list) {
    onEdit?.()
    return wrapInList(nodes.bullet_list)(state, (tr) => view.dispatch(tr))
  }
  if (kind === 'ordered' && nodes.ordered_list) {
    onEdit?.()
    return wrapInList(nodes.ordered_list)(state, (tr) => view.dispatch(tr))
  }
  if (kind === 'task' && nodes.bullet_list && nodes.list_item) {
    onEdit?.()
    return wrapInList(nodes.bullet_list)(state, (tr) => {
      // Mark newly created list_item(s) as unchecked task items
      const $f = tr.selection.$from
      for (let d = $f.depth; d > 0; d--) {
        if ($f.node(d).type === nodes.list_item) {
          tr.setNodeMarkup($f.before(d), undefined, { ...$f.node(d).attrs, checked: false })
          break
        }
      }
      view.dispatch(tr)
    })
  }
  return false
}

export function runHistoryInView(view, dir, onEdit) {
  if (!view) return false
  view.focus()
  const fn = dir === 'redo' ? redo : undo
  const ok = fn(view.state, (tr) => view.dispatch(tr), view)
  if (ok) onEdit?.()
  return ok
}

export function insertInlineTextInView(view, text, onEdit) {
  if (!view || !text) return false
  onEdit?.()
  const { from, to } = view.state.selection
  view.dispatch(view.state.tr.insertText(text, from, to).scrollIntoView())
  view.focus()
  return true
}

export function getFormatState(view) {
  if (!view) {
    return {
      block: 'paragraph',
      bold: false,
      italic: false,
      underline: false,
      strike: false,
      code: false,
      sup: false,
      sub: false,
      highlight: '',
      color: '',
      bgColor: '',
      fontSize: '',
      fontFamily: '',
      align: 'left',
      indent: 0,
      lineHeight: null,
      spaceBefore: 0,
      spaceAfter: 0,
      canUndo: false,
      canRedo: false
    }
  }
  const { state } = view
  const { from, to, empty, $from } = state.selection
  const hasMark = (name) => {
    const mt = state.schema.marks[name]
    if (!mt) return false
    if (empty) return (state.storedMarks || $from.marks()).some((m) => m.type === mt)
    return state.doc.rangeHasMark(from, to, mt)
  }

  let highlight = ''
  const hlType = state.schema.marks.highlight
  if (hlType) {
    const m = empty
      ? (state.storedMarks || $from.marks()).find((x) => x.type === hlType)
      : (() => {
          let hit = null
          state.doc.nodesBetween(from, to, (n) => {
            if (hit) return false
            if (n.isText) hit = n.marks.find((x) => x.type === hlType) || null
          })
          return hit
        })()
    highlight = m?.attrs?.color || ''
  }

  const spanMark = getSpanMarkAt(state)
  const spanStyle = parseSpanOpenStyle(spanMark?.attrs?.open || '')

  let block = 'paragraph'
  for (let d = $from.depth; d > 0; d--) {
    const n = $from.node(d)
    if (n.type.name === 'heading') {
      block = `h${n.attrs.level || 1}`
      break
    }
    if (n.type.name === 'code_block') {
      block = 'code_block'
      break
    }
  }
  const bStyle = getActiveBlockStyle(view)

  return {
    block,
    bold: hasMark('strong'),
    italic: hasMark('emphasis'),
    underline: isUnderlineOpenTag(spanMark?.attrs?.open || ''),
    strike: hasMark('strike_through'),
    code: hasMark('inlineCode'),
    sup: hasMark('superscript'),
    sub: hasMark('subscript'),
    highlight,
    color: spanStyle.color || '',
    bgColor: spanStyle['background-color'] || '',
    fontSize: spanStyle['font-size'] || '',
    fontFamily: spanStyle['font-family'] || '',
    align: bStyle.align,
    indent: bStyle.indent,
    lineHeight: bStyle.lineHeight,
    spaceBefore: bStyle.spaceBefore,
    spaceAfter: bStyle.spaceAfter,
    canUndo: undoDepth(state) > 0,
    canRedo: redoDepth(state) > 0
  }
}
