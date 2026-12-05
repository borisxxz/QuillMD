// Pure parser/serializer for Word-style paragraph/heading layout comments,
// manual page breaks, and live Table of Contents placeholders.
//
// Paragraph/heading layout uses a single-line HTML comment immediately before
// the target Markdown block so the block itself remains 100% native editable
// Markdown (bold, links, math, IME, headings outline all work natively):
//   <!-- quillmd-style: {"align":"center","indent":2} -->

const BLOCK_STYLE_RE = /^\s*<!--\s*quillmd-style:\s*(\{[\s\S]*?\})\s*-->\s*$/
const TOC_COMMENT_RE = /^\s*<!--\s*quillmd-toc\s*-->\s*$/i
const PAGE_BREAK_RE = /^\s*<div\b[^>]*(?:class\s*=\s*["'][^"']*\bqm-page-break\b[^"']*["']|(?:page-break-after|break-after)\s*:\s*(?:always|page))[^>]*>\s*<\/div>\s*$/i

export const BLOCK_ALIGNS = ['left', 'center', 'right', 'justify']

export const PAGE_BREAK_HTML = '<div class="qm-page-break" style="page-break-after: always; break-after: page;"></div>'
export const TOC_COMMENT_HTML = '<!-- quillmd-toc -->'

export function isBlockStyleComment(value) {
  return typeof value === 'string' && BLOCK_STYLE_RE.test(value)
}

export function isTocComment(value) {
  return typeof value === 'string' && TOC_COMMENT_RE.test(value)
}

export function isTocParagraphText(text) {
  return /^\s*\[toc\]\s*$/i.test(String(text || ''))
}

export function isPageBreakHtml(value) {
  return typeof value === 'string' && PAGE_BREAK_RE.test(value)
}

export function sanitizeBlockStyle(raw) {
  if (!raw || typeof raw !== 'object') return null
  const out = {}
  if (typeof raw.align === 'string') {
    const a = raw.align.trim().toLowerCase()
    if (BLOCK_ALIGNS.includes(a) && a !== 'left') out.align = a
  }
  if (raw.indent === true) {
    out.indent = 2
  } else if (raw.indent != null && raw.indent !== false && raw.indent !== 0) {
    const n = Number(raw.indent)
    if (Number.isFinite(n) && n > 0) out.indent = Math.min(8, Math.round(n * 2) / 2)
  }
  if (raw.lineHeight != null && raw.lineHeight !== '') {
    const lh = Number(raw.lineHeight)
    if (Number.isFinite(lh) && lh >= 1 && lh <= 3.5) out.lineHeight = Math.round(lh * 20) / 20
  }
  if (raw.spaceBefore != null && raw.spaceBefore !== '') {
    const sb = Math.round(Number(raw.spaceBefore))
    if (Number.isFinite(sb) && sb > 0 && sb <= 96) out.spaceBefore = sb
  }
  if (raw.spaceAfter != null && raw.spaceAfter !== '') {
    const sa = Math.round(Number(raw.spaceAfter))
    if (Number.isFinite(sa) && sa > 0 && sa <= 96) out.spaceAfter = sa
  }
  return Object.keys(out).length ? out : null
}

export function parseBlockStyleComment(value) {
  if (typeof value !== 'string') return null
  const m = BLOCK_STYLE_RE.exec(value)
  if (!m) return null
  try {
    return sanitizeBlockStyle(JSON.parse(m[1]))
  } catch {
    return null
  }
}

export function serializeBlockStyleComment(style) {
  const clean = sanitizeBlockStyle(style)
  if (!clean) return null
  return `<!-- quillmd-style: ${JSON.stringify(clean)} -->`
}

export function blockStyleToInlineCss(style) {
  const clean = sanitizeBlockStyle(style)
  if (!clean) return ''
  const parts = []
  if (clean.align) parts.push(`text-align:${clean.align}`)
  if (clean.indent) parts.push(`text-indent:${clean.indent}em`)
  if (clean.lineHeight) parts.push(`line-height:${clean.lineHeight}`)
  if (clean.spaceBefore) parts.push(`margin-top:${clean.spaceBefore}px`)
  if (clean.spaceAfter) parts.push(`margin-bottom:${clean.spaceAfter}px`)
  return parts.join(';')
}
