// Obsidian's internal links: `[[笔记]]`, `[[文件夹/笔记#小标题|显示的字]]`
// (user request 2026-12-29). The document keeps them as the text they are, so
// a save writes them byte for byte; editor-wiki-link.js only draws them.
// Here: finding them in a text, and which file one means. Pure.

// `!` before it is an embed (`![[图.png]]`): not a link, shown as written.
const WIKI_LINK_RE = /(!?)\[\[([^[\]\n\uFFFC]+)\]\]/g

// → [{ from, to, target, textFrom, textTo }]: offsets in `text`, the shown
// part (after the first `|`, else the target) between textFrom and textTo.
// `[[ x ]]` with blanks inside is a shell test, not a link.
export function scanWikiLinks(text) {
  const found = []
  if (!text || !text.includes('[[')) return found
  WIKI_LINK_RE.lastIndex = 0
  let match
  while ((match = WIKI_LINK_RE.exec(text))) {
    const inner = match[2]
    if (match[1] || inner !== inner.trim()) continue
    const bar = inner.indexOf('|')
    const target = (bar < 0 ? inner : inner.slice(0, bar)).trim()
    if (!target || target === '#') continue
    const from = match.index
    const start = from + 2
    const shown = bar >= 0 && inner.slice(bar + 1).trim()
    found.push({
      from,
      to: from + inner.length + 4,
      target,
      textFrom: shown ? start + bar + 1 : start,
      textTo: bar >= 0 && !shown ? start + bar : start + inner.length
    })
  }
  return found
}

// A text without the brackets (a heading in the outline).
export function withoutWikiLinks(text) {
  const value = String(text || '')
  const links = scanWikiLinks(value)
  return links.reduceRight((out, link) => out.slice(0, link.from) + value.slice(link.textFrom, link.textTo) + out.slice(link.to), value)
}

// `文件夹/笔记#一#二` → { path: '文件夹/笔记', anchor: '二' }. `#^id` names a
// block, which only Obsidian knows: the file opens.
export function splitWikiTarget(target) {
  const text = String(target || '')
  const hash = text.indexOf('#')
  const path = (hash < 0 ? text : text.slice(0, hash)).trim()
  const last = hash < 0 ? '' : text.slice(text.lastIndexOf('#') + 1).trim()
  return { path, anchor: last.startsWith('^') ? '' : last }
}

const MD_EXT_RE = /\.(md|markdown|mdx)$/i
// A file that is not Markdown (`[[合同.pdf]]`), not a name with a dot in it
// (`[[v1.2]]`, `[[2026.06.04]]`).
export const isOtherFile = (path) => !MD_EXT_RE.test(path) && /\.[a-z][a-z0-9]{1,5}$/i.test(path)

// macOS lists names decomposed; Obsidian does not tell capitals apart.
const keyOf = (text) => String(text || '').normalize('NFC').toLowerCase()
const partsOf = (path) => keyOf(path).replace(/\\/g, '/').split('/').filter((part) => part && part !== '.')

const indexes = new WeakMap()
function indexOf(files) {
  let index = indexes.get(files)
  if (!index) {
    index = new Map()
    for (const file of files) {
      const parts = partsOf(file.path)
      const name = (parts.pop() || '').replace(MD_EXT_RE, '')
      if (!name) continue
      const entry = { path: file.path, folder: parts }
      if (index.has(name)) index.get(name).push(entry)
      else index.set(name, [entry])
    }
    indexes.set(files, index)
  }
  return index
}

const sharedStart = (a, b) => {
  let n = 0
  while (n < a.length && n < b.length && a[n] === b[n]) n += 1
  return n
}

// Compare actual workspace membership with exact path components. NFC and
// case folding are for matching link text only, never for granting access.
const slash = (path) => String(path || '').replace(/\\/g, '/')
export function wikiRootOf(path, roots) {
  const key = slash(path)
  if (!key || /(?:^|\/)\.{1,2}(?:\/|$)|[\0\r\n]/.test(key)) return null
  let own = null
  for (const root of roots) {
    const dir = slash(root).replace(/\/+$/, '')
    if (dir && key.startsWith(dir + '/') && (!own || dir.length > own.length)) own = root
  }
  return own
}

// A link may narrow a lookup, never specify a filesystem root or URL.
// Resolve explicit relative paths exactly and stop at the workspace edge.
export function wikiQuery(path, docPath, roots) {
  if (typeof path !== 'string' || !path || path.length > 1000 ||
    /[:\0\r\n]|^[/\\]|[/\\]$/.test(path)) return null
  const words = slash(path).split('/')
  const leaf = words.pop()
  if (!leaf || leaf === '.' || leaf === '..') return null
  const name = keyOf(leaf.replace(MD_EXT_RE, ''))
  if (!name) return null
  const extension = leaf.match(MD_EXT_RE)?.[0].toLowerCase()
  const own = wikiRootOf(docPath, roots || [])
  const docFolder = docPath ? partsOf(docPath).slice(0, -1) : null
  const exact = words[0] === '.' || words.includes('..')
  let wanted = partsOf(words.join('/'))
  if (exact) {
    if (!docFolder) return null
    const full = [...docFolder]
    const boundary = own ? partsOf(own).length : roots ? docFolder.length : 0
    for (const part of wanted) {
      if (part === '..') {
        if (full.length <= boundary) return null
        full.pop()
      }
      else full.push(part)
    }
    wanted = full
  }
  return { name, extension, docFolder, own, exact, wanted }
}

// Keep all equally near notes. The UI asks instead of silently choosing one
// and backlinks never claim an ambiguous link belongs to a particular note.
export function wikiMatches(query, files) {
  if (!query || !files?.length) return []
  const { name, extension, docFolder, own, exact, wanted } = query
  let best = Infinity
  let inWorkspace = false
  let paths = new Map()
  for (const { path, folder } of indexOf(files).get(name) || []) {
    if (extension && !path.toLowerCase().endsWith(extension)) continue
    if (exact && folder.length !== wanted.length) continue
    const offset = folder.length - wanted.length
    if (offset < 0 || !wanted.every((part, i) => folder[offset + i] === part)) continue
    const inside = own && wikiRootOf(path, [own])
    if (own && exact && !inside) continue
    if (inWorkspace && !inside) continue
    const distance = docFolder ? folder.length + docFolder.length - 2 * sharedStart(folder, docFolder) : folder.length
    // Any match within the source workspace wins over a physically closer
    // match in a separate root. A source outside all roots has no preference.
    if (inside && !inWorkspace) {
      inWorkspace = true
      best = Infinity
    }
    if (distance > best) continue
    if (distance < best) {
      paths = new Map()
      best = distance
    }
    if (!paths.has(slash(path))) paths.set(slash(path), path)
  }
  return [...paths.values()].sort()
}

// Compatibility helper for callers with a pre-scoped list and no root data.
export function resolveWikiPath(path, docPath, files) {
  return wikiMatches(wikiQuery(path, docPath), files)[0] ?? null
}

export function workspaceWikiResolver(files, roots = []) {
  const notes = files.filter((file) => MD_EXT_RE.test(file?.path || ''))
  return (path, docPath) => {
    const matches = wikiMatches(wikiQuery(path, docPath, roots), notes)
    return matches.length === 1 ? matches[0] : null
  }
}

export function workspaceWikiPath(path, docPath, files) {
  return workspaceWikiResolver(files)(path, docPath)
}
