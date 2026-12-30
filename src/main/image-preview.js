import { BrowserWindow, dialog } from 'electron'
import { randomUUID } from 'node:crypto'
import { basename, dirname, extname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { imageDraft, imageRequest, imageSnapshot } from './image-preview-source.js'
import { renderImageFiles } from './image-export.js'
import { getSaveDirFor, recordSaveDir } from './export-prefs.js'

const background = process.argv.includes('--horsemd-test-background')
const fail = (code) => ({ ok: false, code })
const live = (win) => win && !win.isDestroyed()
const describe = (request) => ({
  title: request.source.title, path: request.sourcePath, tab: request.tabNumber
})

function focus(win) {
  if (!live(win) || background) return
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}

function isolate(win, page) {
  const wc = win.webContents
  const session = wc.session
  const assets = new URL('./assets/', page).href
  session.setPermissionRequestHandler((_wc, _name, reply) => reply(false))
  session.setPermissionCheckHandler(() => false)
  const preventDownload = (event) => event.preventDefault()
  session.on('will-download', preventDownload)
  session.webRequest.onBeforeRequest(({ url, resourceType }, reply) => {
    const asset = url.startsWith(assets) && /^[\w.-]+\.(?:js|css)$/.test(url.slice(assets.length))
    const allow = (url === page && resourceType === 'mainFrame') ||
      (asset && ['script', 'stylesheet'].includes(resourceType)) ||
      (url.startsWith('data:') && ['image', 'font'].includes(resourceType))
    reply({ cancel: !allow })
  })
  wc.setWindowOpenHandler(() => ({ action: 'deny' }))
  for (const name of ['will-navigate', 'will-frame-navigate', 'will-redirect', 'will-attach-webview']) {
    wc.on(name, (event) => event.preventDefault())
  }
  win.once('closed', () => {
    session.webRequest.onBeforeRequest(null)
    session.off('will-download', preventDownload)
    session.setPermissionRequestHandler(null)
    session.setPermissionCheckHandler(null)
    session.clearStorageData().catch(() => {})
  })
}

export function registerImagePreview(ipcMain, { getMainWindow, trusted }) {
  let current = null
  const active = (event) => {
    const job = current
    if (!job || !live(job.win) || event.sender !== job.win.webContents ||
        event.senderFrame !== event.sender.mainFrame || event.senderFrame.url !== job.page) return null
    return job
  }
  const cancel = (job) => {
    if (job.committed) return
    if (job.saving) job.saving.abort()
    else if (live(job.win)) job.win.destroy()
  }

  ipcMain.handle('image-preview:open', async (event, payload) => {
    const owner = getMainWindow()
    if (!live(owner) || !trusted(event) || event.sender !== owner.webContents ||
        event.senderFrame !== event.sender.mainFrame) return fail('untrusted')
    // Preview pages are packaged assets only. Never attach the privileged
    // bridge to a dev server, or load old assets left over from a build.
    if (process.env.ELECTRON_RENDERER_URL) return fail('dev')
    let job
    try {
      const request = imageRequest(payload)
      if (current) {
        current.conflict = { ...describe(request), token: randomUUID(), same: current.request.tabId === request.tabId }
        current.win.webContents.send('image-preview:conflict', current.conflict)
        focus(current.win)
        return { ok: true, existing: true }
      }
      const page = pathToFileURL(join(__dirname, '../renderer/image-preview.html')).href
      const win = new BrowserWindow({
        parent: owner, show: false, width: 1120, height: 790, minWidth: 620, minHeight: 460,
        title: request.lang === 'zh' ? '图片导出预览' : 'Image export preview',
        autoHideMenuBar: true, skipTaskbar: background, focusable: !background,
        webPreferences: {
          preload: join(__dirname, '../preload/image-preview.cjs'),
          partition: `quill-image-preview-${randomUUID()}`,
          contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true,
          spellcheck: false, backgroundThrottling: !background
        }
      })
      job = { win, page, request, info: describe(request), revision: 0, controller: new AbortController(), draft: null, saving: null }
      current = job
      const destroy = () => { if (live(win)) win.destroy() }
      const sender = event.sender
      const ownerNavigated = (_e, _url, inPlace, main) => { if (main && !inPlace) destroy() }
      sender.once('destroyed', destroy)
      sender.once('render-process-gone', destroy)
      sender.on('did-start-navigation', ownerNavigated)
      win.webContents.once('render-process-gone', destroy)
      win.once('closed', () => {
        job.controller.abort()
        if (!job.committed) job.saving?.abort()
        job.draft = null
        job.snapshot = null
        job.request.source = null
        if (current === job) current = null
        sender.off('destroyed', destroy)
        sender.off('render-process-gone', destroy)
        sender.off('did-start-navigation', ownerNavigated)
      })
      win.removeMenu()
      isolate(win, page)
      win.webContents.on('before-input-event', (e, key) => {
        if (key.type === 'keyDown' && key.key === 'Escape') {
          e.preventDefault()
          cancel(job)
        }
      })
      job.snapshot = imageSnapshot(request, job.controller.signal)
      // A native close may cancel staging before the first renderer request.
      job.snapshot.catch(() => {})
      job.request.source = null
      await win.loadURL(page)
      if (current === job) focus(win)
      return { ok: true }
    } catch {
      if (live(job?.win)) job.win.destroy()
      return fail('invalid')
    }
  })

  ipcMain.handle('image-preview:info', (event) => {
    const job = active(event)
    return job ? { lang: job.request.lang, ...job.info, conflict: job.conflict } : null
  })
  ipcMain.handle('image-preview:keep', (event, token) => {
    const job = active(event)
    if (!job?.conflict || job.conflict.token !== token) return false
    job.conflict = null
    return true
  })
  ipcMain.handle('image-preview:render', async (event, options) => {
    const job = active(event)
    if (!job || job.saving) return fail('expired')
    const revision = ++job.revision
    job.draft = null
    try {
      const source = await job.snapshot
      if (current !== job || revision !== job.revision) return fail('expired')
      const draft = imageDraft(source, options)
      job.draft = draft
      return { ok: true, html: draft.html, token: draft.token, skipped: source.skipped }
    } catch { return fail('invalid') }
  })
  ipcMain.handle('image-preview:source', (event) => {
    const job = active(event)
    const owner = getMainWindow()
    if (!job || !live(owner)) return false
    owner.webContents.send('image-preview:focus-source', { tabId: job.request.tabId, sourcePath: job.request.sourcePath })
    focus(owner)
    return true
  })
  ipcMain.handle('image-preview:cancel', (event) => {
    const job = active(event)
    if (job) cancel(job)
    return !!job
  })
  ipcMain.handle('image-preview:save', async (event, token) => {
    const job = active(event)
    if (!job || job.conflict || job.saving || !job.draft || job.draft.token !== token) return fail('expired')
    const controller = new AbortController()
    const { signal } = controller
    job.saving = controller
    try {
      const { sourcePath } = job.request
      const dir = await getSaveDirFor(sourcePath)
      signal.throwIfAborted()
      const choice = await dialog.showSaveDialog(job.win, {
        defaultPath: join(dir || '.', job.info.title + '.png'),
        filters: [{ name: 'PNG', extensions: ['png'] }],
        properties: ['dontAddToRecent']
      })
      if (choice.canceled || !choice.filePath || signal.aborted || job.conflict) return { canceled: true }
      if (extname(choice.filePath).toLowerCase() !== '.png' || /^[/\\]{2}/.test(choice.filePath)) return fail('filename')
      const result = await renderImageFiles({
        ...job.draft, target: choice.filePath, signal,
        onCommitted: () => {
          job.committed = true
          if (live(job.win)) job.win.webContents.send('image-preview:committed')
        }
      })
      await recordSaveDir(sourcePath, dirname(choice.filePath)).catch(() => {})
      return { ok: true, count: result.files.length, file: basename(result.files[0]), width: result.width, height: result.height }
    } catch (error) {
      if (signal.aborted || error.code === 'canceled') return { canceled: true }
      return fail(error.code === 'EEXIST' ? 'exists' : error.code === 'too-large' ? 'size' : 'failed')
    } finally {
      job.saving = null
      job.committed = false
    }
  })
}
