// Two same-origin renderer stand-ins. No Electron process, files or real profile.
import assert from 'node:assert/strict'
import { APPEARANCE_KEY, createSharedPreferences } from '../src/renderer/src/lib/shared-preferences.js'
import { DEFAULT_SETTINGS, SETTINGS_KEY, loadSettings, saveSettings } from '../src/renderer/src/settings.js'
import { KEYBINDINGS_KEY, createKeybindingPreferences } from '../src/renderer/src/lib/commands/keybinding-store.js'

const records = new Map()
const writes = []
const allowed = new Set([SETTINGS_KEY, APPEARANCE_KEY, KEYBINDINGS_KEY])
function renderer() {
  const host = new EventTarget()
  host.localStorage = {
    getItem(key) {
      assert.ok(allowed.has(key), 'never read session/documents from a settings window')
      return records.get(key) ?? null
    },
    setItem(key, value) {
      assert.ok(allowed.has(key))
      writes.push(key)
      records.set(key, value)
    }
  }
  host.receive = (key, newValue = records.get(key), storageArea = host.localStorage) =>
    host.dispatchEvent(Object.assign(new Event('storage'), { key, newValue, storageArea }))
  return host
}

const a = renderer()
const b = renderer()
globalThis.localStorage = a.localStorage
for (const broken of ['{', 'null', '[]', '"wrong"', '99']) {
  records.set(SETTINGS_KEY, broken)
  saveSettings({ fontSize: 21 })
  assert.equal(loadSettings().fontSize, 21)
}
console.log('PASS malformed and non-object preference records recover on the next edit')

records.set(SETTINGS_KEY, '{"fontSize":18}')
records.set(APPEARANCE_KEY, '{"lang":"en"}')
const mounting = createSharedPreferences({ host: b, secondary: true })
records.set(SETTINGS_KEY, '{"fontSize":23}')
records.set(APPEARANCE_KEY, '{"lang":"zh"}')
b.receive(SETTINGS_KEY)
b.receive(APPEARANCE_KEY)
const stopMount = mounting.subscribe(() => {})
assert.equal(mounting.getSnapshot().settings.fontSize, 23)
assert.equal(mounting.getSnapshot().lang, 'zh')
stopMount()
records.delete(APPEARANCE_KEY)
console.log('PASS changes between first render and subscription')

const initial = {
  fontWrite: 'Legacy', pageWidth: 800, uiZoom: 125, fontSize: 17,
  offlineMode: true, imageUploadCommand: 'private', syncAutoMinutes: 30,
  account: 'not shared', future: 1
}
records.set(SETTINGS_KEY, JSON.stringify(initial))
const session = { lang: 'zh', theme: 'morandi', customTheme: 'A/example.css', tabs: [{ content: 'not shared' }] }
const main = createSharedPreferences({ host: a, session })
const disconnect = main.subscribe(() => {})
const other = createSharedPreferences({ host: b, secondary: true })
let otherEvents = 0
const close = other.subscribe(() => otherEvents++)
const prefs = (store) => store.getSnapshot().settings
const stored = () => JSON.parse(records.get(SETTINGS_KEY))
assert.deepEqual(JSON.parse(records.get(APPEARANCE_KEY)), { lang: 'zh', theme: 'matcha', customTheme: 'A/example.css' })
assert.equal(other.getSnapshot().lang, 'zh')
assert.equal(prefs(other).pageWidth, DEFAULT_SETTINGS.pageWidth)
assert.equal(prefs(other).fontWriteLatin, 'Legacy')
assert.equal(prefs(other).offlineMode, false)
assert.ok(!JSON.stringify(other.getSnapshot()).includes('private'))
assert.ok(!JSON.stringify(other.getSnapshot()).includes('not shared'))
other.updateSettings({ imageUploadCommand: 'ignored', syncAutoMinutes: 5, offlineMode: false, account: 'ignored' })
assert.deepEqual(stored(), initial)
other.setSettings((prev) => ({ ...prev, offlineMode: true }))
assert.equal(prefs(other).offlineMode, true)

