// No desktop, profile, network or real timers for successful openings.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { registerSettingsWindow, preferencePreview } from '../src/main/settings-window.js'

for (const payload of [
  undefined, { key: '__proto__' }, { key: 'offlineMode', value: false },
  { key: 'fontSize', value: 15.2 }, { key: 'fontWrite', value: '\n' },
  { key: 'fontMono', value: 'x'.repeat(201) }, { key: 'pageWidth', value: 3000 },
  { key: 'fontWriteLatin', value: {} }, { key: 'lineHeight', value: NaN }
]) assert.equal(preferencePreview(payload), null)
assert.deepEqual(preferencePreview({ key: 'reset', other: 1 }), { key: 'reset' })
assert.deepEqual(preferencePreview({ key: 'fontSize', value: 18, other: 1 }), { key: 'fontSize', value: 18 })

function harness({ load, legacy, readyTimeout } = {}) {
  const handlers = new Map()
  const ipcMain = new EventEmitter()
  ipcMain.handle = (name, handler) => handlers.set(name, handler)
  const windows = []
  const owner = { webContents: { mainFrame: {} }, isDestroyed: () => false }
  const event = (target) => ({ sender: target.webContents, senderFrame: target.webContents.mainFrame })
  const actions = []
  class Window extends EventEmitter {
    constructor(options) {
      super()
      this.options = options
      this.events = []
      this.webContents = Object.assign(new EventEmitter(), {
        mainFrame: {},
        setWindowOpenHandler: (handler) => { this.popup = handler },
        send: (...args) => this.events.push(args)
      })
      windows.push(this)
    }
    isDestroyed() { return !!this.dead }
    destroy() { this.dead = true; this.emit('closed') }
    close() { this.destroy() }
    show() { assert.fail('background test must never show a window') }
    focus() { assert.fail('background test must never activate a window') }
  }
  const manager = registerSettingsWindow({
    ipcMain, BrowserWindow: Window, preload: 'settings.cjs',
    isMainSender: (e) => e.sender === owner.webContents,
    getMainWindow: () => owner,
    sendToMain: (...args) => actions.push(args),
    focusMainWindow: () => actions.push(['focus']),
    load: load || (() => Promise.resolve()), legacy, background: true, readyTimeout
  })
  const request = (command, origin, ...args) => handlers.get('settings-window:' + command)(origin, ...args)
  return { manager, windows, ipcMain, request, event, actions, main: event(owner) }
}

const { manager, request, windows, event, actions, ipcMain, main } = harness()
assert.equal(request('open', { ...main, senderFrame: {} }), false)
const opened = request('open', main, { section: 'files' })
const child = windows[0]
const sender = event(child)
assert.equal(await request('open', main, { section: 'appearance' }), true)
assert.equal(windows.length, 1)
assert.deepEqual(child.options.webPreferences, {
  preload: 'settings.cjs', contextIsolation: true, nodeIntegration: false,
  sandbox: true, backgroundThrottling: false
})
for (const name of ['will-navigate', 'will-redirect', 'will-attach-webview']) {
  let blocked = false
  child.webContents.emit(name, { preventDefault() { blocked = true } })
  assert.equal(blocked, true)
}
assert.deepEqual(child.popup(), { action: 'deny' })
assert.equal(request('ready', { ...sender, senderFrame: {} }), null)
assert.equal(request('ready', main), null)
request('ready', sender)
assert.equal(await opened, true)
assert.deepEqual(child.events, [['settings:section', 'appearance']])
assert.equal(await manager.open('javascript:invalid'), true)
assert.equal(child.events.length, 1)
assert.equal(request('main', sender, 'save'), false)
assert.equal(request('control', main, 'close'), false)
assert.equal(request('main', sender, 'files'), true)
assert.deepEqual(actions.splice(0), [['focus'], ['settings:main', 'files']])
ipcMain.emit('settings-window:preview', main, { key: 'fontSize', value: 17 })
ipcMain.emit('settings-window:preview', sender, { key: 'offlineMode', value: false })
assert.equal(actions.length, 0)
ipcMain.emit('settings-window:preview', sender, { key: 'fontSize', value: 17 })
child.emit('blur')
assert.deepEqual(actions.slice(-2), [
  ['settings:preview', { key: 'fontSize', value: 17 }], ['settings:preview', { key: 'reset' }]
])
assert.equal(request('control', sender, 'close'), true)
assert.equal(manager.current(), null)
assert.equal(request('main', sender, 'files'), false)
assert.equal(await harness({ legacy: true }).manager.open(), false)
assert.equal(await harness({ load: () => Promise.reject(new Error('synthetic load failure')) }).manager.open(), false)

let rejectOld
const stalled = harness({
  load: () => new Promise((resolve, reject) => { rejectOld ||= reject }),
  readyTimeout: 15
})
assert.equal(await stalled.manager.open(), false)
assert.equal(stalled.windows[0].isDestroyed(), true)
const replacement = stalled.manager.open()
const fresh = stalled.manager.current()
assert.equal(stalled.request('ready', stalled.event(stalled.windows[0])), null)
stalled.request('ready', stalled.event(fresh))
assert.equal(await replacement, true)
rejectOld(new Error('late load failure'))
await new Promise((resolve) => setTimeout(resolve, 30))
assert.equal(stalled.manager.current(), fresh)
fresh.webContents.emit('render-process-gone')
assert.equal(stalled.manager.current(), null)
console.log('PASS settings window: one instance, restricted bridge, section routing, preview reset, timeout fallback and stale callbacks')
