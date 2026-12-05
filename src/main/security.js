const LOCAL_FONT_PERMISSION_NAMES = new Set(['local-fonts', 'unknown'])
const ALLOWED_EXTERNAL_PROTOCOLS = new Set(['https:', 'http:', 'mailto:'])
const BLOCKED_LOCAL_FILE_EXTENSIONS = new Set([
  '.exe', '.bat', '.cmd', '.com', '.msi', '.msp', '.scr', '.pif',
  '.ps1', '.psm1', '.psd1', '.vbs', '.vbe', '.js', '.jse', '.wsf', '.wsh',
  '.hta', '.reg', '.cpl', '.lnk', '.inf', '.msc', '.dll', '.sys',
  '.app', '.command', '.sh', '.bash', '.zsh', '.csh', '.ksh', '.jar'
])

export const LOCAL_FONT_GRANT_TTL_MS = 5000

export function isAllowedLocalFilePath(filePath) {
  if (typeof filePath !== 'string' || !filePath.trim()) return false
  const trimmed = filePath.trim().replace(/[\\/]+$/, '')
  const base = trimmed.split(/[\\/]/).pop() || ''
  const dot = base.lastIndexOf('.')
  if (dot <= 0) return true
  const ext = base.slice(dot).toLowerCase()
  return !BLOCKED_LOCAL_FILE_EXTENSIONS.has(ext)
}

export function sanitizeUploadFilename(name) {
  const raw = typeof name === 'string' && name.trim() ? name.trim() : 'image.png'
  // Strip path separators, Windows forbidden chars, control chars, and shell
  // metacharacters ($, `, %, ;, &, |, !, ^, ~, quotes) so the filename cannot
  // trigger shell expansion when handed to a custom uploader command.
  const base = raw.split(/[\\/]/).pop() || 'image.png'
  const cleaned = base
    .replace(/[\x00-\x1f\x7f\\/:*?"'<>|$`%;&|!^~()[\]{}]/g, '_')
    .replace(/^\.+/, '_')
    .slice(0, 120)
  return cleaned || 'image.png'
}

export function buildOfflineSubprocessEnv(env = process.env) {
  const next = { ...(env || {}) }
  const deadProxy = 'http://127.0.0.1:9'
  next.HTTP_PROXY = deadProxy
  next.HTTPS_PROXY = deadProxy
  next.ALL_PROXY = deadProxy
  next.http_proxy = deadProxy
  next.https_proxy = deadProxy
  next.all_proxy = deadProxy
  next.NO_PROXY = ''
  next.no_proxy = ''
  return next
}

export function getAllowedExternalUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return null
  try {
    const parsed = new URL(value)
    if (!ALLOWED_EXTERNAL_PROTOCOLS.has(parsed.protocol)) return null
    if ((parsed.protocol === 'https:' || parsed.protocol === 'http:') && !parsed.hostname) return null
    return parsed.href
  } catch {
    return null
  }
}

export function createLocalFontGrant(webContentsId, now = Date.now()) {
  return {
    webContentsId,
    expiresAt: now + LOCAL_FONT_GRANT_TTL_MS
  }
}

export function isTrustedRendererUrl(candidate, currentUrl, devRendererUrl = '') {
  try {
    const requested = new URL(candidate)
    const current = new URL(currentUrl)
    if (devRendererUrl) {
      const dev = new URL(devRendererUrl)
      return requested.origin === dev.origin && current.origin === dev.origin
    }
    if (requested.protocol !== 'file:' || current.protocol !== 'file:') return false
    // Permission checks may report the opaque file:// origin without a path.
    return !requested.pathname || requested.pathname === '/' || requested.pathname === current.pathname
  } catch {
    return false
  }
}

export function canGrantLocalFonts({
  permission,
  webContentsId,
  trustedWebContentsId,
  requestingUrl,
  currentUrl,
  devRendererUrl,
  isMainFrame,
  grant,
  now = Date.now()
}) {
  return LOCAL_FONT_PERMISSION_NAMES.has(permission) &&
    webContentsId === trustedWebContentsId &&
    isMainFrame === true &&
    grant?.webContentsId === trustedWebContentsId &&
    grant.expiresAt >= now &&
    isTrustedRendererUrl(requestingUrl, currentUrl, devRendererUrl)
}
