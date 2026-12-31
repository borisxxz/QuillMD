// Adapted from HorseMD 3e797a544bc32d32083139957f35464deb1e3fee (MIT),
// src/renderer/src/lib/markmap.js. The only document input to SVG is text
// and a bounded set of layout choices. No autoloader, external assets or HTML.
export const isMarkmapLanguage = language => /^markmap$/i.test(String(language || '').trim())

let loading
function modules() {
  return loading ??= Promise.all([import('@markmap/parse'), import('@markmap/render')])
    .then(([{ parse }, render]) => ({
      parse,
      render,
      measurer: typeof document === 'undefined' ? render.approximateMeasurer : render.createCanvasMeasurer(),
      plugins: [render.basicContent, render.createImageContent({ allow: () => false })]
    }))
    .catch(error => { loading = null; throw error })
}

const aliases = {
  initialExpandLevel: 'foldLevel', colorFreezeLevel: 'colorDepth', maxWidth: 'wrapWidth',
  spacingHorizontal: 'levelGap', spacingVertical: 'siblingGap'
}
const limits = { foldLevel: 32, colorDepth: 32, wrapWidth: 1024, levelGap: 400, siblingGap: 200 }

// A map may request a built-in layout or a hex palette, never arbitrary
// styles, scripts, plugin names or resource URLs from YAML frontmatter.
export function markmapOptions(input) {
  const out = {}
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out
  for (const [key, value] of Object.entries(input)) {
    const name = Object.hasOwn(aliases, key) ? aliases[key] : key
    if (Object.hasOwn(limits, name)) {
      const n = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value
      if (Number.isInteger(n) && n >= 0 && n <= limits[name]) out[name] = n
    } else if (name === 'layout' && ['tree', 'two-sided', 'org-chart'].includes(value)) {
      out.layout = value
    } else if (name === 'theme' && ['classic', 'cards', 'minimal'].includes(value)) {
      out.theme = value
    } else if (name === 'color') {
      const colors = Array.isArray(value) ? value : [value]
      if (colors.length && colors.length <= 32 &&
          colors.every(c => typeof c === 'string' && /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(c))) out.color = colors
    }
  }
  return out
}

// Strip navigation and image primitives even if a future content plugin
// starts creating them. The SVG serializer escapes all text and attributes.
function drawingOnly(primitives) {
  const safe = []
  for (const p of primitives) {
    if (p.kind === 'group') safe.push({ ...p, children: drawingOnly(p.children) })
    else if (p.kind === 'rect' || p.kind === 'path' || p.kind === 'text') safe.push(p)
  }
  return safe
}

export async function drawMarkmap(source, { folded = null, paper = false } = {}) {
  const text = String(source || '').replace(/\r\n?/g, '\n')
  if (!text.trim()) return null
  if (text.length > 65536) throw new RangeError('Map source too large')
  const { parse, render, measurer, plugins } = await modules()
  const { root, frontmatter } = parse(text)
  if (!root.children.length && !root.content.length) return null
  const { options, json } = render.resolveRenderOptions({ wrapWidth: 320 }, markmapOptions(frontmatter?.markmap))
  const branches = new Set()
  const closed = new Set()
  let count = 0
  function visit(node, depth, inherited) {
    if (++count > 512 || depth > 32) throw new RangeError('Map tree too large')
    if (!node.children.length) return
    branches.add(node.id)
    const all = inherited || node.data.foldAll
    const initially = all || node.data.fold || depth >= (json.foldLevel ?? Infinity)
    if (folded == null ? initially : folded.has(node.id)) closed.add(node.id)
    for (const child of node.children) visit(child, depth + 1, all)
  }
  visit(root, 0, false)
  const { theme, bounds, primitives } = render.renderTree(root, { ...options, folded: closed, plugins, measurer })
  const box = [bounds.x - 8, bounds.y - 8, bounds.width + 16, bounds.height + 16].map(n => Math.ceil(n))
  const [x, y, width, height] = box
  if (!box.every(Number.isFinite) || width <= 0 || height <= 0 || width > 16384 || height > 16384 ||
      width * height > 32 * 1024 * 1024) throw new RangeError('Map dimensions out of range')
  const drawing = render.primitivesToSVG(drawingOnly(primitives))
  // Escaping tags does not make control characters or unpaired surrogates
  // valid XML. Such a picture cannot safely round-trip through a data URL.
  if (/[^\t\n\r\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u.test(drawing)) {
    throw new TypeError('Invalid XML text')
  }
  const tokens = render.tokensToCSS(theme.tokens).replace(/"/g, '&quot;')
  const background = paper ? `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="white"/>` : ''
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" class="hm-markmap" width="${width}" height="${height}" viewBox="${box.join(' ')}" style="${tokens}">${background}${drawing}</svg>`
  return { svg, branches, folded: closed }
}

// An export always shows every branch. An empty result leaves the original
// code block in the document instead of substituting a partial picture.
export async function renderMarkmapForExport(source) {
  try {
    return (await drawMarkmap(source, { folded: new Set(), paper: true }))?.svg || ''
  } catch {
    return ''
  }
}
