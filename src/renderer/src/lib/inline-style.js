// Pure inline CSS helpers for Word-style text formatting via `<span style="...">`.
// Merging styles onto a single `<span>` avoids nested `<span><span>` pairs,
// which keeps `editor-html-span.js` (non-nested editable mark) 100% happy.

const SAFE_COLOR_RE = /^(?:#[0-9a-fA-F]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)|[a-zA-Z]{3,20})$/
const SAFE_FONT_SIZE_RE = /^(?:[89]|[1-6]\d|72)(?:\.\d+)?px$/
const SAFE_FONT_FAMILY_RE = /^[a-zA-Z0-9\u4e00-\u9fff\s,'"-]{1,120}$/

export const TEXT_COLORS = [
  { id: 'default', labelZh: '默认颜色', labelEn: 'Default', value: '' },
  { id: 'red', labelZh: '绯红', labelEn: 'Red', value: '#dc2626' },
  { id: 'orange', labelZh: '橘橙', labelEn: 'Orange', value: '#ea580c' },
  { id: 'amber', labelZh: '琥珀', labelEn: 'Amber', value: '#d97706' },
  { id: 'green', labelZh: '翠绿', labelEn: 'Green', value: '#16a34a' },
  { id: 'teal', labelZh: '青碧', labelEn: 'Teal', value: '#0d9488' },
  { id: 'blue', labelZh: '宝石蓝', labelEn: 'Blue', value: '#2563eb' },
  { id: 'indigo', labelZh: '靛蓝', labelEn: 'Indigo', value: '#4f46e5' },
  { id: 'purple', labelZh: '紫罗兰', labelEn: 'Purple', value: '#9333ea' },
  { id: 'pink', labelZh: '玫粉', labelEn: 'Pink', value: '#db2777' },
  { id: 'brown', labelZh: '咖啡棕', labelEn: 'Brown', value: '#92400e' },
  { id: 'gray', labelZh: '中性灰', labelEn: 'Gray', value: '#64748b' }
]

export const INLINE_FONT_SIZES = [12, 13, 14, 15, 16, 18, 20, 22, 24, 28, 32, 36, 48]

export const INLINE_FONT_FAMILIES = [
  { id: '', labelZh: '默认字体', labelEn: 'Default' },
  { id: "'Microsoft YaHei', 'PingFang SC', sans-serif", labelZh: '微软雅黑 / 苹方', labelEn: 'Sans (YaHei)' },
  { id: "'SimSun', 'Songti SC', 'Noto Serif SC', serif", labelZh: '宋体', labelEn: 'Songti Serif' },
  { id: "'SimHei', 'Heiti SC', sans-serif", labelZh: '黑体', labelEn: 'Heiti Bold' },
  { id: "'KaiTi', 'Kaiti SC', serif", labelZh: '楷体', labelEn: 'Kaiti' },
  { id: "'FangSong', 'STFangsong', serif", labelZh: '仿宋', labelEn: 'FangSong' },
  { id: "Georgia, 'Times New Roman', serif", labelZh: 'Georgia 衬线', labelEn: 'Georgia' },
  { id: "'Times New Roman', Times, serif", labelZh: 'Times New Roman', labelEn: 'Times New Roman' },
  { id: "'JetBrains Mono', Consolas, monospace", labelZh: '等宽代码', labelEn: 'Monospace' }
]

export function parseSpanOpenStyle(openTag) {
  const out = {}
  if (typeof openTag !== 'string') return out
  const colorAttr = openTag.match(/\bcolor\s*=\s*(?:"([^"]*)"|'([^']*)')/i)
  if (colorAttr) {
    const v = (colorAttr[1] ?? colorAttr[2] ?? '').trim()
    if (SAFE_COLOR_RE.test(v)) out.color = v
  }
  const m = openTag.match(/\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/i)
  if (!m) return out
  const raw = m[1] ?? m[2] ?? ''
  for (const part of raw.split(';')) {
    const idx = part.indexOf(':')
    if (idx <= 0) continue
    const k = part.slice(0, idx).trim().toLowerCase()
    const v = part.slice(idx + 1).trim()
    if (!k || !v) continue
    if (k === 'color' && SAFE_COLOR_RE.test(v)) out.color = v
    else if (k === 'background-color' && SAFE_COLOR_RE.test(v)) out['background-color'] = v
    else if (k === 'font-size' && SAFE_FONT_SIZE_RE.test(v)) out['font-size'] = v
    else if (k === 'font-family' && SAFE_FONT_FAMILY_RE.test(v)) out['font-family'] = v
    else if (k === 'text-decoration' && /^(?:underline|line-through|none|underline\s+line-through)$/i.test(v)) {
      out['text-decoration'] = v.toLowerCase()
    }
  }
  return out
}

export function mergeSpanStyle(existingOpenTag, patch) {
  const base = parseSpanOpenStyle(existingOpenTag)
  for (const [key, val] of Object.entries(patch || {})) {
    const k = key.toLowerCase()
    if (val == null || val === '') {
      delete base[k]
      continue
    }
    const v = String(val).trim()
    if ((k === 'color' || k === 'background-color') && SAFE_COLOR_RE.test(v)) base[k] = v
    else if (k === 'font-size' && SAFE_FONT_SIZE_RE.test(v)) base[k] = v
    else if (k === 'font-family' && SAFE_FONT_FAMILY_RE.test(v)) base[k] = v.replace(/"/g, "'")
    else if (k === 'text-decoration' && /^(?:underline|line-through|none)$/i.test(v)) {
      if (v.toLowerCase() === 'none') delete base[k]
      else base[k] = v.toLowerCase()
    }
  }
  const entries = Object.entries(base)
  if (!entries.length) return null
  // Pure underline without any other inline style uses semantic `<u>...</u>`!
  if (entries.length === 1 && base['text-decoration'] === 'underline') {
    return { tag: 'u', open: '<u>', close: '</u>' }
  }
  const styleText = entries.map(([k, v]) => `${k}: ${v}`).join('; ')
  return { tag: 'span', open: `<span style="${styleText}">`, close: '</span>' }
}

export function isUnderlineOpenTag(openTag) {
  if (typeof openTag !== 'string') return false
  if (/^<u(?:\s|>)/i.test(openTag.trim())) return true
  const style = parseSpanOpenStyle(openTag)
  return Boolean(style['text-decoration']?.includes('underline'))
}
