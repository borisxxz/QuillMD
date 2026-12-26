// Pure metadata protocol for Word-like table sizing, row heights, cell shading,
// and visual cell merges — stored as a single-line HTML comment immediately
// before a standard GFM table:
//
//   <!-- quillmd-table: {"cols":[180,240],"rows":[44,36],"width":"100%","cells":{"0,1":{"bg":"#fef3c7"}},"merges":[{"r":1,"c":0,"rs":1,"cs":2}]} -->
//
// Unmodified tables emit NO comment and stay 100% pure GFM Markdown.
// Modified tables stay valid, readable GFM in GitHub, Typora, and VS Code.

const COMMENT_RE = /^\s*<!--\s*quillmd-table:\s*(\{[\s\S]*?\})\s*-->\s*$/
const SAFE_COLOR_RE = /^(?:#[0-9a-fA-F]{3,8}|rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\))$/
const SAFE_WIDTH_RE = /^(?:[1-9]\d{1,3}px|(?:[1-9]\d?|100)%)$/

export const TABLE_BORDER_STYLES = ['default', 'all', 'three-line', 'none']

export const TABLE_CELL_COLORS = [
  { id: 'none', labelZh: '无底纹', labelEn: 'None', value: '' },
  { id: 'slate', labelZh: '浅灰', labelEn: 'Slate', value: 'rgba(148, 163, 184, 0.22)' },
  { id: 'amber', labelZh: '暖黄', labelEn: 'Amber', value: 'rgba(251, 191, 36, 0.24)' },
  { id: 'emerald', labelZh: '嫩绿', labelEn: 'Mint', value: 'rgba(52, 211, 153, 0.22)' },
  { id: 'sky', labelZh: '浅蓝', labelEn: 'Sky', value: 'rgba(56, 189, 248, 0.22)' },
  { id: 'violet', labelZh: '淡紫', labelEn: 'Lavender', value: 'rgba(192, 132, 252, 0.22)' },
  { id: 'rose', labelZh: '浅粉', labelEn: 'Rose', value: 'rgba(251, 113, 133, 0.22)' },
  { id: 'orange', labelZh: '淡橙', labelEn: 'Peach', value: 'rgba(251, 146, 60, 0.24)' }
]

export function isTableMetaComment(value) {
  return typeof value === 'string' && COMMENT_RE.test(value)
}

function clampPx(v, min, max) {
  if (v == null || v === 0) return null
  const n = Math.round(Number(v))
  if (!Number.isFinite(n) || n <= 0) return null
  return Math.max(min, Math.min(max, n))
}

export function sanitizeTableMeta(raw) {
  if (!raw || typeof raw !== 'object') return null
  const out = {}

  if (Array.isArray(raw.cols)) {
    const cols = raw.cols.slice(0, 64).map((w) => clampPx(w, 40, 1200))
    if (cols.some((w) => w != null)) out.cols = cols
  }
  if (Array.isArray(raw.rows)) {
    const rows = raw.rows.slice(0, 500).map((h) => clampPx(h, 24, 600))
    if (rows.some((h) => h != null)) out.rows = rows
  }
  if (typeof raw.width === 'string' && SAFE_WIDTH_RE.test(raw.width.trim())) {
    out.width = raw.width.trim()
  }
  if (raw.cells && typeof raw.cells === 'object' && !Array.isArray(raw.cells)) {
    const cells = {}
    for (const [key, val] of Object.entries(raw.cells)) {
      if (!/^\d+,\d+$/.test(key) || !val || typeof val !== 'object') continue
      const entry = {}
      if (typeof val.bg === 'string' && SAFE_COLOR_RE.test(val.bg.trim())) entry.bg = val.bg.trim()
      if (typeof val.color === 'string' && SAFE_COLOR_RE.test(val.color.trim())) entry.color = val.color.trim()
      if (Object.keys(entry).length) cells[key] = entry
    }
    if (Object.keys(cells).length) out.cells = cells
  }
  if (Array.isArray(raw.merges)) {
    const merges = []
    for (const m of raw.merges.slice(0, 200)) {
      const r = Number(m?.r)
      const c = Number(m?.c)
      const rs = Number(m?.rs) || 1
      const cs = Number(m?.cs) || 1
      if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || c < 0) continue
      if (!Number.isInteger(rs) || !Number.isInteger(cs) || rs < 1 || cs < 1) continue
      if (rs === 1 && cs === 1) continue
      merges.push({ r, c, rs, cs })
    }
    if (merges.length) out.merges = merges
  }
  if (raw.striped === true) {
    out.striped = true
  }
  if (typeof raw.borders === 'string') {
    const b = raw.borders.trim().toLowerCase()
    if (TABLE_BORDER_STYLES.includes(b) && b !== 'default') out.borders = b
  }

  return Object.keys(out).length ? out : null
}

