// The document and workspace both search the lowercased string, but all DOM,
// textarea and file offsets refer to the original UTF-16 text. For example,
// lowercasing İ produces two code units (i and a combining dot).
export function scanLiteralMatches(source, searchable, needle, visit) {
  if (!needle) return
  const expanded = searchable.length !== source.length
  let original = 0
  let folded = 0
  // Hits are ordered and disjoint, so a single cursor suffices even for
  // large documents. Ordinary text takes the direct indexOf path.
  const advance = offset => {
    while (folded < offset) folded += source[original++].toLowerCase().length
    return original
  }
  let index = searchable.indexOf(needle)
  while (index !== -1) {
    const start = expanded ? advance(index) : index
    // Never start a replacement inside a generated combining sequence.
    if (folded > index) {
      index = searchable.indexOf(needle, folded)
      continue
    }
    const next = index + needle.length
    const end = expanded ? advance(next) : next
    if (visit(start, end) === false) break
    index = searchable.indexOf(needle, next)
  }
}
