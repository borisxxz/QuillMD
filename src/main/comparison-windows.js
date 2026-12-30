// HorseMD 24c33cc routes tabs to independent editors. Here the original
// editor stays the only writer. Each reader receives just one text snapshot.
import { randomUUID } from 'node:crypto'
import { MAX_COMPARISON_BYTES } from '../shared/comparison.js'

const fail = (code = 'unavailable') => ({ ok: false, code })
const validId = (id) => Number.isSafeInteger(id) ||
  (typeof id === 'string' && id.length > 0 && id.length <= 200 && !/[\x00-\x1f]/.test(id))

export function comparisonSnapshot(data, revision) {
  if (!validId(data?.tabId) || typeof data.markdown !== 'string' ||
      Buffer.byteLength(data.markdown) > MAX_COMPARISON_BYTES) return null
  // Never copy incidental session fields, HTML, absolute paths or the relay ID.
  const name = typeof data.title === 'string' ? data.title.split(/[\\/]/).pop() : ''
  return {
    title: name.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 200),
    markdown: data.markdown,
    tabNumber: Number.isSafeInteger(data.tabNumber) && data.tabNumber > 0 ? data.tabNumber : 1,
    lang: data.lang === 'zh' ? 'zh' : 'en',
    dark: data.dark === true,
    dirty: data.dirty === true,
    plainText: data.plainText === true,
    direction: ['ltr', 'rtl'].includes(data.direction) ? data.direction : 'auto',
    revision, detached: false
  }
}

function protectReader(contents, page) {
  const session = contents.session
  const assets = new URL('./assets/', page).href
  const deny = (event) => event.preventDefault()
  session.setPermissionRequestHandler((_wc, _permission, reply) => reply(false))
  session.setPermissionCheckHandler(() => false)
  session.on('will-download', deny)
  session.webRequest.onBeforeRequest(({ url, resourceType }, reply) => {
    const asset = url.startsWith(assets) && /^[\w.-]+\.(?:js|css)$/.test(url.slice(assets.length))
    const allow = (url === page && resourceType === 'mainFrame') ||
      (asset && ['script', 'stylesheet'].includes(resourceType))
    reply({ cancel: !allow })
  })
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  for (const name of ['will-navigate', 'will-frame-navigate', 'will-redirect', 'will-attach-webview']) {
    contents.on(name, deny)
  }
  return () => {
    session.webRequest.onBeforeRequest(null)
    session.removeListener('will-download', deny)
    session.setPermissionRequestHandler(null)
    session.setPermissionCheckHandler(null)
  }
}

