// Shared parser/serializer for Word-style image layout & sizing in Markdown.
//
// Default (unmodified) images stay standard Markdown: `![alt](src "caption")`.
// Once the user resizes, unlocks aspect ratio, changes alignment/wrap, or adds
// radius/border/shadow, we serialize as single-line, standards-compliant HTML
// (`<p align="..."><img ... /></p>` or `<figure ...><img ... /><figcaption>...</figcaption></figure>`)
// that renders identically in GitHub, Typora, browsers, HTML export, and PDF export.

export const IMAGE_ALIGNS = ['left', 'center', 'right', 'float-left', 'float-right']
export const IMAGE_RADII = [0, 6, 12, 20, 999]
export const IMAGE_WIDTH_PRESETS = [
  { label: '25%', value: '25%' },
  { label: '50%', value: '50%' },
  { label: '75%', value: '75%' },
  { label: '100%', value: '100%' }
]

const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }
const UNESC_MAP = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" }

export function escapeHtmlAttr(value) {
  return String(value ?? '').replace(/[&<>"]/g, (ch) => ESC_MAP[ch])
}

export function unescapeHtmlAttr(value) {
  return String(value ?? '').replace(/&(?:amp|lt|gt|quot|#39);/g, (ent) => UNESC_MAP[ent] || ent)
}

function parseTagAttrs(attrText) {
  const attrs = {}
  const re = /([a-zA-Z_:][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g
  let m
  while ((m = re.exec(attrText || '')) !== null) {
    const key = m[1].toLowerCase()
    const val = m[2] ?? m[3] ?? m[4] ?? ''
    attrs[key] = unescapeHtmlAttr(val)
  }
  return attrs
}

function parseStyleMap(styleText) {
  const map = {}
  for (const decl of String(styleText || '').split(';')) {
    const idx = decl.indexOf(':')
    if (idx <= 0) continue
    const prop = decl.slice(0, idx).trim().toLowerCase()
    const val = decl.slice(idx + 1).trim()
    if (prop && val) map[prop] = val
  }
  return map
}

export function normalizeDimension(raw, { allowPercent = true, min = 24, max = 4096 } = {}) {
  if (raw == null || raw === '') return ''
  const s = String(raw).trim().toLowerCase()
  if (s === 'auto') return ''
  if (allowPercent && /^\d+(?:\.\d+)?%$/.test(s)) {
    const n = Math.max(5, Math.min(100, Math.round(Number(s.slice(0, -1)))))
    return `${n}%`
  }
  const m = s.match(/^(\d+(?:\.\d+)?)(?:px)?$/)
  if (!m) return ''
  const n = Math.round(Number(m[1]))
  if (!Number.isFinite(n) || n <= 0) return ''
  return `${Math.max(min, Math.min(max, n))}px`
}

export function dimensionToPxNumber(dim) {
  const m = String(dim || '').trim().match(/^(\d+(?:\.\d+)?)px$/i)
  return m ? Math.round(Number(m[1])) : null
}

function parseRadius(styleVal) {
  if (!styleVal) return 0
  const s = String(styleVal).trim().toLowerCase()
  if (s === '50%' || s === '999px' || s === '9999px') return 999
  const m = s.match(/^(\d+(?:\.\d+)?)px$/)
  return m ? Math.max(0, Math.min(999, Math.round(Number(m[1])))) : 0
}

const SINGLE_IMG_RE = /^\s*<img\b([^>]*?)\/?\s*>\s*$/i
const P_IMG_RE = /^\s*<(p|div)\b([^>]*)>\s*<img\b([^>]*?)\/?\s*>\s*<\/\1>\s*$/i
const FIGURE_IMG_RE = /^\s*<figure\b([^>]*)>\s*<img\b([^>]*?)\/?\s*>\s*(?:<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>\s*)?<\/figure>\s*$/i

export function isManagedImageHtml(html) {
  if (typeof html !== 'string' || !html.includes('<img')) return false
  return SINGLE_IMG_RE.test(html) || P_IMG_RE.test(html) || FIGURE_IMG_RE.test(html)
}

export function parseImageHtml(html) {
  if (typeof html !== 'string') return null
  let wrapAttrs = {}
  let imgAttrs = null
  let caption = ''

  let m = FIGURE_IMG_RE.exec(html)
  if (m) {
    wrapAttrs = parseTagAttrs(m[1])
    imgAttrs = parseTagAttrs(m[2])
    caption = unescapeHtmlAttr((m[3] || '').replace(/<[^>]+>/g, '').trim())
  } else if ((m = P_IMG_RE.exec(html))) {
    wrapAttrs = parseTagAttrs(m[2])
    imgAttrs = parseTagAttrs(m[3])
  } else if ((m = SINGLE_IMG_RE.exec(html))) {
    imgAttrs = parseTagAttrs(m[1])
  } else {
    return null
  }

  const src = String(imgAttrs.src || '').trim()
  if (!src || /^\s*javascript:/i.test(src)) return null

  const wrapStyle = parseStyleMap(wrapAttrs.style)
  const imgStyle = parseStyleMap(imgAttrs.style)

  let align = 'left'
  const explicitAlign = String(wrapAttrs['data-qm-align'] || imgAttrs['data-qm-align'] || '').toLowerCase()
  if (IMAGE_ALIGNS.includes(explicitAlign)) {
    align = explicitAlign
  } else if (wrapStyle.float === 'left' || imgStyle.float === 'left') {
    align = 'float-left'
  } else if (wrapStyle.float === 'right' || imgStyle.float === 'right') {
    align = 'float-right'
  } else {
    const ta = String(wrapAttrs.align || wrapStyle['text-align'] || '').toLowerCase()
    if (ta === 'center' || ta === 'right' || ta === 'left') align = ta
  }

  const width = normalizeDimension(imgStyle.width || imgAttrs.width || '', { allowPercent: true })
  const height = normalizeDimension(imgStyle.height || imgAttrs.height || '', { allowPercent: false })
  const aspectAttr = imgAttrs['data-qm-aspect']
  const aspectLocked = aspectAttr === 'free' ? false : aspectAttr === 'lock' ? true : !height
  const radius = parseRadius(imgStyle['border-radius'])
  const border = Boolean(imgStyle.border && !/^none|0$/i.test(imgStyle.border))
  const shadow = Boolean(imgStyle['box-shadow'] && !/^none$/i.test(imgStyle['box-shadow']))
  const alt = String(imgAttrs.alt || '')
  const title = String(imgAttrs.title || '')

  return {
    src,
    alt,
    caption: caption || title,
    width,
    height,
    aspectLocked,
    align,
    radius,
    border,
    shadow
  }
}

export function isPlainDefaultImageLayout(layout) {
  if (!layout) return true
  const align = layout.align || 'left'
  return (
    !layout.caption &&
    !layout.width &&
    !layout.height &&
    align === 'left' &&
    !layout.radius &&
    !layout.border &&
    !layout.shadow
  )
}

export function serializeImageHtml(raw) {
  const src = String(raw?.src || '').trim()
  const alt = String(raw?.alt || '')
  const caption = String(raw?.caption || '').trim()
  const width = normalizeDimension(raw?.width, { allowPercent: true })
  const aspectLocked = raw?.aspectLocked !== false
  const height = aspectLocked ? '' : normalizeDimension(raw?.height, { allowPercent: false })
  const align = IMAGE_ALIGNS.includes(raw?.align) ? raw.align : 'left'
  const radius = Math.max(0, Math.min(999, Math.round(Number(raw?.radius) || 0)))
  const border = Boolean(raw?.border)
  const shadow = Boolean(raw?.shadow)

  const imgStyles = []
  if (width) imgStyles.push(`width:${width}`)
  if (height) {
    imgStyles.push(`height:${height}`)
    imgStyles.push('object-fit:fill')
  } else if (width) {
    imgStyles.push('height:auto')
  }
  imgStyles.push('max-width:100%')
  if (radius > 0) imgStyles.push(`border-radius:${radius >= 999 ? '50%' : `${radius}px`}`)
  if (border) imgStyles.push('border:1px solid rgba(128,128,128,0.45)')
  if (shadow) imgStyles.push('box-shadow:0 10px 28px rgba(0,0,0,0.18)')

  const imgAttrs = [`src="${escapeHtmlAttr(src)}"`]
  if (alt) imgAttrs.push(`alt="${escapeHtmlAttr(alt)}"`)
  const pxW = dimensionToPxNumber(width)
  const pxH = dimensionToPxNumber(height)
  if (pxW) imgAttrs.push(`width="${pxW}"`)
  else if (width.endsWith('%')) imgAttrs.push(`width="${width}"`)
  if (pxH) imgAttrs.push(`height="${pxH}"`)
  if (!aspectLocked && height) imgAttrs.push('data-qm-aspect="free"')
  if (imgStyles.length) imgAttrs.push(`style="${escapeHtmlAttr(imgStyles.join(';'))}"`)

  const imgTag = `<img ${imgAttrs.join(' ')} />`

  const isFloat = align === 'float-left' || align === 'float-right'
  const wrapStyles = []
  if (align === 'float-left') wrapStyles.push('float:left;margin:0.35em 1.25em 0.6em 0;max-width:65%')
  else if (align === 'float-right') wrapStyles.push('float:right;margin:0.35em 0 0.6em 1.25em;max-width:65%')
  else wrapStyles.push(`text-align:${align}`)

  if (caption) {
    if (!isFloat) wrapStyles.push('margin-left:0;margin-right:0')
    const figAttrs = [
      'class="qm-figure"',
      `data-qm-align="${align}"`,
      `style="${escapeHtmlAttr(wrapStyles.join(';'))}"`
    ]
    return `<figure ${figAttrs.join(' ')}>${imgTag}<figcaption>${escapeHtmlAttr(caption)}</figcaption></figure>`
  }

  const pAttrs = []
  if (!isFloat) pAttrs.push(`align="${align}"`)
  pAttrs.push(`data-qm-align="${align}"`)
  if (isFloat) pAttrs.push(`style="${escapeHtmlAttr(wrapStyles.join(';'))}"`)
  return `<p ${pAttrs.join(' ')}>${imgTag}</p>`
}

/**
 * Compute new image dimensions during a handle drag.
 * Handles: 'nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'.
 */
export function computeResizedImageBox({
  handle,
  startWidth,
  startHeight,
  dx,
  dy,
  aspectLocked = true,
  naturalRatio = null,
  minSize = 32,
  maxWidth = 1600,
  maxHeight = 2000
}) {
  const sw = Math.max(minSize, Number(startWidth) || 200)
  const sh = Math.max(minSize, Number(startHeight) || 150)
  const ratio = Number.isFinite(naturalRatio) && naturalRatio > 0 ? naturalRatio : sw / sh

  const hasE = handle.includes('e')
  const hasW = handle.includes('w')
  const hasS = handle.includes('s')
  const hasN = handle.includes('n')

  let nextW = sw + (hasE ? dx : hasW ? -dx : 0)
  let nextH = sh + (hasS ? dy : hasN ? -dy : 0)

  if (aspectLocked) {
    if ((hasN || hasS) && !hasE && !hasW) {
      nextH = Math.max(minSize, Math.min(maxHeight, nextH))
      nextW = nextH * ratio
    } else {
      nextW = Math.max(minSize, Math.min(maxWidth, nextW))
      nextH = nextW / ratio
    }
    if (nextW > maxWidth) {
      nextW = maxWidth
      nextH = nextW / ratio
    }
    if (nextH > maxHeight) {
      nextH = maxHeight
      nextW = nextH * ratio
    }
  } else {
    nextW = Math.max(minSize, Math.min(maxWidth, nextW))
    nextH = Math.max(minSize, Math.min(maxHeight, nextH))
  }

  return {
    width: Math.max(minSize, Math.round(nextW)),
    height: Math.max(minSize, Math.round(nextH))
  }
}
