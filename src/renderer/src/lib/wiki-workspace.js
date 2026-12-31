import { isMarkdownName } from '../paths.js'
import { wikiMatches, wikiQuery, wikiRootOf } from './wiki-links.js'

// Keep even a very large pre-existing index from flooding the chooser.
const result = (paths, partial = false) => ({ paths: paths.slice(0, 128), partial: partial || paths.length > 128 })

// The workspace index can lag a folder removal or miss files beyond its
// collection limit. Keep open documents available independently of that list.
export async function lookupWiki({ target, from, roots, files, tabs, find }) {
  const query = wikiQuery(target, from, roots)
  if (!query) return result([])
  const scoped = (file) => isMarkdownName(file?.path) && wikiRootOf(file.path, roots)
  const notes = [...tabs.filter((tab) => isMarkdownName(tab.path)), ...files.filter(scoped)]
  const paths = wikiMatches(query, notes)
  const otherRoot = paths.length && query.own && !wikiRootOf(paths[0], [query.own])
  if (!find || !roots.length || (paths.length && !otherRoot) || (query.exact && !query.own)) {
    return result(paths)
  }

  // A known match elsewhere should never mask a missing local index entry.
  // Exact relative links cannot leave the source root, even on a miss.
  const search = query.exact || otherRoot ? [query.own] : roots
  try {
    const found = await find(search, query.name)
    const fresh = found.files.filter(scoped)
    return result(wikiMatches(query, [...notes, ...fresh]), !found.complete)
  } catch {
    return result(paths, true)
  }
}
