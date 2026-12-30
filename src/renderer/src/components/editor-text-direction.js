// Text written from right to left in the rich editor (#218; the rules are in
// lib/text-direction.js). Drawing only: a `dir` attribute on the editor, the
// way most of the file goes, and on the top-level blocks that go the other way
// (a list, a quote or a table as a whole: bullets, bar and first column too).
// A manual choice takes priority over frontmatter and automatic detection.
import { Plugin, PluginKey } from '@milkdown/prose/state'
import { Decoration, DecorationSet } from '@milkdown/prose/view'
import { directionOf, directionWeight, fileDirectionOf, hasRtl, frontmatterDirection } from '../lib/text-direction.js'

const key = new PluginKey('hm-text-direction')
const NONE = { set: DecorationSet.empty, base: '', choice: 'auto' }

const rtlNodes = new WeakMap()
// Any letter from right to left in it? Asked first: nearly every document has
// none, and its words are never counted.
function rtlIn(node) {
  if (node.type.spec.code || node.isLeaf) return false
  let found = rtlNodes.get(node)
  if (found === undefined) {
    found = node.isTextblock ? hasRtl(node.textContent) : false
    if (!node.isTextblock) node.forEach((child) => { found ||= rtlIn(child) })
    rtlNodes.set(node, found)
  }
  return found
}

const weights = new WeakMap()
const NOTHING = { rtl: 0, ltr: 0 }
// Code says nothing about the text around it.
function weightOf(node) {
  if (node.type.spec.code || node.isLeaf) return NOTHING
  let weight = weights.get(node)
  if (weight) return weight
  if (node.isTextblock) {
    let text = ''
    node.forEach((child) => {
      text += child.isText && !child.marks.some(({ type }) => /^inline_?code$/i.test(type.name)) ? child.text : ' '
    })
    weight = directionWeight(text)
  } else {
    weight = { rtl: 0, ltr: 0 }
    node.forEach((child) => {
      const { rtl, ltr } = weightOf(child)
      weight.rtl += rtl
      weight.ltr += ltr
    })
  }
  weights.set(node, weight)
  return weight
}

// Milkdown draws a column that says nothing (`---`) as a left one; here it
// starts on the right. A column written `:---` stays left.
function startCells(block, pos, list) {
  if (block.isTextblock) return
  block.descendants((node, offset) => {
    if (/^table_(?:header|cell)$/.test(node.type.name) && !node.attrs.alignment) {
      list.push(Decoration.node(pos + 1 + offset, pos + 1 + offset + node.nodeSize, { class: 'hm-cell-start' }))
    }
    return !node.isTextblock
  })
}

function draw(doc, choice = 'auto') {
  const first = doc.firstChild
  const whole = choice === 'auto'
    ? (first?.type.name === 'frontmatter' ? frontmatterDirection(first.attrs.value) : '')
    : choice
  if (!whole && !rtlIn(doc)) return NONE
  const base = whole || fileDirectionOf(weightOf(doc))
  const list = []
  doc.forEach((node, pos) => {
    if (node.type.spec.code) return // always left to right (app.css)
    const dir = whole || directionOf(weightOf(node)) || base
    // Only what differs from the editor's own `dir`: ProseMirror looks through
    // all decorations of the document for each block (5000 paragraphs with one
    // each: 120 ms a key).
    if (dir !== base) list.push(Decoration.node(pos, pos + node.nodeSize, { dir }))
    if (dir === 'rtl') startCells(node, pos, list)
  })
  return { set: DecorationSet.create(doc, list), base: base === 'rtl' || whole ? base : '', choice }
}

// A view preference, with no document steps and no undo/history entry.
export function applyTextDirection(view, choice) {
  if (!view || view.isDestroyed || !['ltr', 'rtl', 'auto'].includes(choice)) return
  const state = key.getState(view.state)
  if (!state || state.choice === choice) return
  view.dispatch(view.state.tr.setMeta(key, choice).setMeta('addToHistory', false))
}

export function textDirectionPlugin() {
  return new Plugin({
    key,
    state: {
      init: (_config, state) => draw(state.doc),
      apply: (tr, prev) => {
        const choice = tr.getMeta(key) || prev.choice
        return tr.docChanged || choice !== prev.choice ? draw(tr.doc, choice) : prev
      }
    },
    props: {
      decorations: (state) => key.getState(state).set,
      attributes: (state) => {
        const { base } = key.getState(state)
        return base ? { dir: base } : null
      }
    }
  })
}

// A copy or an export has the blocks without the editor around them.
export function writeDirections(root, blocks) {
  const base = root?.getAttribute('dir')
  for (const block of blocks) {
    if (base && /^(?:P|H[1-6]|UL|OL|BLOCKQUOTE|TABLE|DIV|LI)$/.test(block.tagName) && !block.hasAttribute('dir')) {
      block.setAttribute('dir', block.classList.contains('milkdown-code-block') ? 'ltr' : base)
    }
    // Milkdown's wrapper may be discarded by clipboard or export cleanup.
    for (const table of block.querySelectorAll('table:not([dir])')) {
      const dir = table.closest('[dir]')?.getAttribute('dir')
      if (dir === 'rtl' || dir === 'ltr') table.setAttribute('dir', dir)
    }
  }
}
