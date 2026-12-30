import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import { comparisonSnapshot, registerComparisonWindows } from '../src/main/comparison-windows.js'
import { createUiZoom } from '../src/main/ui-zoom.js'
import { MAX_COMPARISON_BYTES } from '../src/shared/comparison.js'

const ipcMain = new EventEmitter()
const handlers = new Map()
ipcMain.handle = (key, callback) => handlers.set(key, callback)
const opened = []
const page = 'file:///test/renderer/compare.html'
const main = {
  isDestroyed: () => false,
  webContents: { mainFrame: {}, send: (name, value) => requests.push({ name, ...value }) }
}
const requests = []
const sender = (win) => ({ sender: win.webContents, senderFrame: win.webContents.mainFrame })
const frame = (win) => ({ sender: win.webContents, senderFrame: {} })
const invoke = (kind, event, ...args) => handlers.get('comparison:' + kind)(event, ...args)
const reply = (request, result) => ipcMain.emit('comparison:reply', sender(main), request.requestId, result)
let launch = () => Promise.resolve()
let focused = 0

class Reader extends EventEmitter {
  constructor(options) {
    super()
    this.options = options
    this.events = []
    const session = Object.assign(new EventEmitter(), {
      webRequest: { onBeforeRequest: (fn) => { this.guard = fn } },
      setPermissionRequestHandler: (fn) => { this.request = fn },
      setPermissionCheckHandler: (fn) => { this.permission = fn }
    })
    this.webContents = Object.assign(new EventEmitter(), {
      session, mainFrame: {}, setWindowOpenHandler: (fn) => { this.open = fn },
      send: (name, value) => this.events.push({ name, value })
    })
    opened.push(this)
  }
  isDestroyed() { return !!this.dead }
  loadURL(url) { assert.equal(url, page); return launch() }
  show() { assert.fail('reader must remain hidden during background tests') }
  focus() { assert.fail('reader must not steal focus during background tests') }
  destroy() { this.dead = true; this.emit('closed') }
  close() { this.destroy() }
}

const windows = registerComparisonWindows({
  ipcMain, BrowserWindow: Reader, preload: 'compare.cjs', page, background: true,
  getMainWindow: () => main, focusMainWindow: () => { focused++ }, readyTimeout: 40, requestTimeout: 20
})
const a = { tabId: 'a', title: 'scratch', markdown: 'draft A\r\n', lang: 'zh', tabNumber: 1, dirty: true }
const b = { ...a, tabId: 'b', tabNumber: 2, markdown: 'draft B', direction: 'rtl', dark: true }
const owner = sender(main)
assert.equal(comparisonSnapshot({ ...a, markdown: null }, 1), null)
assert.equal(comparisonSnapshot({ ...a, markdown: 'x'.repeat(MAX_COMPARISON_BYTES + 1) }, 1), null)
assert.equal(comparisonSnapshot({ ...a, markdown: '' }, 1).markdown, '')
assert.equal((await invoke('open', frame(main), a)).ok, false)
assert.equal((await invoke('open', owner, { ...a, tabId: {} })).ok, false)
const cold = invoke('open', owner, { ...a, title: 'private/scratch', session: 'other docs', html: '<hr>' })
const left = opened[0]
assert.equal(invoke('ready', frame(left)), null)
const initial = invoke('ready', sender(left))
assert.deepEqual(initial, {
  title: 'scratch', markdown: 'draft A\r\n', lang: 'zh', tabNumber: 1, dirty: true, dark: false,
  plainText: false, direction: 'auto', revision: 1, detached: false
})
assert.deepEqual(await cold, { ok: true, existing: false })
assert.equal((await invoke('open', sender(left), b)).ok, false)
const second = invoke('open', owner, b)
const right = opened[1]
assert.equal(invoke('ready', sender(right)).direction, 'rtl')
assert.equal((await second).existing, false)
const prefs = left.options.webPreferences
assert(prefs.sandbox && prefs.contextIsolation && !prefs.nodeIntegration)
assert(!prefs.partition.startsWith('persist:'))
assert.notEqual(prefs.partition, right.options.webPreferences.partition)
assert.equal(left.permission(), false)
left.request(null, 'clipboard-read', (granted) => assert.equal(granted, false))
assert.equal(left.open().action, 'deny')
for (const [url, resourceType, allowed] of [
  [page, 'mainFrame', true],
  ['file:///test/renderer/assets/compare-A1.js', 'script', true],
  ['file:///test/renderer/assets/compare-B2.css', 'stylesheet', true],
  [page + '?window=other', 'mainFrame', false],
  ['file:///test/renderer/assets/other.md', 'script', false],
  ['file:///test/renderer/assets/compare-A1.js', 'image', false],
  ['file:///test/renderer/assets/%2e%2e/other.js', 'script', false],
  ['https://example.invalid/track', 'image', false],
  ['data:image/svg+xml,unknown', 'image', false],
  ['file:///outside/private.png', 'image', false]
]) {
  let decision
  left.guard({ url, resourceType }, (result) => { decision = result.cancel })
  assert.equal(decision, !allowed, url)
}
for (const event of ['will-navigate', 'will-frame-navigate', 'will-redirect', 'will-attach-webview']) {
  let denied = false
  left.webContents.emit(event, { preventDefault: () => { denied = true } })
  assert.ok(denied)
}
console.log('PASS independent scratch readers, scoped source fields, sandbox and offline request filter')

