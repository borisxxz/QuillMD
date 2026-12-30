import { createElement as h } from 'react'
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkGfm from 'remark-gfm'
import remarkCjkFriendly from 'remark-cjk-friendly'
import remarkFrontmatter from 'remark-frontmatter'

const parser = unified().use(remarkParse).use(remarkCjkFriendly).use(remarkFrontmatter).use(remarkGfm)

// This is a reader, not a second editor or an HTML renderer. All DOM elements
// and attributes are chosen here. No URLs, raw HTML, AST data or CSS from a
// document can turn into active content, even if the CSP is later relaxed.
export function readingView(markdown, imageLabel) {
  if (!markdown || markdown.length > 256 * 1024) return null
  let remaining = 30000
  function render(node, key, depth) {
    if (--remaining < 0 || depth > 72) throw new RangeError('Complex document')
    const children = () => node.children.map((child, index) => render(child, index, depth + 1))
    const wrap = (tag, props) => h(tag, { key, ...props }, children())
    switch (node.type) {
      case 'root': return children()
      case 'paragraph': return wrap('p')
      case 'heading': return wrap('h' + node.depth)
      case 'blockquote': return wrap('blockquote')
      case 'strong': return wrap('strong')
      case 'emphasis': return wrap('em')
      case 'delete': return wrap('del')
      case 'thematicBreak': return h('hr', { key })
      case 'break': return h('br', { key })
      case 'text': return node.value
      case 'inlineCode':
      case 'html': return h('code', { key }, node.value)
      case 'code':
      case 'yaml': return h('pre', { key }, h('code', null, node.value))
      case 'link':
      case 'linkReference': return wrap('span', { className: 'reference' })
      case 'image':
      case 'imageReference': return h('span', { key, className: 'attachment' }, node.alt ? imageLabel + ' · ' + node.alt : imageLabel)
      case 'list': return node.ordered ? wrap('ol', { start: node.start }) : wrap('ul')
      case 'listItem':
        if (typeof node.checked !== 'boolean') return wrap('li')
        return h('li', { key, className: 'task' }, node.checked ? '☑ ' : '☐ ', children())
      case 'table': {
        const [head, ...body] = children()
        return h('div', { key, className: 'table-scroll', tabIndex: 0 },
          h('table', null, h('thead', null, head), h('tbody', null, body)))
      }
      case 'tableRow': return h('tr', { key }, node.children.map((cell, index) =>
        h(key === 0 ? 'th' : 'td', { key: index }, render(cell, index, depth + 1))))
      case 'tableCell': return children()
      case 'footnoteReference': return h('sup', { key }, '[' + node.label + ']')
      case 'footnoteDefinition': return h('aside', { key }, '[' + node.label + '] ', children())
      // Definitions contain hidden link targets. Leave them in the raw view.
      case 'definition': return null
      default: return node.value || ''
    }
  }
  try {
    const content = render(parser.parse(markdown), 0, 0)
    return content.some(Boolean) ? content : null
  } catch {
    // Keep the original available even when Markdown is too deep to parse.
    return null
  }
}

export function acceptSnapshot(previous, incoming) {
  if (!Number.isSafeInteger(incoming?.revision) || typeof incoming.markdown !== 'string') return previous
  if (previous && (previous.detached || previous.revision >= incoming.revision)) return previous
  return incoming
}
