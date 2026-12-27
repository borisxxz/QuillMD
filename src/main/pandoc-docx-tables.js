import { MAX_TABLE_MERGES, readTableMetaComment } from '../shared/table-meta.js'
import { applyWordLayout, hasWordLayout } from './pandoc-docx-layout.js'

// JSON is substantially larger than the Markdown. Keep this optional step
// bounded; documents can still go through the ordinary streaming export.
const MAX_AST_BYTES = 8 * 1024 * 1024
const hasMergeMarker = (text) => typeof text === 'string' &&
  text.includes('quillmd-table:') && text.includes('"merges"')

function supportsWordSpans(version) {
  // Pandoc 2.14 introduced DOCX rowspans/colspans. Earlier writers can
  // accept the same Table AST yet silently ignore the spans.
  const match = /^(\d+)\.(\d+)\b/.exec(version)
  return !!match && (+match[1] > 2 || (+match[1] === 2 && +match[2] >= 14))
}

function mergeTable(table, merges) {
  // Only the GFM grid is covered by QuillMD's row/column coordinates.
  // Reject unfamiliar layouts, section headers and already spanned cells.
  if (table?.t !== 'Table' || !Array.isArray(table.c) || table.c.length !== 6 ||
      !Array.isArray(merges) || merges.length > MAX_TABLE_MERGES) return false
  const [, , cols, head, bodies, foot] = table.c
  if (!Array.isArray(cols) || !cols.length || head?.[1]?.length !== 1 ||
      bodies?.length !== 1 || bodies[0]?.[1] !== 0 || bodies[0]?.[2]?.length !== 0 ||
      !Array.isArray(bodies[0]?.[3]) || foot?.[1]?.length !== 0) return false
  const rows = [head[1][0], ...bodies[0][3]]
  const grid = []
  for (const row of rows) {
    const cells = row?.[1]
    if (!Array.isArray(cells) || cells.length !== cols.length ||
        cells.some(cell => !Array.isArray(cell) || cell.length !== 5 ||
          cell[2] !== 1 || cell[3] !== 1 || !Array.isArray(cell[4]))) return false
    grid.push(cells.slice())
  }

  // Plan on a copy: null marks every claimed position, including the anchor.
  // One invalid rectangle leaves the whole table untouched.
  const anchors = []
  for (const rect of merges) {
    const { r, c, rs, cs } = rect || {}
    if (![r, c, rs, cs].every(Number.isSafeInteger) || r < 0 || c < 0 ||
        rs < 1 || cs < 1 || (rs === 1 && cs === 1) || (r === 0 && rs !== 1) ||
        r + rs > rows.length || c + cs > cols.length) return false
    const blocks = []
    for (let y = r; y < r + rs; y++) {
      for (let x = c; x < c + cs; x++) {
        const cell = grid[y][x]
        if (!cell) return false
        // Pandoc drops empty paragraphs. A zero-length Str preserves a blank
        // cell's place without adding a space or other visible character.
        if (!cell[4].length) blocks.push({ t: 'Plain', c: [{ t: 'Str', c: '' }] })
        // Retain the original inline nodes for links, images and equations.
        for (const block of cell[4]) blocks.push(block)
        grid[y][x] = null
      }
    }
    const [attrs, alignment] = rows[r][1][c]
    anchors.push({ r, c, cell: [attrs, alignment, rs, cs, blocks] })
  }
  for (const { r, c, cell } of anchors) grid[r][c] = cell
  rows.forEach((row, i) => { row[1] = grid[i].filter(Boolean) })
  return true
}

function mergeTables(doc) {
  const pending = [doc.blocks]
  let changed = false
  let fallback = false
  while (pending.length) {
    const blocks = pending.pop()
    for (const [i, block] of blocks.entries()) {
      // An annotation belongs only to the immediately following table in the
      // same block list. Code examples and intervening prose are never parsed.
      if (block.t === 'BlockQuote') pending.push(block.c)
      if (block.t === 'Div') pending.push(block.c[1])
      if (block.t === 'BulletList') for (const list of block.c) pending.push(list)
      if (block.t === 'OrderedList') for (const list of block.c[1]) pending.push(list)
      if (block.t !== 'RawBlock' || block.c[0] !== 'html' || !hasMergeMarker(block.c[1])) continue
      const merges = readTableMetaComment(block.c[1])?.merges
      if (Array.isArray(merges) && !merges.length) continue
      if (mergeTable(blocks[i + 1], merges)) changed = true
      else fallback = true
    }
  }
  return { changed, fallback }
}

async function prepareWordDocument(markdown, version, read, images) {
  const merges = hasMergeMarker(markdown)
  const layout = hasWordLayout(markdown)
  if (!merges && !layout) return { json: null, fallback: false }
  const plain = { json: null, fallback: merges, warning: layout ? 'fallback' : null }
  const spans = supportsWordSpans(version)
  if ((!layout && !spans) || Buffer.byteLength(markdown) > MAX_AST_BYTES) return plain
  try {
    const result = await read(MAX_AST_BYTES + 1)
    if (result.timedOut || result.code !== 0 || Buffer.byteLength(result.stdout) > MAX_AST_BYTES) return plain
    const doc = JSON.parse(result.stdout)
    const tables = merges && spans ? mergeTables(doc) : { changed: false, fallback: merges }
    const content = layout ? applyWordLayout(doc.blocks, images) : { changed: false, warning: null }
    const json = tables.changed || content.changed ? JSON.stringify(doc) : null
    return {
      json, stderr: json ? result.stderr : '',
      fallback: tables.fallback, warning: content.warning,
      merged: tables.changed, formatted: content.changed
    }
  } catch {
    // The untouched GFM is the safe fallback for incompatible readers.
    return plain
  }
}

export async function writeWordDocument(markdown, version, { read, write, images }) {
  const doc = await prepareWordDocument(markdown, version, read, images)
  let result = await write(doc.json)
  if (doc.json && !result.timedOut && result.code !== 0) {
    // Each writer attempt owns a new staging directory. A failed JSON write
    // cannot leave a partial file for the ordinary GFM conversion to install.
    result = await write(null)
    return { ...result, tableMergeFallback: doc.merged || doc.fallback,
      wordLayoutWarning: doc.formatted ? 'fallback' : doc.warning }
  }
  return {
    ...result,
    tableMergeFallback: doc.fallback,
    wordLayoutWarning: doc.warning,
    stderr: [doc.stderr, result.stderr].filter(Boolean).join('\n')
  }
}
