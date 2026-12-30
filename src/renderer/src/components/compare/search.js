import { scanLiteralMatches } from '../../../../shared/literal-search.js'

// Keep offsets, not thousands of live DOM Ranges. All matches refer to a
// single immutable snapshot and only the selected hit needs a highlight.
const limit = 10000

export function searchSnapshot({ text, spans }, query) {
  const hits = []
  scanLiteralMatches(text, text.toLowerCase(), query.toLowerCase(), (start, end) => {
    hits.push({ start, end })
    return hits.length <= limit
  })
  return {
    length: Math.min(hits.length, limit),
    more: hits.length > limit,
    at(index) {
      const hit = hits[index]
      if (!hit || index >= limit) return null
      const first = spans.find((span) => span.end > hit.start)
      const last = spans.find((span) => span.end >= hit.end)
      if (!first || !last) return null
      const range = first.node.ownerDocument.createRange()
      range.setStart(first.node, first.from + hit.start - first.start)
      range.setEnd(last.node, last.from + hit.end - last.start)
      return range
    }
  }
}
