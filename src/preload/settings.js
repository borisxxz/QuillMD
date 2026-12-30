// Deliberately separate from the document bridge. No file operations,
// history reads, watcher/sync, shell commands, or installer access.
import { contextBridge, ipcRenderer } from 'electron'

const on = (channel) => (callback) => {
  const listener = (_event, value) => callback(value)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}
const control = (action) => ipcRenderer.invoke('settings-window:control', action)
const requestMain = (action) => ipcRenderer.invoke('settings-window:main', action)
const setUiZoom = (percent) => ipcRenderer.sendSync('window:uiZoom', percent)
let saved
try {
  saved = JSON.parse(globalThis.localStorage.getItem('horsemd.settings.v1') || '{}')?.uiZoom
} catch { /* no readable preferences */ }

contextBridge.exposeInMainWorld('api', {
  windowRole: 'settings',
  platform: process.platform,
  settingsWindowSection: new URLSearchParams(location.search).get('section'),
  settingsReady: () => ipcRenderer.invoke('settings-window:ready'),
  onSettingsSection: on('settings:section'),
  onSettingsStatus: on('settings:status'),
  previewPreference: (preview) => ipcRenderer.send('settings-window:preview', preview),
  requestMain,
  windowMinimize: () => control('minimize'),
  windowToggleMaximize: () => control('maximize'),
  windowClose: () => control('close'),
  windowIsMaximized: () => control('isMaximized'),
  windowToggleDevTools: () => requestMain('inspect'),
  onWindowMaximized: on('window:maximized'),
  uiZoomAtStart: setUiZoom(saved),
  setUiZoom,
  onUiZoomStep: on('window:uiZoomStep'),
  getOfflineMode: () => ipcRenderer.invoke('offline:get'),
  setOfflineMode: (enabled) => ipcRenderer.invoke('offline:set', enabled),
  onOfflineChanged: on('offline:changed'),
  allowLocalFonts: () => ipcRenderer.invoke('permissions:allowLocalFonts'),
  detectPandoc: () => ipcRenderer.invoke('pandoc:detect'),
  selectPandocExecutable: () => ipcRenderer.invoke('pandoc:selectExecutable'),
  historyUsage: () => ipcRenderer.invoke('history:usage'),
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
  themesList: () => ipcRenderer.invoke('themes:list'),
  themeRead: (file) => ipcRenderer.invoke('themes:read', file),
  themesReveal: () => ipcRenderer.invoke('themes:reveal'),
  themeImport: () => ipcRenderer.invoke('themes:import'),
  themeRemove: (file, lang) => ipcRenderer.invoke('themes:remove', file, lang),
  onThemesChanged: on('themes:changed'),
  capabilities: {
    windowControls: true, closeToTray: true, globalShortcuts: true, devtools: true,
    uiZoom: true, pandocExport: true, externalShell: true, customThemes: true,
    folderWorkspace: true, nativeMenus: true, splitView: true, fileAttachments: true,
    pdfExport: true, htmlExport: true
  }
})
