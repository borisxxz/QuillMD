// Adapted from HorseMD. Keep the literal text and never turn a target into an href.
import { Plugin } from '@milkdown/prose/state'
import { Decoration, DecorationSet } from '@milkdown/prose/view'
import { scanWikiLinks } from '../lib/wiki-links.js'

const linksByBlock = new WeakMap()
const NONE = []
// Offsets inside the text block. Inline code, links and atoms are no part of one.
function linksIn(node) {
  let links = linksByBlock.get(node)
  if (links) return links
  links = NONE
  if (node.isTextblock && !node.type.spec.code && node.textContent.includes('[[')) {
    let text = ''
    node.forEach((child) => {
      const plain = child.isText && !child.marks.some(({ type }) => type.name === 'link' || /^inline_?code$/i.test(type.name))
      text += plain ? child.text : '\uFFFC'.repeat(child.nodeSize)
    })
    links = scanWikiLinks(text)
  }
  linksByBlock.set(node, links)
  return links
}

// The link that has `pos` in it or at one of its ends, in document positions.
export function wikiLinkAt(state, pos) {
  if (pos < 0 || pos > state.doc.content.size) return null
  const $pos = state.doc.resolve(pos)
  if (!$pos.parent.isTextblock) return null
  const start = $pos.start()
  const found = linksIn($pos.parent).find((link) => start + link.from <= pos && pos <= start + link.to)
  return found ? {
    ...found,
    from: start + found.from,
    to: start + found.to,
    textFrom: start + found.textFrom,
    textTo: start + found.textTo
  } : null
}

function draw(doc) {
  const spans = []
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return
    for (const link of linksIn(node)) {
      spans.push(Decoration.inline(pos + 1 + link.from, pos + 1 + link.to, { class: 'hm-wiki-text' }))
    }
    return false
  })
  return DecorationSet.create(doc, spans)
}

export function wikiLinkPlugin(open) {
  return new Plugin({
    state: {
      init: (_, state) => draw(state.doc),
      apply: (tr, prev) => tr.docChanged ? draw(tr.doc) : prev
    },
    props: {
      decorations(state) { return this.getState(state) },
      handleClick(view, pos, event) {
        if (!(event.ctrlKey || event.metaKey) || !event.target.closest?.('.hm-wiki-text')) return false
        const link = wikiLinkAt(view.state, pos)
        if (!link || !open) return false
        open(link.target, view.dom)
        return true
      }
    }
  })
}
