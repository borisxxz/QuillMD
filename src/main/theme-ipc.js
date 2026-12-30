import { dialog, ipcMain, shell } from 'electron'
import { themeStore } from './theme-store.js'

export function registerThemeIpc({ dir, trusted, window, notify }) {
  const store = () => themeStore(dir())
  const allowed = (event) => trusted(event) && event.senderFrame === event.sender.mainFrame
  const failure = (error) => ({
    ok: false,
    reason: error?.code === 'THEME_LIMIT' ? 'size' :
      error?.code === 'THEME_INVALID' || error?.name === 'CssSyntaxError' ||
      error?.code === 'ERR_ENCODING_INVALID_ENCODED_DATA' ? 'invalid' : 'io'
  })
  ipcMain.handle('themes:list', (event) => allowed(event) ? store().list() : [])
  ipcMain.handle('themes:read', async (event, file) => {
    if (!allowed(event)) throw new Error('Untrusted renderer.')
    try { return await store().read(file) } catch { throw new Error('Cannot read theme.') }
  })
  ipcMain.handle('themes:reveal', async (event) => {
    if (!allowed(event)) return 'Untrusted renderer.'
    return shell.openPath(await store().reveal())
  })
  ipcMain.handle('themes:import', async (event) => {
    if (!allowed(event)) return failure()
    try {
      const choice = await dialog.showOpenDialog(window(event), {
        properties: ['openFile', 'dontAddToRecent', 'noResolveAliases'],
        filters: [{ name: 'CSS', extensions: ['css'] }]
      })
      if (choice.canceled || !choice.filePaths.length || !allowed(event)) return { canceled: true }
      const result = await store().add(choice.filePaths[0])
      notify('themes:changed')
      return { ok: true, ...result }
    } catch (error) {
      return failure(error)
    }
  })
  ipcMain.handle('themes:remove', async (event, file, lang) => {
    if (!allowed(event)) return failure()
    try {
      const zh = lang === 'zh'
      const removed = await store().remove(file, async (name) => {
        const answer = await dialog.showMessageBox(window(event), {
          type: 'question',
          message: zh ? `移除主题“${name}”？` : `Remove “${name}”?`,
          detail: zh ? '只移除 QuillMD 中的副本，原文件将保留。' : 'Only the QuillMD copy will be removed. The original file will be kept.',
          buttons: zh ? ['取消', '移除'] : ['Cancel', 'Remove'],
          cancelId: 0, defaultId: 0, noLink: true
        })
        return answer.response === 1 && allowed(event)
      })
      if (!removed) return { canceled: true }
      notify('themes:changed', { removed: file })
      return { ok: true }
    } catch (error) {
      return failure(error)
    }
  })
}