const ask = (reader, action) => invoke('request', sender(reader), action)
assert.equal((await ask(left, 'save')).ok, false)
assert.equal((await invoke('request', frame(right), 'focus')).ok, false)
const old = ask(left, 'refresh')
const stale = requests.at(-1)
assert.equal(stale.tabId, a.tabId)
assert.equal((await invoke('open', owner, { ...a, markdown: 'new' })).existing, true)
assert.equal((await old).code, 'superseded')
reply(stale, { ok: true, snapshot: a })
assert.equal(left.events.length, 1)
assert.equal(left.events.at(-1).value.markdown, 'new')
assert.equal(left.events.at(-1).value.revision, 2)
assert.equal(right.events.length, 0)
const invalid = ask(left, 'refresh')
reply(requests.at(-1), { ok: true, snapshot: b })
assert.equal((await invalid).ok, false)
const update = ask(left, 'refresh')
const request = requests.at(-1)
ipcMain.emit('comparison:reply', sender(right), request.requestId, { ok: true, snapshot: a })
ipcMain.emit('comparison:reply', frame(main), request.requestId, { ok: true, snapshot: a })
assert.equal(left.events.length, 1)
reply(request, { ok: true, snapshot: { ...a, markdown: 'final' } })
assert.equal((await update).ok, true)
assert.equal(left.events.at(-1).value.markdown, 'final')
assert.equal((await ask(right, 'refresh')).code, 'timeout')
const focus = ask(right, 'focus')
assert.equal(requests.at(-1).tabId, b.tabId)
reply(requests.at(-1), { ok: true })
assert.equal((await focus).ok, true)
assert.equal(focused, 1)
ipcMain.emit('comparison:tabs', sender(left), [])
assert.equal(left.events.at(-1).value.detached, false)
const refresh = ask(left, 'refresh')
ipcMain.emit('comparison:tabs', owner, [b.tabId])
assert.equal((await refresh).code, 'closed')
assert.equal(left.events.at(-1).value.markdown, 'final')
assert.equal(left.events.at(-1).value.detached, true)
assert.equal((await ask(left, 'focus')).code, 'closed')
assert.equal(focused, 1)
assert.equal(opened.length, 2)
const menu = createUiZoom({
  ipcMain, getMainWindow: () => main, isTrustedSender: () => false,
  getFocusedWindow: () => left, zoomReader: windows.zoom
})
menu.find((item) => item.id === 'view.zoomIn').click()
assert.deepEqual(left.events.at(-1), { name: 'comparison:zoom', value: 1 })
assert.equal(right.events.length, 0)
ipcMain.emit('comparison:close', frame(left))
assert(windows.owns(left))
ipcMain.emit('comparison:close', sender(left))
assert(!windows.owns(left) && windows.owns(right))
assert.equal(left.guard, null)
const closing = ask(right, 'focus')
windows.closeAll()
assert.equal((await closing).code, 'closed')
reply(requests.at(-1), { ok: true })
assert.equal(focused, 1)
assert(right.isDestroyed())
console.log('PASS re-open, stale refresh, source mismatch, detached snapshot, targeted zoom and owner shutdown')

let rejectStale
launch = () => new Promise((_, reject) => { rejectStale = reject })
assert.equal((await invoke('open', owner, a)).ok, false)
assert(opened.at(-1).isDestroyed())
launch = () => Promise.resolve()
const first = invoke('open', owner, a)
const again = invoke('open', owner, { ...a, markdown: 'latest' })
const recovered = opened.at(-1)
assert.equal(invoke('ready', sender(recovered)).markdown, 'latest')
assert.equal((await first).ok, true)
assert.equal((await again).existing, true)
rejectStale(new Error('late renderer failure'))
await new Promise((resolve) => setImmediate(resolve))
assert(windows.owns(recovered))
recovered.webContents.emit('render-process-gone')
assert(!windows.owns(recovered))

const script = await readFile(new URL('../src/preload/compare.js', import.meta.url), 'utf8')
let bridge
const ipcRenderer = new EventEmitter()
vm.runInNewContext(script.replace(/^import .* from 'electron'/, ''), {
  ipcRenderer, contextBridge: { exposeInMainWorld(key, api) { assert.equal(key, 'comparison'); bridge = api } }
})
assert.deepEqual(Object.keys(bridge).sort(), ['close', 'focusSource', 'onFind', 'onSnapshot', 'onZoomStep', 'ready', 'refresh'])
const values = []
const unsubscribe = bridge.onSnapshot((...args) => values.push(args))
ipcRenderer.emit('comparison:snapshot', { private: true }, initial)
assert.equal(unsubscribe(), undefined)
ipcRenderer.emit('comparison:snapshot', {}, a)
assert.deepEqual(values, [[initial]])
console.log('PASS bounded startup, crash recovery, narrow preload and listener cleanup')
