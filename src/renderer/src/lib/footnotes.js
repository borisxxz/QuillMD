// Pure Markdown footnote helpers (`[^label]` references and `[^label]: content`).

const DEF_START_RE = /^\[\^([^\]\s]+)\]:[ \t]?(.*)$/
const REF_RE = /\[\^([^\]\s]+)\](?!:)/g

/**
 * Strip fenced code blocks (replacing characters with spaces of identical length)
 * so we never treat `[^1]` inside code fences as real footnotes.
 */
function maskCodeFences(markdown) {
  const lines = String(markdown || '').split('\n')
  let fence = null
  return lines
    .map((line) => {
      const m = line.match(/^[ \t]{0,3}(`{3,}|~{3,})/)
      if (m) {
        if (!fence) fence = m[1][0]
        else if (m[1][0] === fence) fence = null
        return ' '.repeat(line.length)
      }
      return fence ? ' '.repeat(line.length) : line
    })
    .join('\n')
}

export function parseFootnotes(markdown) {
  const text = String(markdown || '')
  const masked = maskCodeFences(text)
  const lines = text.split('\n')
  const maskedLines = masked.split('\n')

  const defs = new Map()
  for (let i = 0; i < lines.length; i++) {
    const m = DEF_START_RE.exec(maskedLines[i])
    if (!m) continue
    const label = m[1]
    const bodyParts = [lines[i].replace(DEF_START_RE, '$2')]
    let endLine = i
    while (endLine + 1 < lines.length) {
      const next = lines[endLine + 1]
      if (/^(?: {2,}|\t)\S/.test(next)) {
        bodyParts.push(next.replace(/^(?: {2,4}|\t)/, ''))
        endLine++
      } else {
        break
      }
    }
    defs.set(label, {
      label,
      content: bodyParts.join('\n').trim(),
      line: i,
      endLine
    })
    i = endLine
  }

  const order = []
  const refCounts = new Map()
  for (let i = 0; i < maskedLines.length; i++) {
    if (DEF_START_RE.test(maskedLines[i])) continue
    REF_RE.lastIndex = 0
    let m
    while ((m = REF_RE.exec(maskedLines[i])) !== null) {
      const label = m[1]
      if (!refCounts.has(label)) order.push(label)
      refCounts.set(label, (refCounts.get(label) || 0) + 1)
    }
  }
  for (const label of defs.keys()) {
    if (!refCounts.has(label)) order.push(label)
  }

  return order.map((label, idx) => {
    const def = defs.get(label)
    return {
      index: idx + 1,
      label,
      content: def?.content || '',
      hasDef: Boolean(def),
      defLine: def?.line ?? -1,
      refCount: refCounts.get(label) || 0
    }
  })
}

export function nextFootnoteLabel(markdown) {
  const existing = new Set(parseFootnotes(markdown).map((f) => f.label))
  let n = 1
  while (existing.has(String(n))) n++
  return String(n)
}

export function upsertFootnoteDefinition(markdown, label, content) {
  const eol = markdown.includes('\r\n') ? '\r\n' : '\n'
  const norm = String(markdown || '').replace(/\r\n/g, '\n')
  const safeContent = String(content || '').trim()
  const lines = norm.split('\n')
  const formatted = safeContent
    .split('\n')
    .map((ln, idx) => (idx === 0 ? `[^${label}]: ${ln}` : `    ${ln}`))

  const re = new RegExp(`^\\[\\^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\]:`)
  for (let i = 0; i < lines.length; i++) {
    if (!re.test(lines[i])) continue
    let end = i
    while (end + 1 < lines.length && /^(?: {2,}|\t)\S/.test(lines[end + 1])) end++
    lines.splice(i, end - i + 1, ...formatted)
    return lines.join(eol)
  }

  const trimmed = norm.replace(/\n+$/, '')
  const sep = trimmed ? '\n\n' : ''
  return `${trimmed}${sep}${formatted.join('\n')}\n`.replace(/\n/g, eol)
}

export function removeFootnote(markdown, label) {
  const eol = markdown.includes('\r\n') ? '\r\n' : '\n'
  const norm = String(markdown || '').replace(/\r\n/g, '\n')
  const esc = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const defRe = new RegExp(`^\\[\\^${esc}\\]:`)
  const refRe = new RegExp(`\\[\\^${esc}\\](?!:)`, 'g')

  const lines = norm.split('\n')
  const out = []
  let fence = null
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const fm = line.match(/^[ \t]{0,3}(`{3,}|~{3,})/)
    if (fm) {
      if (!fence) fence = fm[1][0]
      else if (fm[1][0] === fence) fence = null
      out.push(line)
      continue
    }
    if (!fence && defRe.test(line)) {
      while (i + 1 < lines.length && /^(?: {2,}|\t)\S/.test(lines[i + 1])) i++
      continue
    }
    out.push(fence ? line : line.replace(refRe, ''))
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').replace(/\n/g, eol)
}

export function renumberFootnotes(markdown) {
  const notes = parseFootnotes(markdown)
  if (!notes.length) return markdown
  const mapping = new Map()
  let changed = false
  notes.forEach((n, idx) => {
    const next = String(idx + 1)
    mapping.set(n.label, next)
    if (n.label !== next) changed = true
  })
  if (!changed) return markdown

  // Two-phase placeholder rename so swapping `[^1]` and `[^2]` never collides.
  const eol = markdown.includes('\r\n') ? '\r\n' : '\n'
  const lines = String(markdown || '').replace(/\r\n/g, '\n').split('\n')
  let fence = null
  const phased = lines.map((line) => {
    const fm = line.match(/^[ \t]{0,3}(`{3,}|~{3,})/)
    if (fm) {
      if (!fence) fence = fm[1][0]
      else if (fm[1][0] === fence) fence = null
      return line
    }
    if (fence) return line
    return line.replace(/\[\^([^\]\s]+)\]/g, (full, label) => {
      const target = mapping.get(label)
      return target ? `[^__QM_FN_${target}__]` : full
    })
  })
  return phased
    .join('\n')
    .replace(/\[\^__QM_FN_(\d+)__\]/g, '[^$1]')
    .replace(/\n/g, eol)
}