// Delay events until both windows have edited separate fields, then replay
// events out of order. The newer value of an unrelated field must survive.
const stale = records.get(SETTINGS_KEY)
main.updateSettings({ uiZoom: 175, fontWrite: 'Chinese' })
other.updateSettings({ fontSize: 21, pageWidth: 800, themeMode: 'system' })
main.setLang('en')
other.setTheme('azure')
other.setCustomTheme(null)
assert.equal(stored().uiZoom, 175)
assert.equal(stored().fontWriteLatin, 'Legacy')
assert.equal(stored().fontSize, 21)
assert.equal(stored().imageUploadCommand, 'private')
assert.equal(stored().future, 1)
assert.equal(stored().offlineMode, true)
const count = writes.length
for (const win of [a, b]) {
  win.receive(APPEARANCE_KEY, JSON.stringify(session))
  win.receive(SETTINGS_KEY, stale)
  win.receive(SETTINGS_KEY)
}
for (const store of [main, other]) {
  const snapshot = store.getSnapshot()
  assert.equal(snapshot.theme, 'azure')
  assert.equal(snapshot.lang, 'en')
  assert.equal(snapshot.customTheme, null)
  assert.equal(snapshot.settings.themeMode, 'system')
  assert.equal(snapshot.settings.pageWidth, 800)
  assert.equal(snapshot.settings.uiZoom, 175)
  assert.equal(snapshot.settings.fontSize, 21)
}
assert.equal(writes.length, count, 'no echo when adopting changes')
const prior = otherEvents
b.receive('minimd.session.v1', JSON.stringify(session))
b.receive(SETTINGS_KEY, stale, a.localStorage)
b.receive(SETTINGS_KEY)
assert.equal(otherEvents, prior, 'unrelated, wrong-source and duplicate events ignored')
console.log('PASS appearance migration, delayed changes in both directions, distinct fields and no feedback')

// A local shortcut or explicit restore must use the latest persisted state,
// even when this window has not received the peer's storage event yet.
main.updateSettings({ uiZoom: 140, fontSize: 18, lineHeight: 2 })
other.setSettings((prev) => ({ ...prev, uiZoom: prev.uiZoom + 10 }))
other.updateSettings({ fontSize: 21, lineHeight: DEFAULT_SETTINGS.lineHeight })
a.receive(SETTINGS_KEY)
assert.equal(stored().uiZoom, 150)
assert.equal(prefs(main).lineHeight, DEFAULT_SETTINGS.lineHeight)
assert.equal(prefs(main).fontSize, 21)
console.log('PASS delayed events, zoom steps, explicit restores and standard line height')

const snippets = [{ id: 'a', css: 'p { color: blue }', enabled: true, name: 'Demo' }]
other.updateSettings({ userCssSnippets: snippets })
a.receive(SETTINGS_KEY)
assert.deepEqual(prefs(main).userCssSnippets, snippets)
records.set(SETTINGS_KEY, JSON.stringify({ ...stored(), fontSize: 19, offlineMode: false, imageUploadCommand: 'stale' }))
a.receive(SETTINGS_KEY)
b.receive(SETTINGS_KEY)
assert.equal(prefs(main).fontSize, 19)
assert.equal(prefs(main).offlineMode, true)
assert.equal(prefs(main).imageUploadCommand, 'private')
assert.equal(prefs(other).offlineMode, true)
assert.equal(prefs(other).imageUploadCommand, '')
close()
main.updateSettings({ fontSize: 22 })
b.receive(SETTINGS_KEY)
assert.equal(prefs(other).fontSize, 19)
const reopened = createSharedPreferences({ host: b, secondary: true })
assert.equal(prefs(reopened).fontSize, 22)
assert.equal(reopened.getSnapshot().theme, 'azure')
records.delete(SETTINGS_KEY)
a.receive(SETTINGS_KEY, null)
assert.equal(prefs(main).fontSize, DEFAULT_SETTINGS.fontSize)
assert.equal(prefs(main).offlineMode, true)
assert.equal(records.has(SETTINGS_KEY), false)
disconnect()
console.log('PASS shared CSS and restart, private settings excluded, main-process offline flag preserved on reset')

