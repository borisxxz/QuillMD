import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkGfm from 'remark-gfm'
import remarkFrontmatter from 'remark-frontmatter'
import remarkMath from 'remark-math'
import { isMarkdownName, normalizePathKey } from '../paths.js'
import { scanWikiLinks, splitWikiTarget, workspaceWikiResolver } from './wiki-links.js'

const parser = unified().use(remarkParse).use(remarkGfm).use(remarkFrontmatter).use(remarkMath)

// As in HorseMD's plainWikiLinks, inspect Markdown text nodes only. The
// source line, not an excerpt of a potentially private note, is shown.
export function referencesTo(content, from, target, resolve) {
  let count = 0
  let line = null
  if (content.includes('[[')) {
    const visit = (node) => {
      if (node.type === 'link' || node.type === 'linkReference') return
      if (node.type === 'text') {
        for (const link of scanWikiLinks(node.value)) {
          const { path } = splitWikiTarget(link.target)
          if (!path || normalizePathKey(resolve(path, from)) !== target) continue
          count += 1
          line ??= node.position.start.line + (node.value.slice(0, link.from).match(/\r\n?|\n/g)?.length || 0)
        }
      }
      node.children?.forEach(visit)
    }
    visit(parser.parse(content))
  }
  return count ? { count, line } : null
}

// One snapshot per expansion or refresh. Live tabs override disk contents,
// including a textarea value that has not yet reached React's tab state.
export async function findBacklinks({ target, tabs, files, roots, live, read, cancelled }) {
  const current = normalizePathKey(target)
  const notes = new Map()
  for (const tab of tabs) {
    if (isMarkdownName(tab.path)) notes.set(normalizePathKey(tab.path), {
      path: tab.path, content: live.get(tab.id) ?? tab.content
    })
  }
  for (const file of files) {
    const key = normalizePathKey(file.path)
    if (!isMarkdownName(key) || notes.has(key)) continue
    const root = roots.find((dir) => key.startsWith(normalizePathKey(dir) + '/'))
    if (root) notes.set(key, { path: file.path, root })
  }
  notes.delete(current)
  const resolve = workspaceWikiResolver([{ path: target }, ...notes.values()])
  const rows = []
  let skipped = 0
  let scanned = 0
  for (const note of notes.values()) {
    if (++scanned > 500) {
      skipped += notes.size - scanned + 1
      break
    }
    if (scanned % 8 === 0) await new Promise((done) => setTimeout(done, 0))
    if (cancelled()) return null
    try {
      const content = note.root ? await read(note.root, note.path) : note.content
      if (cancelled()) return null
      if (typeof content !== 'string' || content.length > 512 * 1024) {
        skipped++
        continue
      }
      const hit = referencesTo(content, note.path, current, resolve)
      if (hit) rows.push({ path: note.path, ...hit })
    } catch {
      skipped++
    }
  }
  return { rows, skipped }
}
