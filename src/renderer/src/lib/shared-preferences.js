import { DEFAULT_SETTINGS, SETTINGS_KEY, saveSettings, settingsFromRecord } from '../settings.js'
import { DEFAULT_THEME, resolveThemeId } from '../themes.js'

// Only the main window owns the session (including unsaved documents).
// A settings window needs just these three appearance values from it.
export const APPEARANCE_KEY = 'quillmd.appearance.v1'
const shared = new Set([
  'themeMode', 'systemLightTheme', 'systemDarkTheme', 'uiZoom',
  'fontSize', 'sourceFontOffset', 'fontWrite', 'fontWriteLatin', 'fontMono',
  'lineHeight', 'headingSpacing', 'paragraphSpacing', 'pageWidth',
  'spellcheck', 'markdownSubscript', 'markdownSuperscript', 'inlineMathDeleteMode',
  'preserveSoftBreaks', 'selectionToolbar', 'tableAutoWrap', 'codeBlockWrap',
  'restoreSession', 'autoSaveDelay', 'historyRetentionDays', 'outlineDefaultLevel',
  'showHiddenFiles', 'closeToTray', 'userCssSnippets', 'readingMode', 'showFormatToolbar',
  'pageView', 'pageSize', 'pageMarginLeftMm', 'pageMarginRightMm', 'firstLineIndentEm',
  'showRuler', 'pageHeaderText', 'pageFooterText', 'watermarkText'
])

function read(storage, key) {
  try {
    const value = storage?.getItem(key)
    if (value == null) return null
    const raw = JSON.parse(value)
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : undefined
  } catch {
    // Only an actual deletion resets preferences. A blocked read or broken
    // record must not discard an in-memory edit.
    return undefined
  }
}

function appearance(raw, defaultLang) {
  const file = raw?.customTheme
  return {
    theme: resolveThemeId(raw?.theme, DEFAULT_THEME),
    customTheme: typeof file === 'string' && /\.css$/i.test(file) &&
      !/[:\\\0-\x1f]/.test(file) && file.split('/').every((part) => part && part !== '.' && part !== '..')
      ? file : null,
    lang: ['en', 'zh'].includes(raw?.lang) ? raw.lang : defaultLang
  }
}

function equal(key, a, b) {
  return a === b || (key === 'userCssSnippets' && JSON.stringify(a) === JSON.stringify(b))
}

// Read current storage on notification, not the potentially stale event payload.
// Publish local edits immediately (even just before closing), never from a React
// effect: adopting a remote change cannot echo it or commit unrelated fields.
export function createSharedPreferences({ host, session, secondary = false, defaultLang = 'en' }) {
  secondary ||= host?.api?.windowRole === 'settings'
  let storage
  try { storage = host.localStorage } catch { /* private mode */ }
  let startupZoom = host?.api?.uiZoomAtStart
  const initial = settingsFromRecord(read(storage, SETTINGS_KEY) || {}, startupZoom)
  const settings = secondary ? { ...DEFAULT_SETTINGS } : initial
  if (secondary) for (const key of shared) settings[key] = initial[key]
  const legacy = secondary ? null : session
  let state = { settings, ...appearance(read(storage, APPEARANCE_KEY) || legacy, defaultLang) }
  const listeners = new Set()
  let unsaved = {}
  let unsavedAppearance = {}

  function publish(patch) {
    if (Object.keys(patch).every((key) => state[key] === patch[key])) return
    state = { ...state, ...patch }
    for (const listener of listeners) listener()
  }

  function latestSettings(reset = false) {
    const raw = read(storage, SETTINGS_KEY)
    if (raw === undefined || (!raw && !reset)) return state.settings
    if (!raw) startupZoom = DEFAULT_SETTINGS.uiZoom
    const next = raw ? settingsFromRecord(raw, startupZoom) : DEFAULT_SETTINGS
    let merged
    for (const field of shared) {
      if (Object.hasOwn(unsaved, field) || equal(field, next[field], state.settings[field])) continue
      merged ||= { ...state.settings }
      merged[field] = next[field]
    }
    return merged || state.settings
  }

  function refresh(key, reset = true) {
    const patch = {}
    if (!key || key === SETTINGS_KEY) patch.settings = latestSettings(reset)
    if (!key || key === APPEARANCE_KEY) {
      const raw = read(storage, APPEARANCE_KEY)
      if (raw || (reset && raw === null)) Object.assign(patch, appearance(raw, defaultLang), unsavedAppearance)
    }
    publish(patch)
  }

  function onStorage(event) {
    if (!storage || event.storageArea !== storage) return
    if (event.key === null || event.key === SETTINGS_KEY || event.key === APPEARANCE_KEY) refresh(event.key)
  }

  function setAppearance(key, update) {
    const current = { ...appearance(read(storage, APPEARANCE_KEY) || state, defaultLang), ...unsavedAppearance }
    const value = typeof update === 'function' ? update(current[key]) : update
    const next = appearance({ ...current, [key]: value }, defaultLang)
    if (next[key] !== current[key]) {
      try {
        storage?.setItem(APPEARANCE_KEY, JSON.stringify(next))
        unsavedAppearance = {}
      } catch {
        unsavedAppearance[key] = next[key]
      }
    }
    publish(next)
  }

  function setSettings(update) {
    // A zoom step can arrive before the storage event from its previous step.
    const current = latestSettings()
    const next = typeof update === 'function' ? update(current) : update
    if (!next || next === current) return publish({ settings: current })
    const patch = {}
    for (const key of Object.keys(next)) {
      if (!Object.hasOwn(DEFAULT_SETTINGS, key) || equal(key, next[key], current[key])) continue
      // Only host notifications may set the secondary window's in-memory flag.
      if (secondary && !shared.has(key) && key !== 'offlineMode') continue
      patch[key] = next[key]
    }
    if (!Object.keys(patch).length) return publish({ settings: current })
    const persisted = { ...unsaved, ...patch }
    if (secondary) delete persisted.offlineMode
    if (storage) unsaved = saveSettings(persisted, null, storage) ? {} : persisted
    publish({ settings: { ...current, ...patch } })
  }

  return {
    getSnapshot: () => state,
    subscribe(listener) {
      listeners.add(listener)
      if (listeners.size === 1) {
        host.addEventListener('storage', onStorage)
        // Cover changes between the initial render and subscription. An absent
        // key at startup must preserve the session theme and native zoom.
        if (storage) refresh(null, false)
        // Seed once, excluding the rest of the main window's session.
        if (!secondary && storage && read(storage, APPEARANCE_KEY) === null) {
          try { storage.setItem(APPEARANCE_KEY, JSON.stringify(appearance(state, defaultLang))) } catch { /* memory only */ }
        }
      }
      return () => {
        listeners.delete(listener)
        if (!listeners.size) host.removeEventListener('storage', onStorage)
      }
    },
    setSettings,
    updateSettings: (patch) => {
      if (!secondary || !Object.hasOwn(patch, 'offlineMode')) return setSettings(patch)
      const { offlineMode, ...rest } = patch
      setSettings(rest)
    },
    setTheme: (value) => setAppearance('theme', value),
    setCustomTheme: (value) => setAppearance('customTheme', value),
    setLang: (value) => setAppearance('lang', value)
  }
}
