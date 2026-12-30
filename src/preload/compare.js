import { contextBridge, ipcRenderer } from 'electron'

const on = (name) => (callback) => {
  const listener = (_event, data) => callback(data)
  ipcRenderer.on(name, listener)
  return () => { ipcRenderer.removeListener(name, listener) }
}

contextBridge.exposeInMainWorld('comparison', {
  ready: () => ipcRenderer.invoke('comparison:ready'),
  refresh: () => ipcRenderer.invoke('comparison:request', 'refresh'),
  focusSource: () => ipcRenderer.invoke('comparison:request', 'focus'),
  close: () => ipcRenderer.send('comparison:close'),
  onSnapshot: on('comparison:snapshot'),
  onFind: on('comparison:find'),
  onZoomStep: on('comparison:zoom')
})