export function registerComparisonWindows({
  ipcMain, BrowserWindow, getMainWindow, focusMainWindow, page, preload,
  background = false, readyTimeout = 15000, requestTimeout = 10000
}) {
  const readers = new Map()
  const sources = new Map()
  const pending = new Map()
  const ownerOf = (event) => {
    const owner = getMainWindow()
    return owner && !owner.isDestroyed() && event.sender === owner.webContents &&
      event.senderFrame === owner.webContents.mainFrame ? owner : null
  }
  const readerOf = (event) => {
    const record = readers.get(event.sender)
    return record && event.senderFrame === event.sender.mainFrame ? record : null
  }
  const show = ({ win }) => {
    if (background || win.isDestroyed()) return
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
  }
  function settle(record, result) {
    const id = record.requestId
    const task = pending.get(id)
    if (!task) return
    record.requestId = null
    pending.delete(id)
    clearTimeout(task.timer)
    task.resolve(result)
  }
  function detach(record) {
    if (sources.get(record.tabId) !== record) return
    sources.delete(record.tabId)
    settle(record, fail('closed'))
    record.snapshot = { ...record.snapshot, detached: true, revision: record.snapshot.revision + 1 }
    if (record.ready) record.contents.send('comparison:snapshot', record.snapshot)
  }
  function dispose(record) {
    if (!readers.delete(record.contents)) return
    if (sources.get(record.tabId) === record) sources.delete(record.tabId)
    settle(record, fail('closed'))
    clearTimeout(record.timer)
    record.start(false)
    record.release?.()
  }
  function destroy(record) {
    if (!record.win.isDestroyed()) record.win.destroy()
    dispose(record)
  }
  function create(owner, tabId, snapshot) {
    const win = new BrowserWindow({
      width: 820, height: 770, minWidth: 420, minHeight: 320, title: 'QuillMD',
      show: false, autoHideMenuBar: true, backgroundColor: snapshot.dark ? '#1a1b20' : '#ffffff',
      webPreferences: {
        preload, sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false,
        partition: 'comparison-' + randomUUID(), backgroundThrottling: !background
      }
    })
    const contents = win.webContents
    const record = { win, contents, owner, tabId, snapshot, ready: false }
    record.started = new Promise((resolve) => { record.start = resolve })
    readers.set(contents, record)
    sources.set(tabId, record)
    win.once('closed', () => dispose(record))
    contents.once('render-process-gone', () => destroy(record))
    // A load can finish without the renderer mounting. Bound that wait and
    // make every delayed callback specific to this exact BrowserWindow.
    record.timer = setTimeout(() => destroy(record), readyTimeout)
    try {
      record.release = protectReader(contents, page)
      win.loadURL(page).catch(() => destroy(record))
    } catch {
      destroy(record)
    }
    return record
  }
  ipcMain.handle('comparison:open', async (event, data) => {
    const owner = ownerOf(event)
    if (!owner) return fail()
    const existing = sources.get(data?.tabId)
    const snapshot = comparisonSnapshot(data, (existing?.snapshot.revision || 0) + 1)
    if (!snapshot) return fail()
    let record = existing
    if (record) {
      settle(record, fail('superseded'))
      record.snapshot = snapshot
      if (record.ready) {
        record.contents.send('comparison:snapshot', snapshot)
        show(record)
      }
    } else {
      try { record = create(owner, data.tabId, snapshot) } catch { return fail() }
    }
    return await record.started ? { ok: true, existing: !!existing } : fail()
  })
  ipcMain.handle('comparison:ready', (event) => {
    const record = readerOf(event)
    if (!record) return null
    if (!record.ready) {
      record.ready = true
      clearTimeout(record.timer)
      record.start(true)
      show(record)
    }
    return record.snapshot
  })
  ipcMain.on('comparison:tabs', (event, ids) => {
    if (!ownerOf(event) || !Array.isArray(ids) || !ids.every(validId)) return
    const current = new Set(ids)
    for (const [tabId, record] of sources) if (!current.has(tabId)) detach(record)
  })
  // The child cannot specify a source, path or document ID. A reply is valid
  // for exactly one live reader and one request in this editor generation.
  ipcMain.handle('comparison:request', (event, action) => {
    const record = readerOf(event)
    if (!record?.ready || !['focus', 'refresh'].includes(action)) return fail()
    if (record.snapshot.detached || record.owner !== getMainWindow()) return fail('closed')
    settle(record, fail('superseded'))
    const requestId = randomUUID()
    record.requestId = requestId
    return new Promise((resolve) => {
      const timer = setTimeout(() => settle(record, fail('timeout')), requestTimeout)
      pending.set(requestId, { record, resolve, timer, action })
      try {
        record.owner.webContents.send('comparison:request', { tabId: record.tabId, requestId, action })
      } catch {
        settle(record, fail())
      }
    })
  })
  ipcMain.on('comparison:reply', (event, requestId, result) => {
    const pendingRequest = pending.get(requestId)
    if (!pendingRequest || pendingRequest.record.owner !== ownerOf(event)) return
    const { action, record } = pendingRequest
    if (result?.ok !== true) {
      if (result?.code === 'closed') detach(record)
      else settle(record, fail())
      return
    }
    if (action === 'focus') focusMainWindow()
    else {
      const snapshot = comparisonSnapshot(result.snapshot, record.snapshot.revision + 1)
      if (!snapshot || result.snapshot.tabId !== record.tabId) return settle(record, fail())
      record.snapshot = snapshot
      record.contents.send('comparison:snapshot', snapshot)
    }
    settle(record, { ok: true })
  })
  ipcMain.on('comparison:close', (event) => readerOf(event)?.win.close())
  const owns = (win) => !!win && !win.isDestroyed() && readers.get(win.webContents)?.win === win
  return {
    owns,
    zoom(win, step) {
      if (owns(win)) win.webContents.send('comparison:zoom', step)
    },
    closeAll() {
      for (const record of [...readers.values()]) destroy(record)
    }
  }
}
