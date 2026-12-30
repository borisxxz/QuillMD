import { baseName, isPlainTextDoc } from '../paths.js'
import { themeById } from '../themes.js'
import { MAX_COMPARISON_BYTES } from '../../../shared/comparison.js'
import { documentDirections } from './document-directions.js'
import { isTabDirty } from './tab-state.js'

const closed = () => ({ ok: false, code: 'closed' })
const unavailable = () => ({ ok: false, code: 'unavailable' })

// A restored scratch tab can lack "kind". Opening or restoring a file always
// allocates a fresh genId(), even if another tab had the same path or title.
const isDocument = (tab) => !!tab && (tab.kind == null || tab.kind === 'doc')
const find = (state, id) => state.tabsRef.current.find((tab) => tab.id === id && isDocument(tab))

function snapshot(state, tab) {
  const { id } = tab
  const textarea = state.sourceTextareas.current[id]
  const editor = state.editorApis.current[id]
  let markdown
  if (textarea) {
    if (state.composing.has(textarea)) return unavailable()
    // The existing accessor preserves the raw BOM and mixed line endings.
    markdown = state.getMarkdownForTab(id)
  } else if (state.sourceEditedIds.current.has(id)) {
    // A tab switch unmounts the textarea, but its rich editor can still be
    // mounted underneath with older text. Never flush that editor over the
    // source draft, even after the textarea's debounce has elapsed.
    markdown = state.liveContentRef.current.get(id) ?? tab.content
  } else {
    if (state.richLoadingIds.has(id) || editor?.getView?.()?.composing) return unavailable()
    if (!editor && tab.pendingRichEdit) return unavailable()
    markdown = state.getMarkdownForTab(id)
  }
  // A null rich flush signals that source preservation failed. Reusing the
  // saved content here could silently replace a newer comparison.
  if (typeof markdown !== 'string') return unavailable()
  // Avoid copying huge text across IPC. A UTF-16 code unit needs at most
  // three UTF-8 bytes, so ordinary drafts need no additional allocation.
  if (markdown.length > MAX_COMPARISON_BYTES ||
      (markdown.length * 3 > MAX_COMPARISON_BYTES &&
       new TextEncoder().encode(markdown).byteLength > MAX_COMPARISON_BYTES)) return unavailable()
  const current = find(state, id)
  if (!current) return closed()
  if (current.reloadNonce !== tab.reloadNonce) return unavailable()
  return {
    ok: true,
    snapshot: {
      tabId: id,
      tabNumber: state.tabsRef.current.indexOf(current) + 1,
      title: baseName(current.title) || 'Untitled',
      markdown,
      dirty: isTabDirty({ ...current, content: markdown }),
      lang: state.lang === 'zh' ? 'zh' : 'en',
      dark: themeById(state.effectiveTheme).dark,
      direction: documentDirections.of(current),
      plainText: isPlainTextDoc(current)
    }
  }
}

// Only IDs live here. The main process owns child lifetimes and validates the
// requesting window. No snapshot content enters storage or the session.
export function createComparisonSource(api, getState) {
  const opened = new Set()

  function read(id, action) {
    try {
      const state = getState()
      const tab = find(state, id)
      if (!tab) return closed()
      if (action === 'refresh') return snapshot(state, tab)
      if (action !== 'focus') return unavailable()
      // A legacy Settings tab hides the entire split. In that case promote
      // the requested document to the primary pane so it is actually shown.
      const active = state.activeIdRef.current
      const right = id === state.splitId && active !== id && !!find(state, active)
      state.setHome(false)
      if (!right) state.setActiveId(id)
      state.setFocusedPane(right ? 'right' : 'left')
      state.focusedTabRef.current = id
      return { ok: true }
    } catch {
      return unavailable()
    }
  }

  return {
    async open(id) {
      const state = getState()
      if (id === undefined) {
        const focused = state.focusedTabRef.current
        id = focused != null && focused === state.splitId ? focused : state.activeIdRef.current
      }
      const result = read(id, 'refresh')
      if (!result.ok) return result
      opened.add(id)
      try {
        return await api.openComparison(result.snapshot)
      } catch {
        return unavailable()
      }
    },
    request({ requestId, tabId, action }) {
      api.replyComparison(requestId, opened.has(tabId) ? read(tabId, action) : closed())
    },
    sync() {
      if (!opened.size) return
      const ids = new Set(getState().tabsRef.current.filter(isDocument).map((tab) => tab.id))
      let changed = false
      for (const id of opened) {
        if (ids.has(id)) continue
        opened.delete(id)
        changed = true
      }
      if (changed) api.syncComparisonTabs([...ids])
    }
  }
}
