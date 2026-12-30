// Compile a Typora theme to a self-contained, offline stylesheet. Parse CSS
// before inspecting declarations. Never emit raw at-rules or source fragments.
import { dirname, resolve } from 'node:path'
import postcss from 'postcss'
import { invalidTheme, readThemeFile, themeTarget, tooLarge } from './theme-files.js'

const MAX_CSS = 1024 * 1024
const MAX_ASSET = 2 * 1024 * 1024
export const MAX_COMPILED = 8 * 1024 * 1024
const IMPORT = /^(?:url\(\s*(['"]?)([^'")]+)\1\s*\)|(['"])([^'"]+)\3)\s*(.*)$/i
const safeCondition = (value) => /^[\w\s.,:()/%+-]*$/.test(value) &&
  !/\/\*|\/\/|(?:url|image-set|src)\s*\(/i.test(value)
const SAFE_FUNCTION = /^(?:var|calc|min|max|clamp|rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch|color|color-mix|light-dark|(?:repeating-)?(?:linear|radial|conic)-gradient|counter|counters|repeat|minmax|fit-content|format|local|translate[xy]?|scale[xy]?|rotate|cubic-bezier|steps)$/i
const parseImport = (params) => {
  const match = IMPORT.exec(params.trim())
  return match && { file: (match[2] || match[4]).trim(), media: match[5] }
}

export function localImportRefs(css) {
  const refs = []
  postcss.parse(css).walkAtRules(/^import$/i, (rule) => {
    const ref = parseImport(rule.params)?.file
    if (ref) refs.push(ref)
  })
  return refs
}

// Sniff supported passive resources. SVG, HTML, arbitrary data URLs and local
// file URLs never enter the document, even under a misleading extension.
function mimeOf(bytes) {
  const head = bytes.toString('latin1', 0, 12)
  if (head.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png'
  if (head.startsWith('\xff\xd8\xff')) return 'image/jpeg'
  if (/^GIF8[79]a/.test(head)) return 'image/gif'
  if (/^RIFF....WEBP/s.test(head)) return 'image/webp'
  if (head.startsWith('wOFF')) return 'font/woff'
  if (head.startsWith('wOF2')) return 'font/woff2'
  if (head.startsWith('\x00\x01\x00\x00')) return 'font/ttf'
  if (head.startsWith('OTTO')) return 'font/otf'
  throw invalidTheme()
}

async function inlineAsset(ref, base, state) {
  let bytes
  if (/^data:/i.test(ref)) {
    const inline = /^data:(?:image|font|application)\/[\w.+-]+;base64,([a-z0-9+/]+=*)$/i.exec(ref)
    if (!inline) throw invalidTheme()
    bytes = Buffer.from(inline[1], 'base64')
  } else {
    if (state.inlineOnly || ++state.assets > 64) throw invalidTheme()
    const file = themeTarget(state.root, base, ref)
    if (!/\.(?:png|jpe?g|gif|webp|woff2?|ttf|otf)$/i.test(file)) throw invalidTheme()
    bytes = await readThemeFile(state.root, file, MAX_ASSET)
  }
  if (bytes.length > MAX_ASSET || (state.bytes += bytes.length) > MAX_COMPILED) throw tooLarge()
  return `url("data:${mimeOf(bytes)};base64,${bytes.toString('base64')}")`
}

// CSS escapes can disguise function names. Only allow them in an entire
// quoted icon glyph. Unknown functions (including image-set's string URL
// shorthand), malformed url() and all unresolved resource references fail
// closed, dropping the entire declaration rather than a piece of its value.
async function valueOf(decl, base, state) {
  const value = decl.value.trim()
  const prop = decl.prop.toLowerCase()
  if (!/^(?:--[\w-]+|-?[a-z][\w-]*)$/i.test(prop) ||
      /^(?:--hm-|behavior$|-moz-binding$|-webkit-app-region$|app-region$|z-index$)/.test(prop) ||
      (prop === 'position' && !/^(relative|static)$/i.test(value))) throw invalidTheme()
  if (prop === 'content' && /^(['"])\\[a-f\d]{1,6}\1$/i.test(value)) return value
  if (!value || /[\\{}<>@\u0000-\u0008\u000b\u000e-\u001f]|\/\*/.test(value)) throw invalidTheme()
  const token = /"[^"]*"|'[^']*'|url\(\s*(?:"([^"]+)"|'([^']+)'|([^'")\s]+))\s*\)|([-\w]+)\(|[^"'a-zA-Z\d_();-]+|[-\w]+|[()]/giy
  const parts = []
  let index = 0
  while (index < value.length) {
    const match = token.exec(value)
    if (!match) throw invalidTheme()
    index = token.lastIndex
    const ref = match[1] || match[2] || match[3]
    if (ref) parts.push(await inlineAsset(ref.trim(), base, state))
    else {
      if (match[4] && !SAFE_FUNCTION.test(match[4])) throw invalidTheme()
      if (/^(?:javascript|vbscript|file|https?|blob|data):/i.test(value.slice(match.index, index + 1))) throw invalidTheme()
      parts.push(match[0])
    }
  }
  return parts.join('')
}

async function compileRules(nodes, base, state, depth) {
  if (depth > 12) throw tooLarge()
  const output = []
  for (const node of nodes) {
    if (++state.nodes > 20000) throw tooLarge()
    if (node.type === 'comment') continue
    const at = node.type === 'atrule' ? node.name.toLowerCase() : ''
    if (at === 'charset') continue
    if (at === 'import') {
      const ref = parseImport(node.params)
      try {
        if (state.inlineOnly || !ref || !safeCondition(ref.media)) throw invalidTheme()
        const file = themeTarget(state.root, base, ref.file)
        const css = await compileFile(file, state, depth + 1)
        if (css) output.push(ref.media ? `@media ${ref.media} {\n${css}\n}` : css)
      } catch (error) {
        if (error.code === 'THEME_LIMIT' || error.name === 'CssSyntaxError') throw error
        state.skipped++
      }
      continue
    }
    if (['media', 'supports', 'layer'].includes(at) && node.nodes && safeCondition(node.params)) {
      const rules = await compileRules(node.nodes, base, state, depth + 1)
      if (rules) output.push(`@${at} ${node.params} {\n${rules}\n}`)
      continue
    }
    const selector = at === 'font-face' ? '@font-face' : node.selector
    if (!node.nodes || !selector || (at !== 'font-face' &&
        (node.type !== 'rule' || /[\\@{};<]|\/\*/.test(selector)))) {
      state.skipped++
      continue
    }
    const declarations = []
    for (const decl of node.nodes) {
      if (++state.nodes > 20000) throw tooLarge()
      if (decl.type === 'comment') continue
      try {
        if (decl.type !== 'decl') throw invalidTheme()
        const value = await valueOf(decl, base, state)
        declarations.push(`${decl.prop}: ${value}${decl.important ? ' !important' : ''};`)
      } catch (error) {
        if (error.code === 'THEME_LIMIT') throw error
        state.skipped++
      }
    }
    if (declarations.length) {
      if (at !== 'font-face') state.rules++
      output.push(`${selector} { ${declarations.join(' ')} }`)
    }
  }
  return output.join('\n')
}

async function compileFile(file, state, depth) {
  if (!/\.css$/i.test(file)) throw invalidTheme()
  if (state.seen.has(file)) return ''
  if (state.seen.size >= 64 || depth > 8) throw tooLarge()
  state.seen.add(file)
  const bytes = await readThemeFile(state.root, file, state.remaining)
  state.remaining -= bytes.length
  const source = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  const sheet = postcss.parse(source)
  return compileRules(sheet.nodes, dirname(file), state, depth)
}

export async function compileTheme(full, root, { inlineOnly = false } = {}) {
  const state = {
    root: resolve(root), seen: new Set(), inlineOnly,
    remaining: inlineOnly ? MAX_COMPILED : MAX_CSS,
    bytes: 0, nodes: 0, assets: 0, rules: 0, skipped: 0
  }
  const css = await compileFile(resolve(full), state, 0)
  if (!state.rules) throw invalidTheme()
  if (Buffer.byteLength(css) > MAX_COMPILED) throw tooLarge()
  return { css, skipped: state.skipped }
}

export async function loadThemeCss(full, root) {
  return (await compileTheme(full, root)).css
}
