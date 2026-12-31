// Adapted from HorseMD 3e797a544bc32d32083139957f35464deb1e3fee (MIT),
// src/renderer/src/components/editor-empty-line-breaks.js.
// Two soft line breaks serialize as an empty line between paragraphs. Keep
// new runs inside their original paragraph by making the breaks explicit.
import { Plugin, PluginKey } from '@milkdown/prose/state'

const key = new PluginKey('hm-empty-line-breaks')
const delimiters = new Set(['strong', 'emphasis', 'strike_through'])

// Map each edit into the final document, including appended transactions.
// A deletion leaves an empty interval at the join between its neighbours.
function changedRanges(transactions) {
  const ranges = []
  transactions.forEach((tr, index) => {
    tr.mapping.maps.forEach((map, step) => {
      const rest = tr.mapping.slice(step + 1)
      map.forEach((_oldFrom, _oldTo, start, end) => {
        let from = rest.map(start, -1)
        let to = rest.map(end, 1)
        for (let i = index + 1; i < transactions.length; i++) {
          from = transactions[i].mapping.map(from, -1)
          to = transactions[i].mapping.map(to, 1)
        }
        ranges.push([from, to])
      })
    })
  })
  return ranges
}

function inTableCell($pos) {
  for (let i = $pos.depth; i > 0; i--) {
    if (/^table_(cell|header)$/.test($pos.node(i).type.name)) return true
  }
  return false
}

export function emptyLineBreaksPlugin({ isProgrammaticChange = () => false, softBreaksShown = () => true } = {}) {
  // History restores document nodes, but not the active typing marks. Only
  // remember the exact new break at the caret, without retaining a document.
  const typingMarks = new WeakMap()
  return new Plugin({
    key,
    appendTransaction(transactions, _oldState, state) {
      if (isProgrammaticChange() || !softBreaksShown()) return null
      const before = state.selection.empty && state.selection.$from.nodeBefore
      if (!transactions.some(tr => tr.docChanged)) {
        // A toolbar toggle after typing takes precedence over inherited marks.
        if (typingMarks.has(before) && transactions.some(tr => tr.storedMarksSet)) typingMarks.delete(before)
        return null
      }
      if (typingMarks.has(before) && transactions.some(tr => tr.getMeta('history$')?.redo)) {
        return state.tr.setStoredMarks(typingMarks.get(before))
      }
      if (transactions.some(tr => tr.getMeta('addToHistory') === false || tr.getMeta('hm-programmatic') ||
          tr.getMeta('history$') || tr.getMeta('composition') != null)) return null

      const br = state.schema.nodes.hardbreak || state.schema.nodes.hard_break
      if (!br) return null
      const convert = new Map()
      for (const [from, to] of changedRanges(transactions)) {
        state.doc.nodesBetween(Math.max(0, from - 1), Math.min(state.doc.content.size, to + 1), (node, pos) => {
          if (!node.isTextblock) return true
          if (node.type.name !== 'paragraph' || inTableCell(state.doc.resolve(pos + 1))) return false
          let start = -1
          let soft = []
          const finish = (end) => {
            // Touching either outside edge does not change an existing run.
            // Leave old files, including literal &#10; spellings, alone.
            if (start !== -1 && from < end && to > start && soft.at(-1) > start) {
              // An emphasis delimiter cannot end against a hard line break.
              // Keep the mark on the gap only when text on both sides shares
              // it. The surrounding text and the next typed mark stay intact.
              const left = state.doc.resolve(start).nodeBefore
              const right = state.doc.resolve(end).nodeAfter
              for (const at of soft) {
                const marks = state.doc.nodeAt(at).marks.filter(mark =>
                  !delimiters.has(mark.type.name) ||
                  (left && right && mark.isInSet(left.marks) && mark.isInSet(right.marks)))
                convert.set(at, marks)
              }
            }
            start = -1
            soft = []
          }
          node.forEach((child, offset) => {
            const at = pos + 1 + offset
            if (child.type !== br) {
              if (start !== -1) finish(at)
              return
            }
            if (start === -1) start = at
            if (child.attrs.isInline === true) soft.push(at)
          })
          finish(pos + 1 + node.content.size)
          return false
        })
      }
      if (!convert.size) return null
      const tr = state.tr
      let stored = state.storedMarks
      for (const [at, marks] of convert) {
        const node = tr.doc.nodeAt(at)
        if (!stored && marks.length !== node.marks.length && state.selection.empty && state.selection.from === at + 1) {
          stored = state.selection.$from.marks()
        }
        tr.setNodeMarkup(at, null, { ...node.attrs, isInline: false }, marks)
        if (stored?.length && marks.length !== node.marks.length && state.selection.empty && state.selection.from === at + 1) {
          typingMarks.set(tr.doc.nodeAt(at), stored)
        }
      }
      return tr.setStoredMarks(stored)
    }
  })
}
