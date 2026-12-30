// Adapted from HorseMD 54757fc (MIT). Only editor and settings can change
// page zoom. Print, export and conversion windows must stay at their own size.
import { DEFAULT_UI_ZOOM, normalizeUiZoom } from '../shared/ui-zoom.js'

export function createUiZoom({
  ipcMain, isTrustedSender, getMainWindow, getSettingsWindow = () => null,
  getFocusedWindow = () => null, zoomReader, platform = process.platform
}) {
  // The preload calls this before first paint. With no saved preference keep
  // Chromium's old View-menu zoom, clamped to the supported range.
  ipcMain.on('window:uiZoom', (event, percent) => {
    if (!isTrustedSender(event)) {
      event.returnValue = DEFAULT_UI_ZOOM
      return
    }
    const contents = event.sender
    const current = contents.getZoomFactor()
    const next = normalizeUiZoom(percent, normalizeUiZoom(current * 100))
    if (current !== next / 100) contents.setZoomFactor(next / 100)
    if (platform === 'darwin') {
      // Native traffic lights do not follow the 40px custom title bar.
      const settings = getSettingsWindow()
      const target = settings?.webContents === contents ? settings : getMainWindow()
      target?.setWindowButtonPosition({ x: 14, y: Math.round((40 * next / 100 - 12) / 2) })
    }
    event.returnValue = next
  })

  function step(direction) {
    return (_item, focused) => {
      const main = getMainWindow()
      const win = focused || getFocusedWindow() || main
      if (win && win !== main && win !== getSettingsWindow()) return zoomReader?.(win, direction)
      if (win && !win.isDestroyed()) win.webContents.send('window:uiZoomStep', direction)
    }
  }
  const hidden = { visible: false, acceleratorWorksWhenHidden: true }
  return [
    { id: 'view.zoomReset', label: 'Actual Size', accelerator: 'CommandOrControl+0', click: step(0) },
    { id: 'view.zoomIn', label: 'Zoom In', accelerator: 'CommandOrControl+Plus', click: step(1) },
    { ...hidden, label: 'Zoom In', accelerator: 'CommandOrControl+=', click: step(1) },
    { ...hidden, label: 'Zoom In', accelerator: 'CommandOrControl+numadd', click: step(1) },
    { id: 'view.zoomOut', label: 'Zoom Out', accelerator: 'CommandOrControl+-', click: step(-1) },
    { ...hidden, label: 'Zoom Out', accelerator: 'CommandOrControl+numsub', click: step(-1) }
  ]
}
