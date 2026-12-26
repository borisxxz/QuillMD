// The editor and DOCX exporter read the same comment. Export validates the
// original rectangles before applying any of them to a Pandoc table.
const COMMENT_RE = /^\s*<!--\s*quillmd-table:\s*(\{[\s\S]*?\})\s*-->\s*$/
export const MAX_TABLE_MERGES = 200

export function isTableMetaComment(value) {
  return typeof value === 'string' && COMMENT_RE.test(value)
}

export function readTableMetaComment(value, sanitize = meta => meta) {
  if (typeof value !== 'string') return null
  const match = COMMENT_RE.exec(value)
  if (!match) return null
  try {
    return sanitize(JSON.parse(match[1]))
  } catch {
    return null
  }
}
