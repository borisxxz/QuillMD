// CodeMirror draws only a viewport, and Milkdown can even replace it with a
// placeholder. Take one complete UTF-16 string per code block from ProseMirror.
// Keep DOM ranges for all other text, including adjacent marks and paragraphs.
import {
  buildTextIndex,
  compileFindMatcher,
  expandReplacement,
  findRangesInEl,
  findRangesInIndex,
  MAX_FIND_MATCHES
} from '../find.js'

function* documentParts(parent, blocks) {
  for (let child = parent.firstChild; child; child = child.nextSibling) {
    const block = blocks.get(child)
    if (block) yield block
    else if (child.nodeType === 3) yield child
    else if (child.nodeType === 1) yield* documentParts(child, blocks)
  }
}

function documentScope(view, from, to) {
  if (from >= to) return null
  const { doc } = view.state
  const scope = { doc, root: view.dom, from, to }
  const start = doc.resolve(from)
  if (start.parent.type.name === 'code_block' && start.sameParent(doc.resolve(to))) {
    return { ...scope, kind: 'code' }
  }
  try {
    const a = view.domAtPos(from)
    const b = view.domAtPos(to)
    const range = document.createRange()
    range.setStart(a.node, a.offset)
    range.setEnd(b.node, b.offset)
    if (!range.collapsed && view.dom.contains(range.commonAncestorContainer)) {
      return { ...scope, kind: 'rich', range }
    }
  } catch {
    // A node view may be in the middle of a redraw. Never widen the scope.
  }
  return null
}

export function captureRichSelection(view) {
  const sel = view?.state.selection
  return sel && !sel.empty ? documentScope(view, sel.from, sel.to) : null
}

export function mapRichSelection(scope, view, tr) {
  if (!scope?.doc || scope.doc !== tr.before || view.state.doc !== tr.doc) return scope
  return documentScope(view, tr.mapping.map(scope.from, -1), tr.mapping.map(scope.to, 1))
}

export function documentScopeUsable(scope, view) {
  return !!view && scope.doc === view.state.doc && scope.root === view.dom && scope.from < scope.to
}

export function findRichRanges(root, view, query, opts = {}, scope = null) {
  const ranges = []
  const matchTexts = []
  const result = { ranges, matchTexts }
  if (!root || !query) return result
  if (scope?.doc && !documentScopeUsable(scope, view)) return result
  const blocks = new Map()
  view?.state.doc.descendants((node, pos) => {
    if (node.type.name === 'code_block') {
      const dom = view.nodeDOM(pos)
      if (dom) blocks.set(dom, { dom, node, pos })
    }
    return !node.isTextblock
  })
  if (!blocks.size) return scope?.kind === 'code' ? result : findRangesInEl(root, query, opts, scope?.range)

  const matcher = compileFindMatcher(query, opts)
  if (matcher.error) return result
  let prose = []
  const flush = () => {
    if (!prose.length) return
    const group = findRangesInIndex(buildTextIndex(root, scope?.range, prose), matcher)
    for (let i = 0; i < group.ranges.length && ranges.length < MAX_FIND_MATCHES; i++) {
      ranges.push(group.ranges[i])
      matchTexts.push(group.matchTexts[i])
    }
    prose = []
  }
  for (const part of documentParts(root, blocks)) {
    if (part.nodeType === 3) {
      if (scope?.kind !== 'code') prose.push(part)
      continue
    }
    // A code block is a separate search region. Never project a prose range
    // across its controls, line numbers or the gaps in its virtual viewport.
    flush()
    if (ranges.length >= MAX_FIND_MATCHES) break
    // The DOM-only fallback has no safe offsets inside a virtualized block.
    if (scope && (!scope.doc || (scope.range && !scope.range.intersectsNode(part.dom)))) continue
    const base = part.pos + 1
    const text = part.node.textContent
    for (const { start, end } of matcher.findIn(text)) {
      const from = base + start
      const to = base + end
      if (scope && !(from >= scope.from && to <= scope.to)) continue
      ranges.push({ kind: 'code', block: part, from, to, start, end })
      matchTexts.push(text.slice(start, end))
      if (ranges.length >= MAX_FIND_MATCHES) break
    }
    if (ranges.length >= MAX_FIND_MATCHES) break
  }
  flush()
  return result
}

export function richMatchStart(view, range) {
  return range.kind === 'code' ? range.from : view.posAtDOM(range.startContainer, range.startOffset)
}

export function richResultsLive(view, snapshot, ranges) {
  if (!view || view.isDestroyed || snapshot?.root !== view.dom || snapshot.doc !== view.state.doc) return false
  return ranges.every((range) => range.kind === 'code'
    ? view.dom.contains(range.block.dom)
    : !range.collapsed && view.dom.contains(range.commonAncestorContainer))
}

// Plan every write against the same snapshot. Pair the matched text with its
// position before sorting so differently sized regex captures cannot swap.
export function richReplaceTransaction(view, snapshot, ranges, texts, index, replacement, query, opts) {
  if (!richResultsLive(view, snapshot, ranges)) return null
  const edits = []
  for (let i = 0; i < ranges.length; i++) {
    if (index != null && i !== index) continue
    const range = ranges[i]
    const from = richMatchStart(view, range)
    const to = range.kind === 'code' ? range.to : view.posAtDOM(range.endContainer, range.endOffset)
    if (from < 0 || to <= from || to > snapshot.doc.content.size) return null
    if (range.kind === 'code' && snapshot.doc.textBetween(from, to) !== texts[i]) return null
    edits.push({ from, to, text: expandReplacement(texts[i], replacement, query, opts) })
  }
  if (!edits.length) return null
  const tr = view.state.tr
  let boundary = snapshot.doc.content.size
  for (const { from, to, text } of edits.sort((a, b) => b.from - a.from)) {
    if (to > boundary) return null
    tr.insertText(text, from, to)
    boundary = from
  }
  return tr
}
