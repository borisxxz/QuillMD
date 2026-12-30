// Adapted from HorseMD's SettingsWindowApp (24c33cc, MIT). Only preference
// controls mount here. Workspace and document actions stay in the main app.
import { useCallback, useEffect, useRef, useState } from 'react'
import SettingsView from './components/SettingsView.jsx'
import WindowControls from './components/WindowControls.jsx'
import { SETTINGS_SECTIONS } from './components/settings/SettingsNav.jsx'
import { I18nProvider, translate } from './i18n.jsx'
import { useSharedPreferences } from './hooks/useSharedPreferences.js'
import { useOfflinePreference } from './hooks/useOfflinePreference.js'
import { usePreferencePreview } from './hooks/usePreferencePreview.js'
import { useSystemColorScheme } from './hooks/useSystemColorScheme.js'
import { useKeybindings } from './hooks/useKeybindings.js'
import { applyTheme } from './themes.js'
import { applyUiZoom } from './settings.js'
import { stepUiZoom } from '../../shared/ui-zoom.js'
import { HM_TOAST_EVENT } from './ui.js'
import './styles/settings-window.css'

const LAST_SECTION = 'quillmd.settingsWindow.section'
const valid = (id) => SETTINGS_SECTIONS.some((section) => section.id === id)
const ownedEscape = '.settings-font-menu, .settings-shortcut-recorder.recording, [role="dialog"], [aria-modal="true"], .menu-backdrop, .hm-pop'
function firstSection() {
  if (valid(window.api.settingsWindowSection)) return window.api.settingsWindowSection
  try {
    const last = localStorage.getItem(LAST_SECTION)
    if (valid(last)) return last
  } catch { /* no persistence */ }
  return 'editor'
}

export default function SettingsWindowApp() {
  const prefs = useSharedPreferences({ secondary: true })
  const { settings, setSettings, theme, setTheme, lang, setLang, customTheme, setCustomTheme } = prefs
  const { updateSettings, offlineStateSynced } = useOfflinePreference(prefs)
  const [active, setActive] = useState(firstSection)
  const [snippet, setSnippet] = useState(null)
  const [status, setStatus] = useState({})
  const [toast, setToast] = useState('')
  const [customThemes, setCustomThemes] = useState([])
  const [, setHoverFont] = useState({})
  usePreferencePreview({ settings, setHoverFont, secondary: true })
  const keys = useKeybindings()
  const dark = useSystemColorScheme()
  const followsSystem = settings.themeMode === 'system'
  const effectiveTheme = followsSystem ? (dark ? settings.systemDarkTheme : settings.systemLightTheme) : theme
  const title = translate(lang, 'settings.pageTitle')
  const t = (key, vars) => translate(lang, key, vars)
  const platform = { darwin: 'is-mac', win32: 'is-win', linux: 'is-linux' }[window.api.platform] || ''
  const scan = useRef(0)
  const refreshThemes = useCallback(async () => {
    const revision = ++scan.current
    try {
      const entries = await window.api.themesList()
      if (revision === scan.current) setCustomThemes(entries)
      return true
    } catch { return false }
  }, [])
  const forget = useCallback((file) => {
    setCustomTheme((previous) => previous === file ? null : previous)
  }, [setCustomTheme])
  useEffect(() => {
    refreshThemes()
    return window.api.onThemesChanged(({ removed } = {}) => {
      if (removed) forget(removed)
      refreshThemes()
    })
  }, [forget, refreshThemes])
  useEffect(() => { applyTheme(effectiveTheme) }, [effectiveTheme])
  useEffect(() => { applyUiZoom(settings.uiZoom) }, [settings.uiZoom])
  useEffect(() => window.api.onUiZoomStep((direction) => {
    setSettings((previous) => ({ ...previous, uiZoom: stepUiZoom(previous.uiZoom, direction) }))
  }), [setSettings])
  useEffect(() => {
    document.title = title + ' · QuillMD'
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : lang
  }, [lang, title])
  useEffect(() => {
    try { localStorage.setItem(LAST_SECTION, active) } catch { /* no persistence */ }
    document.querySelector('.settings-sections')?.scrollTo(0, 0)
    document.querySelector('.settings-nav-item.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [active])
  useEffect(() => {
    const onKey = (event) => {
      if (event.defaultPrevented || event.isComposing || document.querySelector(ownedEscape)) return
      if (event.key === 'Escape') {
        if (event.target?.isContentEditable || event.target?.matches?.('input, textarea, select')) return
      } else if (!((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'w')) return
      event.preventDefault()
      window.api.windowClose()
    }
    let timer
    const notify = ({ detail }) => {
      clearTimeout(timer)
      setToast(typeof detail === 'string' ? detail : detail?.msg || '')
      timer = setTimeout(() => setToast(''), 3500)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener(HM_TOAST_EVENT, notify)
    const stopSection = window.api.onSettingsSection((id) => { if (valid(id)) setActive(id) })
    const stopStatus = window.api.onSettingsStatus(setStatus)
    window.api.settingsReady().then((data) => { if (data) setStatus(data) })
    document.querySelector('.settings-nav-item.active')?.focus()
    return () => {
      stopSection()
      stopStatus()
      clearTimeout(timer)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener(HM_TOAST_EVENT, notify)
    }
  }, [])
  return (
    <I18nProvider lang={lang} setLang={setLang}>
      <div className={`app settings-window ${platform}`}>
        <header className="settings-window-title">
          <h1>{title}</h1>
          {window.api.platform !== 'darwin' && <WindowControls t={t} />}
        </header>
        <SettingsView
          settings={settings}
          onUpdateSettings={updateSettings}
          onHoverFont={setHoverFont}
          activeSection={active}
          onActiveSectionChange={setActive}
          activeCssSnippetId={snippet}
          onActiveCssSnippetIdChange={setSnippet}
          theme={effectiveTheme}
          setTheme={(id) => {
            setTheme(id)
            setCustomTheme(null)
            updateSettings({ themeMode: 'manual' })
          }}
          customThemes={customThemes}
          customTheme={followsSystem ? null : customTheme}
          onPickCustom={(file) => {
            setCustomTheme(file)
            updateSettings({ themeMode: 'manual' })
          }}
          onRefreshThemes={refreshThemes}
          onForgetTheme={forget}
          onOpenThemesFolder={() => window.api.themesReveal()}
          onGetMoreThemes={() => window.api.openExternal('https://theme.typora.io/')}
          followsSystemTheme={followsSystem}
          lang={lang}
          setLang={setLang}
          effectiveKeybindings={keys.effectiveKeybindings}
          keybindingState={keys.keybindingState}
          onSetKeybindings={keys.setKeybindings}
          onResetCommandKeybindings={keys.resetCommand}
          onResetAllKeybindings={keys.resetAll}
          globalShortcutStatus={status.globalShortcutStatus}
          cloudSync
          syncAutoSave={status.syncAutoSave}
          offlineReady={offlineStateSynced}
        />
        {toast && <div className="settings-window-notice" role="status">{toast}</div>}
      </div>
    </I18nProvider>
  )
}