const left = createKeybindingPreferences(a)
const right = createKeybindingPreferences(b)
const stopLeft = left.subscribe(() => {})
const stopRight = right.subscribe(() => {})
left.setKeybindings('file.save', ['Mod+Alt+S'])
right.setKeybindings('file.open', ['Mod+Alt+O'])
a.receive(KEYBINDINGS_KEY)
assert.deepEqual(left.getSnapshot().overrides, { 'file.save': ['Mod+Alt+S'], 'file.open': ['Mod+Alt+O'] })
right.resetCommand('file.save')
a.receive(KEYBINDINGS_KEY)
assert.deepEqual(left.getSnapshot().overrides, { 'file.open': ['Mod+Alt+O'] })
left.resetAll()
b.receive(KEYBINDINGS_KEY)
assert.deepEqual(right.getSnapshot().overrides, {})
stopLeft()
stopRight()
console.log('PASS per-command keybinding updates, reset one, reset all and listener cleanup')

// A quota failure can leave a readable but old record. Subsequent edits
// and subscription must preserve the current window's unsaved changes.
const restricted = renderer()
restricted.api = { uiZoomAtStart: 130 }
records.clear()
records.set(SETTINGS_KEY, '{"fontSize":17}')
const write = restricted.localStorage.setItem
restricted.localStorage.setItem = () => { throw new Error('quota') }
const memory = createSharedPreferences({ host: restricted, session })
memory.updateSettings({ fontSize: 20 })
memory.setTheme('azure')
const unsubscribe = memory.subscribe(() => {})
memory.updateSettings({ fontMono: 'Sample' })
memory.setLang('en')
assert.equal(memory.getSnapshot().theme, 'azure')
assert.equal(memory.getSnapshot().customTheme, 'A/example.css')
assert.equal(prefs(memory).uiZoom, 130)
assert.equal(prefs(memory).fontSize, 20)
assert.equal(prefs(memory).fontMono, 'Sample')
assert.equal(stored().fontSize, 17)
const memoryKeys = createKeybindingPreferences(restricted)
memoryKeys.setKeybindings('file.save', ['Mod+Alt+S'])
memoryKeys.setKeybindings('file.open', ['Mod+Alt+O'])
assert.deepEqual(memoryKeys.getSnapshot().overrides, { 'file.save': ['Mod+Alt+S'], 'file.open': ['Mod+Alt+O'] })
records.set(SETTINGS_KEY, '{')
restricted.receive(SETTINGS_KEY)
assert.equal(prefs(memory).fontMono, 'Sample')
unsubscribe()
console.log('PASS blocked writes keep local edits, initial native zoom and legacy appearance')

const stopMemoryKeys = memoryKeys.subscribe(() => {})
left.setKeybindings('file.new', ['Mod+Alt+N'])
restricted.receive(KEYBINDINGS_KEY)
assert.deepEqual(memoryKeys.getSnapshot().overrides, {
  'file.save': ['Mod+Alt+S'], 'file.open': ['Mod+Alt+O'], 'file.new': ['Mod+Alt+N']
})
memoryKeys.resetCommand('file.open')
restricted.localStorage.setItem = write
memoryKeys.setKeybindings('file.saveAs', ['Mod+Alt+Shift+S'])
const restored = JSON.parse(records.get(KEYBINDINGS_KEY)).overrides
assert.deepEqual(restored, {
  'file.new': ['Mod+Alt+N'], 'file.save': ['Mod+Alt+S'], 'file.saveAs': ['Mod+Alt+Shift+S']
})
left.resetAll()
restricted.receive(KEYBINDINGS_KEY)
assert.deepEqual(memoryKeys.getSnapshot().overrides, {})
stopMemoryKeys()
console.log('PASS blocked command edits merge peer changes and retry when quota recovers')
