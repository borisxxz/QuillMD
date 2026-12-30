import { normalizePathKey } from '../paths.js'

// Like HorseMD's per-file choice, this belongs to the local view, never to
// Markdown, frontmatter or the sync payload. Draft tab IDs stay in memory.
const STORAGE_KEY = 'quillmd.documentDirections.v1'
const LIMIT = 2000
const valid = (value) => value === 'ltr' || value === 'rtl'

export function createDocumentDirections(host) {
  const listeners = new Set()
  const drafts = new Map()
  let files
  let revision = 0

  function read() {
    if (files) return files
    files = new Map()
    try {
      const data = JSON.parse(host?.localStorage.getItem(STORAGE_KEY) || '{}')
      for (const [path, dir] of Object.entries(data).slice(-LIMIT)) {
        if (path && valid(dir)) files.set(normalizePathKey(path), dir)
      }
    } catch { /* Storage unavailable or corrupt: keep working in memory. */ }
    return files
  }

  function changed(persist) {
    if (persist) {
      while (files.size > LIMIT) files.delete(files.keys().next().value)
      try {
        if (files.size) host.localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(files)))
        else host.localStorage.removeItem(STORAGE_KEY)
      } catch { /* A full or disabled store must not interrupt editing or saving. */ }
    }
    revision++
    for (const listener of listeners) listener()
  }

  host?.addEventListener?.('storage', (event) => {
    if (event.key !== STORAGE_KEY && event.key !== null) return
    files = null
    changed(false)
  })

  function of(tab) {
    return (tab?.path ? read().get(normalizePathKey(tab.path)) : drafts.get(tab?.id)) || 'auto'
  }

  function set(tab, value) {
    if (!tab || (!tab.path && !tab.id) || (!valid(value) && value !== 'auto') || of(tab) === value) return
    const map = tab.path ? read() : drafts
    const key = tab.path ? normalizePathKey(tab.path) : tab.id
    map.delete(key)
    if (valid(value)) map.set(key, value)
    changed(Boolean(tab.path))
  }

  return {
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    revision: () => revision,
    of,
    set,
    forgetDraft: (id) => drafts.delete(id),
    saved(tab, path) {
      const value = of(tab)
      drafts.delete(tab.id)
      // Save As retains both files' choices when the destination already has one.
      if (path && valid(value) && of({ path }) === 'auto') set({ path }, value)
    },
    moved(oldPath, newPath) {
      const from = normalizePathKey(oldPath)
      const to = normalizePathKey(newPath)
      if (!from || !to || from === to) return
      const entries = [...read()].filter(([path]) => path === from || path.startsWith(from + '/'))
      if (!entries.length) return
      for (const [path] of entries) files.delete(path)
      for (const [path, value] of entries) files.set(to + path.slice(from.length), value)
      changed(true)
    }
  }
}

export const documentDirections = createDocumentDirections(globalThis.window)
