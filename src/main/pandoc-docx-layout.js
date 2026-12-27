import { MAX_WORD_IMAGES, MAX_WORD_IMAGE_BYTES, PAGE_BREAK_HTML, wordImageLayout } from '../shared/word-layout.js'

const PAGE_BREAK_XML = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'
const EMPTY_ATTRS = ['', [], []]
const text = value => ({ t: 'Str', c: value })
const paragraph = inline => ({ t: 'Para', c: [inline] })
const isLayoutTag = value => /^<(?:div|p|figure)\b[^>\r\n]*(?:data-qm-align=|qm-page-break)/.test(value)
const lineBreak = () => ({ t: 'LineBreak' })

export const hasWordLayout = markdown => typeof markdown === 'string' &&
  /<br\s*\/?>|qm-page-break|data-qm-align=/i.test(markdown)

function imageBlock(layout, png) {
  const blocks = []
  if (png) {
    const dimensions = []
    if (layout.width) dimensions.push(['width', layout.width])
    if (layout.height) dimensions.push(['height', layout.height])
    // Only pass snapshot bytes to Pandoc. Never turn the HTML src into an
    // Image target (which would give the writer a new file or URL to open).
    blocks.push(paragraph({
      t: 'Image', c: [['', [], dimensions], layout.alt ? [text(layout.alt)] : [], [png, '']]
    }))
  } else if (layout.alt && layout.alt !== layout.caption) {
    blocks.push(paragraph(text(layout.alt)))
  }
  if (layout.caption) blocks.push(paragraph(text(layout.caption)))
  return { t: 'Div', c: [EMPTY_ATTRS, blocks] }
}

// GFM groups block HTML and all following lines up to a blank line. Only
// unpack a run starting with a complete toolbar block. Preserve adjacent
// prose literally, without parsing it as fresh Markdown, links or HTML.
function wordBlocks(html, takeImage, warn) {
  if (!isLayoutTag(html) && !/^<br[ \t]*\/?>(?:[ \t]*\r?\n|$)/i.test(html)) {
    // A toolbar block nested inside an arbitrary HTML container cannot be
    // safely separated. Never flag literal examples inside pre/code/comments.
    if (/(?:data-qm-align=|qm-page-break)/.test(html) &&
        !/<(?:!--|script\b|style\b|pre\b|code\b|textarea\b)/i.test(html) &&
        html.split(/\r?\n/).some(line => isLayoutTag(line.trim()))) warn('mixed')
    return null
  }
  const blocks = []
  let leadingBreaks = null
  for (const line of html.split(/\r?\n/)) {
    const value = line.trim()
    if (/^<br\s*\/?>$/i.test(value)) {
      if (!leadingBreaks) {
        leadingBreaks = []
        blocks.push({ t: 'Para', c: leadingBreaks })
      }
      leadingBreaks.push(lineBreak())
      continue
    }
    if (value === PAGE_BREAK_HTML) {
      blocks.push({ t: 'RawBlock', c: ['openxml', PAGE_BREAK_XML] })
      leadingBreaks = null
      continue
    }
    const layout = wordImageLayout(value)
    if (layout) {
      const png = takeImage(value)
      if (!png) warn('images')
      blocks.push(imageBlock(layout, png))
    } else {
      const pieces = line.split(/<br\s*\/?>/i)
      if (!blocks.length || pieces.some(part => /<[a-z!/?]/i.test(part))) {
        // Do not expose the contents of a nested script, comment or malformed
        // wrapper. The remainder has no reliable document boundary.
        warn('mixed')
        break
      }
      const inlines = leadingBreaks || []
      for (const [i, piece] of pieces.entries()) {
        if (i) inlines.push(lineBreak())
        if (piece) inlines.push(text(piece))
      }
      if (!leadingBreaks) blocks.push({ t: 'Para', c: inlines })
    }
    leadingBreaks = null
  }
  if (blocks.length < 2) return blocks[0] || null
  return { t: 'Div', c: [EMPTY_ATTRS, blocks] }
}

// Work on parsed HTML nodes, never on raw Markdown. A literal in a code
// fence, escaped text, an image alt or a code span must stay literal.
export function applyWordLayout(blocks, images) {
  const snapshots = new Map()
  if (Array.isArray(images)) {
    for (const item of images.slice(0, MAX_WORD_IMAGES)) {
      if (typeof item?.html === 'string' && typeof item.png === 'string' &&
          item.png.length <= MAX_WORD_IMAGE_BYTES &&
          /^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/.test(item.png)) {
        snapshots.set(item.html, item.png)
      }
    }
  }
  let remaining = MAX_WORD_IMAGE_BYTES
  let count = 0
  const takeImage = html => {
    const png = snapshots.get(html)
    if (!png || count >= MAX_WORD_IMAGES || png.length > remaining) return null
    count++
    remaining -= png.length
    return png
  }
  let changed = false
  let warning = null
  const warn = reason => { if (warning !== 'mixed') warning = reason }
  const pending = [blocks]
  while (pending.length) {
    for (const node of pending.pop()) {
      if (Array.isArray(node)) {
        pending.push(node)
      } else if (node?.t === 'RawInline' && node.c[0] === 'html') {
        if (/^<br\s*\/?>$/i.test(node.c[1])) {
          node.t = 'LineBreak'
          delete node.c
          changed = true
        } else if (isLayoutTag(node.c[1])) warn('mixed')
      } else if (node?.t === 'RawBlock' && node.c[0] === 'html') {
        const replacement = wordBlocks(node.c[1].trim(), takeImage, warn)
        if (replacement) {
          Object.assign(node, replacement)
          changed = true
        }
      } else if (node?.t !== 'Image' && Array.isArray(node?.c)) {
        pending.push(node.c)
      }
    }
  }
  return { changed, warning }
}
