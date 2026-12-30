// The editor stays the only writer. No native windows, files or real sessions.
import assert from 'node:assert/strict'
import { createComparisonSource } from '../src/renderer/src/lib/compare-source.js'
import { documentDirections } from '../src/renderer/src/lib/document-directions.js'
import { genId } from '../src/renderer/src/paths.js'
import { getTextareaSourceValue, updateTextareaSourceFromDom } from '../src/renderer/src/source-text-fidelity.js'
import { MAX_COMPARISON_BYTES } from '../src/shared/comparison.js'

const ref = (current) => ({ current })
const draft = (content) => ({ id: genId(), title: 'Untitled', path: null, content, savedContent: '', reloadNonce: 0 })
const a = draft('restored draft')
const b = { ...draft('second draft'), kind: 'doc' }
const settings = { id: genId(), kind: 'settings', title: 'Settings' }
const saved = {
  ...draft('hello'), kind: 'doc', path: '/private/directory/sample.txt',
  title: 'sample.txt', savedContent: 'hello', metadata: 'keep private'
}
const opened = []
const notices = []
const replies = new Map()
let focus = null
let sequence = 0
const state = {
  tabsRef: ref([a, b, settings, saved]), activeIdRef: ref(a.id), focusedTabRef: ref(a.id),
  sourceTextareas: ref({}), sourceEditedIds: ref(new Set()), liveContentRef: ref(new Map()),
  editorApis: ref({}), richLoadingIds: new Set(), composing: new WeakSet(),
  splitId: null, lang: 'zh', effectiveTheme: 'obsidian',
  setHome(value) { assert.equal(value, false) },
  setActiveId(id) { this.activeIdRef.current = id },
  setFocusedPane(pane) { focus = pane },
  getMarkdownForTab(id) {
    const textarea = this.sourceTextareas.current[id]
    if (textarea) return getTextareaSourceValue(textarea)
    const api = this.editorApis.current[id]
    if (api) return api.flushMarkdown({ force: true })
    return this.tabsRef.current.find((tab) => tab.id === id)?.content
  }
}
const api = {
  openComparison(snapshot) { opened.push(snapshot); return { ok: true } },
  replyComparison(id, result) { assert.ok(!replies.has(id)); replies.set(id, result) },
  syncComparisonTabs(ids) { notices.push(ids) }
}
const source = createComparisonSource(api, () => state)
function request(tabId, action = 'refresh') {
  const requestId = String(++sequence)
  source.request({ requestId, tabId, action })
  return replies.get(requestId)
}

documentDirections.set(a, 'rtl')
assert.deepEqual(await source.open(), { ok: true })
assert.deepEqual(opened[0], {
  tabId: a.id, tabNumber: 1, title: 'Untitled', markdown: 'restored draft',
  lang: 'zh', dirty: true, direction: 'rtl', dark: true, plainText: false
})
assert.deepEqual(request(b.id), { ok: false, code: 'closed' })
await source.open(b.id)
assert.equal(opened[1].direction, 'auto')
assert.equal(opened[1].tabNumber, 2)
assert.equal(opened[1].markdown, 'second draft')
assert.equal((await source.open(settings.id)).code, 'closed')
assert.equal((await source.open('unknown')).code, 'closed')
assert.equal(opened.length, 2)
await source.open(saved.id)
assert.equal(opened[2].plainText, true)
assert.equal(opened[2].dirty, false)
assert.ok(!JSON.stringify(opened).includes('private'))
assert.equal(focus, null)
console.log('PASS same-title and restored drafts, private fields excluded, plain text and direction')

