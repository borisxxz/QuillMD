// One non-modal preferences window per app. Adapted from HorseMD 24c33cc
// (MIT), with a separate sandboxed preload and no document/session API.
const sections = new Set(['general', 'editor', 'appearance', 'files', 'sync', 'keyboard', 'about'])
const ranges = {
  fontSize: [12, 24, true], sourceFontOffset: [-4, 8, true], pageWidth: [600, 2000, true],
  lineHeight: [1.4, 2.4], paragraphSpacing: [0, 2], headingSpacing: [0.6, 2.4]
}
const fonts = new Set(['fontWrite', 'fontWriteLatin', 'fontMono'])

export function preferencePreview(payload) {
  const { key, value } = payload ?? {}
  if (key === 'reset') return { key }
  if (typeof key !== 'string') return null
  if (fonts.has(key)) {
    if (value === null || (typeof value === 'string' && value.length <= 200 && !/[\x00-\x1f\x7f]/.test(value))) {
      return { key, value }
    }
  } else if (Object.hasOwn(ranges, key)) {
    const [min, max, integer] = ranges[key]
    if (Number.isFinite(value) && value >= min && value <= max && (!integer || Number.isInteger(value))) {
      return { key, value }
    }
  }
  return null
}

export function registerSettingsWindow({
  ipcMain, BrowserWindow, preload, load, getMainWindow, isMainSender, focusMainWindow,
  sendToMain, background = false, legacy = false, platform = process.platform,
  readyTimeout = 15000
}) {
  let win = null
  let ready = false
  let startup = null
  let section = null
  let status = { syncAutoSave: false, globalShortcutStatus: {} }
  const current = () => win && !win.isDestroyed() ? win : null
  const owns = (contents) => !!contents && current()?.webContents === contents
  const trusted = (event) => owns(event.sender) && event.senderFrame === event.sender.mainFrame
  const send = (channel, value) => {
    if (ready && current()) win.webContents.send(channel, value)
  }
  const reset = () => sendToMain('settings:preview', { key: 'reset' })
  const show = () => {
    if (!current() || !ready || background) return
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
  }
  const deliver = () => {
    if (!ready || !current()) return
    if (section) send('settings:section', section)
    section = null
    show()
  }
  const close = () => current()?.destroy()
  function finishStartup(child, ok) {
    if (startup?.child !== child) return
    clearTimeout(startup.timer)
    startup.resolve(ok)
    startup = null
  }
  async function open(wanted) {
    const parent = getMainWindow()
    if (legacy || !parent || parent.isDestroyed()) return false
    if (sections.has(wanted)) section = wanted
    if (current()) {
      deliver()
      return true
    }
    if (win) finishStartup(win, false)
    const child = new BrowserWindow({
      width: 980, height: 780, minWidth: 720, minHeight: 480,
      show: false, title: 'QuillMD', autoHideMenuBar: true,
      titleBarStyle: platform === 'darwin' ? 'hiddenInset' : 'hidden',
      trafficLightPosition: platform === 'darwin' ? { x: 14, y: 14 } : undefined,
      webPreferences: {
        preload, contextIsolation: true, nodeIntegration: false, sandbox: true,
        backgroundThrottling: !background
      }
    })
    win = child
    ready = false
    const contents = child.webContents
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    for (const name of ['will-navigate', 'will-redirect', 'will-attach-webview']) {
      contents.on(name, (event) => event.preventDefault())
    }
    contents.on('render-process-gone', () => { if (current() === child) close() })
    child.on('maximize', () => send('window:maximized', true))
    child.on('unmaximize', () => send('window:maximized', false))
    child.on('blur', reset)
    child.on('closed', () => {
      finishStartup(child, false)
      if (win !== child) return
      win = null
      ready = false
      section = null
      reset()
      sendToMain('settings:closed')
    })
    // did-finish-load precedes the dynamic React import. If the preload or
    // renderer fails to mount, resolve the original request as a tab fallback.
    // A delayed load rejection or timer must never destroy a replacement.
    return new Promise((resolve) => {
      const failed = () => {
        if (startup?.child !== child) return
        finishStartup(child, false)
        if (current() === child) close()
      }
      startup = { child, resolve, timer: setTimeout(failed, readyTimeout) }
      Promise.resolve().then(() => load(child, {
        hmWindow: 'settings', ...(section ? { section } : {})
      })).catch(failed)
    })
  }
  ipcMain.handle('settings-window:open', (event, options) =>
    isMainSender(event) && event.senderFrame === event.sender.mainFrame ? open(options?.section) : false)
  ipcMain.handle('settings-window:ready', (event) => {
    if (!trusted(event)) return null
    ready = true
    finishStartup(win, true)
    deliver()
    return status
  })
  ipcMain.on('settings-window:status', (event, value) => {
    if (!isMainSender(event) || event.senderFrame !== event.sender.mainFrame) return
    status = {
      syncAutoSave: value?.syncAutoSave === true,
      globalShortcutStatus: {
        unregistered: value?.globalShortcutStatus?.unregistered?.includes?.('window.toggleVisibility')
          ? ['window.toggleVisibility'] : []
      }
    }
    send('settings:status', status)
  })
  ipcMain.on('settings-window:preview', (event, payload) => {
    if (!trusted(event)) return
    const preview = preferencePreview(payload)
    if (preview) sendToMain('settings:preview', preview)
  })
  ipcMain.handle('settings-window:control', (event, command) => {
    if (!trusted(event)) return false
    switch (command) {
      case 'close': win.close(); break
      case 'minimize': win.minimize(); break
      case 'maximize':
        win.isMaximized() ? win.unmaximize() : win.maximize()
        return win.isMaximized()
      case 'isMaximized': return win.isMaximized()
      default: return false
    }
    return true
  })
  // Only the main renderer can operate on a workspace, upload commands,
  // deleted documents or installers. Never take a path, URL or command here.
  ipcMain.handle('settings-window:main', (event, action) => {
    if (!trusted(event) || !['sync', 'files', 'deleted', 'inspect', 'about', 'general'].includes(action)) return false
    focusMainWindow()
    sendToMain('settings:main', action)
    return true
  })
  return { open, owns, trusted, current, send, close }
}
