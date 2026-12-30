// No Electron or real profile. Exercise the same menu/IPC and storage paths
// used before first paint, after a preference change and on window reopen.
import assert from 'node:assert/strict'
import { createUiZoom } from '../src/main/ui-zoom.js'
import { UI_ZOOM_STEPS, normalizeUiZoom, stepUiZoom } from '../src/shared/ui-zoom.js'
import {
  SETTINGS_KEY, applyUiZoom, loadSettings, saveSettings
} from '../src/renderer/src/settings.js'
import { createSharedPreferences } from '../src/renderer/src/lib/shared-preferences.js'

for (const value of [undefined, null, '175', false, {}, NaN, Infinity]) {
  assert.equal(normalizeUiZoom(value), 100)
}
assert.equal(normalizeUiZoom(80.7), 81)
assert.equal(normalizeUiZoom(10), 80)
assert.equal(normalizeUiZoom(300), 200)
assert.equal(stepUiZoom(127, 1), 130)
assert.equal(stepUiZoom(127, -1), 120)
for (const [index, percent] of UI_ZOOM_STEPS.entries()) {
  assert.equal(stepUiZoom(percent, 1), UI_ZOOM_STEPS[index + 1] ?? 200)
  assert.equal(stepUiZoom(percent, -1), UI_ZOOM_STEPS[index - 1] ?? 80)
  assert.equal(stepUiZoom(percent, 0), 100)
}

let receive
let factor = 1.2
let lights
let closed = false
let direction
const contents = {
  getZoomFactor: () => factor,
  setZoomFactor: (next) => { factor = next },
  send: (channel, step) => {
    assert.equal(channel, 'window:uiZoomStep')
    direction = step
  }
}
const menu = createUiZoom({
  platform: 'darwin',
  ipcMain: { on: (channel, listener) => {
    assert.equal(channel, 'window:uiZoom')
    receive = listener
  } },
  isTrustedSender: (event) => event.sender === contents,
  getMainWindow: () => ({
    webContents: contents,
    isDestroyed: () => closed,
    setWindowButtonPosition: (value) => { lights = value }
  })
})
const setUiZoom = (percent, sender = contents) => {
  const event = { sender }
  receive(event, percent)
  return event.returnValue
}
assert.equal(setUiZoom(180, {}), 100)
assert.equal(factor, 1.2)
assert.equal(setUiZoom(undefined), 120)
for (const [key, step] of [['Plus', 1], ['=', 1], ['numadd', 1], ['-', -1], ['numsub', -1], ['0', 0]]) {
  direction = null
  menu.find((item) => item.accelerator === 'CommandOrControl+' + key).click()
  assert.equal(direction, step)
}
closed = true
menu.find((item) => item.id === 'view.zoomIn').click()
assert.equal(direction, 0)
closed = false

const storage = new Map()
const css = new Map()
globalThis.window = new EventTarget()
window.api = { capabilities: { uiZoom: true }, uiZoomAtStart: setUiZoom(undefined), setUiZoom }
globalThis.localStorage = {
  getItem: (key) => storage.get(key),
  setItem: (key, value) => storage.set(key, value)
}
globalThis.document = { documentElement: { style: { setProperty: (key, value) => css.set(key, value) } } }
const start = loadSettings()
assert.equal(start.uiZoom, 120)
saveSettings({ ...start, uiZoom: 175, fontSize: 19, offlineMode: true })
const reopened = loadSettings()
assert.equal(reopened.uiZoom, 175)
assert.equal(reopened.fontSize, 19)
assert.equal(reopened.offlineMode, true)
applyUiZoom(reopened.uiZoom)
assert.equal(factor, 1.75)
assert.equal(css.get('--hm-ui-zoom'), '1.75')
assert.deepEqual(lights, { x: 14, y: 29 })
window.localStorage = localStorage
const store = createSharedPreferences({ host: window })
const observed = []
const stop = store.subscribe(() => {
  const { settings } = store.getSnapshot()
  observed.push(settings.uiZoom)
  applyUiZoom(settings.uiZoom)
})
const broadcast = (key, storageArea = localStorage, newValue = storage.get(key)) =>
  window.dispatchEvent(Object.assign(new Event('storage'), { key, storageArea, newValue }))
const stale = storage.get(SETTINGS_KEY)
const remote = { ...reopened, uiZoom: 80, offlineMode: false, fontSize: 13, closeToTray: true }
saveSettings(remote)
broadcast('unrelated')
broadcast(SETTINGS_KEY, {})
assert.equal(factor, 1.75)
// An older event must load today's values, never the snapshot on the event.
broadcast(SETTINGS_KEY, localStorage, stale)
broadcast(SETTINGS_KEY)
assert.equal(factor, 0.8)
const local = store.getSnapshot().settings
assert.deepEqual(local, { ...remote, offlineMode: true })
assert.equal(local.offlineMode, true)
assert.deepEqual(JSON.parse(storage.get(SETTINGS_KEY)), remote)
saveSettings({ ...local, uiZoom: 130 }, local)
assert.deepEqual(JSON.parse(storage.get(SETTINGS_KEY)), { ...remote, uiZoom: 130 })
stop()
saveSettings({ ...reopened, uiZoom: 100 })
broadcast(SETTINGS_KEY)
assert.deepEqual(observed, [80])
window.api.capabilities.uiZoom = false
applyUiZoom(200)
assert.equal(factor, 0.8)
assert.equal(css.get('--hm-ui-zoom'), '0.8')
console.log('UI zoom passed: steps, keys, menu, trusted window, migration, persistence, shared settings, mobile gate')