export function parseTableMetaComment(value) {
  if (typeof value !== 'string') return null
  const m = COMMENT_RE.exec(value)
  if (!m) return null
  try {
    return sanitizeTableMeta(JSON.parse(m[1]))
  } catch {
    return null
  }
}

export function serializeTableMetaComment(meta) {
  const clean = sanitizeTableMeta(meta)
  if (!clean) return null
  // Never allow `-->` inside JSON payload to break the HTML comment.
  const json = JSON.stringify(clean).replace(/-->/g, '--\\u003e')
  return `<!-- quillmd-table: ${json} -->`
}

export function remapTableMetaOnRowInsert(meta, atRow) {
  const clean = sanitizeTableMeta(meta)
  if (!clean) return null
  const next = { ...clean }
  if (clean.rows) {
    const rows = [...clean.rows]
    if (atRow <= rows.length) rows.splice(atRow, 0, null)
    next.rows = rows
  }
  if (clean.cells) {
    const cells = {}
    for (const [key, val] of Object.entries(clean.cells)) {
      const [r, c] = key.split(',').map(Number)
      cells[`${r >= atRow ? r + 1 : r},${c}`] = val
    }
    next.cells = cells
  }
  if (clean.merges) {
    next.merges = clean.merges.map((m) => {
      if (atRow <= m.r) return { ...m, r: m.r + 1 }
      if (atRow > m.r && atRow < m.r + m.rs) return { ...m, rs: m.rs + 1 }
      return { ...m }
    })
  }
  return sanitizeTableMeta(next)
}

export function remapTableMetaOnRowDelete(meta, atRow) {
  const clean = sanitizeTableMeta(meta)
  if (!clean) return null
  const next = { ...clean }
  if (clean.rows) {
    const rows = [...clean.rows]
    if (atRow < rows.length) rows.splice(atRow, 1)
    next.rows = rows
  }
  if (clean.cells) {
    const cells = {}
    for (const [key, val] of Object.entries(clean.cells)) {
      const [r, c] = key.split(',').map(Number)
      if (r === atRow) continue
      cells[`${r > atRow ? r - 1 : r},${c}`] = val
    }
    next.cells = cells
  }
  if (clean.merges) {
    next.merges = clean.merges
      .map((m) => {
        if (atRow < m.r) return { ...m, r: m.r - 1 }
        if (atRow >= m.r && atRow < m.r + m.rs) return { ...m, rs: m.rs - 1 }
        return { ...m }
      })
      .filter((m) => m.rs >= 1 && (m.rs > 1 || m.cs > 1))
  }
  return sanitizeTableMeta(next)
}