// A visible textarea owns the exact raw source. A hidden textarea can still
// have a newer draft than its mounted rich editor, even after the timer fires.
const raw = '\uFEFF# 标题\r\n\r\nfirst\nأ\r\n'
const textarea = {
  value: raw.replaceAll('\r\n', '\n').replace('first', '编辑中'),
  __horsemdSourceRawValue: raw, selectionStart: 4, selectionEnd: 8, scrollTop: 90
}
const edited = updateTextareaSourceFromDom(textarea)
assert.equal(edited, raw.replace('first', '编辑中'))
state.sourceTextareas.current[a.id] = textarea
state.sourceEditedIds.current.add(a.id)
state.liveContentRef.current.set(a.id, edited)
let staleReads = 0
state.editorApis.current[a.id] = {
  flushMarkdown() { staleReads++; return 'stale rich text' }
}
const before = { ...textarea }
assert.equal(request(a.id).snapshot.markdown, edited)
assert.deepEqual(textarea, before)
assert.equal(opened[0].markdown, 'restored draft')
state.composing.add(textarea)
assert.equal(request(a.id).code, 'unavailable')
state.composing.delete(textarea)
delete state.sourceTextareas.current[a.id]
state.activeIdRef.current = b.id
assert.equal(request(a.id).snapshot.markdown, edited)
state.liveContentRef.current.delete(a.id)
state.tabsRef.current = [{ ...a, content: edited }, b, settings, saved]
await source.open(a.id)
assert.equal(opened.at(-1).markdown, edited)
assert.equal(staleReads, 0)
assert.equal(state.activeIdRef.current, b.id)
assert.equal(focus, null)
console.log('PASS fixed snapshots, explicit refresh, BOM, mixed newlines, IME, selection and hidden source debounce')

state.tabsRef.current = [saved, { ...b, pendingRichEdit: true }, settings, a]
assert.equal(request(b.id).code, 'unavailable')
const view = { composing: false }
const rich = {
  getView: () => view,
  flushMarkdown({ force }) { assert.ok(force); return 'new rich edit' }
}
state.editorApis.current[b.id] = rich
const updated = request(b.id).snapshot
assert.equal(updated.tabNumber, 2)
assert.equal(updated.markdown, 'new rich edit')
assert.equal(updated.dirty, true)
view.composing = true
assert.equal(request(b.id).code, 'unavailable')
view.composing = false
state.richLoadingIds.add(b.id)
assert.equal(request(b.id).code, 'unavailable')
state.richLoadingIds.delete(b.id)
rich.flushMarkdown = () => null
assert.equal(request(b.id).code, 'unavailable')
rich.flushMarkdown = () => { throw new Error('cannot preserve source') }
assert.equal((await source.open(b.id)).code, 'unavailable')
rich.flushMarkdown = () => ''
assert.equal(request(b.id).snapshot.markdown, '')
source.sync()
assert.deepEqual(notices, [])
console.log('PASS pending rich edit, loading guard, failed serialization never revives stale text, empty document')

state.splitId = saved.id
state.focusedTabRef.current = saved.id
await source.open()
assert.equal(opened.at(-1).tabId, saved.id)
assert.deepEqual(request(saved.id, 'focus'), { ok: true })
assert.equal(focus, 'right')
assert.equal(state.activeIdRef.current, b.id)
assert.deepEqual(request(a.id, 'focus'), { ok: true })
assert.equal(focus, 'left')
assert.equal(state.activeIdRef.current, a.id)
assert.equal(state.focusedTabRef.current, a.id)
state.activeIdRef.current = settings.id
assert.deepEqual(request(saved.id, 'focus'), { ok: true })
assert.equal(focus, 'left')
assert.equal(state.activeIdRef.current, saved.id)
assert.equal(request(saved.id, 'unexpected').code, 'unavailable')
console.log('PASS locating a split document or leaving legacy settings targets the exact tab')

const reopened = { ...saved, id: genId(), content: 'reopened copy' }
const restored = draft('restored draft')
state.tabsRef.current = [reopened, restored, b, settings]
state.activeIdRef.current = b.id
source.sync()
source.sync()
assert.deepEqual(notices, [[reopened.id, restored.id, b.id]])
for (const id of [saved.id, a.id]) {
  assert.equal(request(id, 'focus').code, 'closed')
  assert.equal(request(id).code, 'closed')
}
assert.equal(state.activeIdRef.current, b.id)
await source.open(reopened.id)
assert.equal(opened.at(-1).markdown, 'reopened copy')
assert.equal(request(saved.id).code, 'closed')
assert.equal(request(restored.id).code, 'closed')
documentDirections.forgetDraft(a.id)
console.log('PASS closure detaches once, same-path reopen and same-name restore cannot rebind an old reader')

const count = opened.length
const large = draft('字'.repeat(Math.floor(MAX_COMPARISON_BYTES / 3) + 1))
state.tabsRef.current = [large]
assert.equal((await source.open(large.id)).code, 'unavailable')
large.content = 'a'.repeat(MAX_COMPARISON_BYTES + 1)
assert.equal((await source.open(large.id)).code, 'unavailable')
assert.equal(opened.length, count)
console.log('PASS oversized ASCII and multibyte drafts are rejected before IPC without truncation')
