// A sandboxed child. Never expose the editor's files, shell or IPC primitives.
import { contextBridge, ipcRenderer } from 'electron'

const listen = (channel) => (cb) => {
  const listener = (_event, info) => cb(info)
  ipcRenderer.on(channel, listener)
  return () => { ipcRenderer.removeListener(channel, listener) }
}

contextBridge.exposeInMainWorld('imagePreview', {
  info: () => ipcRenderer.invoke('image-preview:info'),
  onConflict: listen('image-preview:conflict'),
  onCommitted: listen('image-preview:committed'),
  keep: (token) => ipcRenderer.invoke('image-preview:keep', token),
  render: (options) => ipcRenderer.invoke('image-preview:render', options),
  save: (token) => ipcRenderer.invoke('image-preview:save', token),
  focusSource: () => ipcRenderer.invoke('image-preview:source'),
  cancel: () => ipcRenderer.invoke('image-preview:cancel')
})