export function remapTableMetaOnColInsert(meta, atCol) {
  const clean = sanitizeTableMeta(meta)
  if (!clean) return null
  const next = { ...clean }
  if (clean.cols) {
    const cols = [...clean.cols]
    if (atCol <= cols.length) cols.splice(atCol, 0, null)
    next.cols = cols
  }
  if (clean.cells) {
    const cells = {}
    for (const [key, val] of Object.entries(clean.cells)) {
      const [r, c] = key.split(',').map(Number)
      cells[`${r},${c >= atCol ? c + 1 : c}`] = val
    }
    next.cells = cells
  }
  if (clean.merges) {
    next.merges = clean.merges.map((m) => {
      if (atCol <= m.c) return { ...m, c: m.c + 1 }
      if (atCol > m.c && atCol < m.c + m.cs) return { ...m, cs: m.cs + 1 }
      return { ...m }
    })
  }
  return sanitizeTableMeta(next)
}

export function remapTableMetaOnColDelete(meta, atCol) {
  const clean = sanitizeTableMeta(meta)
  if (!clean) return null
  const next = { ...clean }
  if (clean.cols) {
    const cols = [...clean.cols]
    if (atCol < cols.length) cols.splice(atCol, 1)
    next.cols = cols
  }
  if (clean.cells) {
    const cells = {}
    for (const [key, val] of Object.entries(clean.cells)) {
      const [r, c] = key.split(',').map(Number)
      if (c === atCol) continue
      cells[`${r},${c > atCol ? c - 1 : c}`] = val
    }
    next.cells = cells
  }
  if (clean.merges) {
    next.merges = clean.merges
      .map((m) => {
        if (atCol < m.c) return { ...m, c: m.c - 1 }
        if (atCol >= m.c && atCol < m.c + m.cs) return { ...m, cs: m.cs - 1 }
        return { ...m }
      })
      .filter((m) => m.cs >= 1 && (m.rs > 1 || m.cs > 1))
  }
  return sanitizeTableMeta(next)
}

export function mergeCoversCell(merge, r, c) {
  return r >= merge.r && r < merge.r + merge.rs && c >= merge.c && c < merge.c + merge.cs
}

export function findMergeAt(merges, r, c) {
  return (merges || []).find((m) => mergeCoversCell(m, r, c)) || null
}

/**
 * Expand a cell merge rightward or downward within grid bounds [rowCount, colCount].
 */
export function expandTableMerge(meta, { r, c, direction, rowCount, colCount }) {
  const base = sanitizeTableMeta(meta) || {}
  const merges = (base.merges || []).map((m) => ({ ...m }))
  const existingIdx = merges.findIndex((m) => mergeCoversCell(m, r, c))
  const cur = existingIdx >= 0 ? merges[existingIdx] : { r, c, rs: 1, cs: 1 }

  const next = { ...cur }
  if (direction === 'right') {
    if (cur.c + cur.cs >= colCount) return sanitizeTableMeta(base)
    next.cs += 1
  } else if (direction === 'down') {
    if (cur.r + cur.rs >= rowCount) return sanitizeTableMeta(base)
    // Do not merge header row (r=0) into body rows (r>=1) to preserve valid thead/tbody
    if (cur.r === 0 && cur.rs === 1) return sanitizeTableMeta(base)
    next.rs += 1
  } else {
    return sanitizeTableMeta(base)
  }

  // Absorb a whole neighbour, but never split a merged cell outside the requested rectangle.
  const filtered = []
  for (const [idx, m] of merges.entries()) {
    if (idx === existingIdx) continue
    const overlapR = m.r < next.r + next.rs && m.r + m.rs > next.r
    const overlapC = m.c < next.c + next.cs && m.c + m.cs > next.c
    if (!overlapR || !overlapC) {
      filtered.push(m)
      continue
    }
    if (m.r < next.r || m.c < next.c ||
        m.r + m.rs > next.r + next.rs || m.c + m.cs > next.c + next.cs) {
      return sanitizeTableMeta(base)
    }
  }
  filtered.push(next)
  return sanitizeTableMeta({ ...base, merges: filtered })
}

export function splitTableMerge(meta, r, c) {
  const base = sanitizeTableMeta(meta)
  if (!base?.merges?.length) return base
  const merges = base.merges.filter((m) => !mergeCoversCell(m, r, c))
  return sanitizeTableMeta({ ...base, merges })
}
