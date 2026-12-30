import { THEMES } from '../../themes.js'
import { DEFAULT_UI_ZOOM, UI_ZOOM_STEPS } from '../../../../shared/ui-zoom.js'
import Toggle from '../ui/Toggle.jsx'
import DocumentAppearanceSettings from './DocumentAppearanceSettings.jsx'
import ThemeImports from './ThemeImports.jsx'

export default function AppearanceSettings({
  settings,
  onUpdateSettings,
  theme,
  setTheme,
  customThemes,
  customTheme,
  onPickCustom,
  onRefreshThemes,
  onForgetTheme,
  onOpenThemesFolder,
  onGetMoreThemes,
  followsSystemTheme,
  onHoverFont,
  activeCssSnippetId,
  onActiveCssSnippetIdChange,
  lang,
  t
}) {
  const themeLabel = (item) => (lang === 'zh' ? item.zh : item.en)
  // Older Chromium zoom levels can be between our regular steps.
  const zooms = [...new Set([...UI_ZOOM_STEPS, settings.uiZoom])].sort((a, b) => a - b)

  return (
    <>
      {window.api?.capabilities?.uiZoom && (
        <section className="settings-block" data-settings-group="ui-zoom">
          <div className="settings-row">
            <div className="settings-row-text">
              <label className="settings-row-label" htmlFor="ui-zoom">{t('settings.uiZoom')}</label>
              <div className="settings-row-desc" id="ui-zoom-help">
                {t('settings.uiZoomDesc', { key: window.api.platform === 'darwin' ? '⌘' : 'Ctrl' })}
              </div>
            </div>
            <select
              id="ui-zoom"
              className="settings-ui-zoom"
              aria-describedby="ui-zoom-help"
              value={settings.uiZoom}
              onChange={(event) => onUpdateSettings({ uiZoom: Number(event.target.value) })}
            >
              {zooms.map((percent) => (
                <option key={percent} value={percent}>
                  {percent === DEFAULT_UI_ZOOM ? t('settings.uiZoomDefault') : `${percent}%`}
                </option>
              ))}
            </select>
          </div>
        </section>
      )}
      <section className="settings-block" data-settings-group="themes">
        <h2 className="settings-block-title">{t('settings.appearance')}</h2>
        <div className="settings-row">
          <div className="settings-row-text">
            <div className="settings-row-label">{t('settings.followSystemTheme')}</div>
            <div className="settings-row-desc">
              {t('settings.followSystemThemeDesc')}
            </div>
          </div>
          <Toggle
            checked={followsSystemTheme}
            onChange={(enabled) => onUpdateSettings({ themeMode: enabled ? 'system' : 'manual' })}
            label={t('settings.followSystemTheme')}
          />
        </div>
        {followsSystemTheme && (
          <div className="settings-system-theme">
            <label className="settings-system-theme-field">
              <span>{t('settings.systemLightTheme')}</span>
              <select
                aria-label={t('settings.systemLightTheme')}
                value={settings.systemLightTheme}
                onChange={(event) => onUpdateSettings({ systemLightTheme: event.target.value })}
              >
                {THEMES.filter((item) => !item.dark).map((item) => (
                  <option key={item.id} value={item.id}>{themeLabel(item)}</option>
                ))}
              </select>
            </label>
            <label className="settings-system-theme-field">
              <span>{t('settings.systemDarkTheme')}</span>
              <select
                aria-label={t('settings.systemDarkTheme')}
                value={settings.systemDarkTheme}
                onChange={(event) => onUpdateSettings({ systemDarkTheme: event.target.value })}
              >
                {THEMES.filter((item) => item.dark).map((item) => (
                  <option key={item.id} value={item.id}>{themeLabel(item)}</option>
                ))}
              </select>
            </label>
            <p className="settings-system-theme-note">
              {t('settings.systemThemeCssHint')}
            </p>
          </div>
        )}
        <div className="settings-theme-group-label">{lang === 'zh' ? '浅色主题' : 'Light Themes'}</div>
        <div className="settings-theme-grid">
          {THEMES.filter((th) => !th.dark).map((th) => {
            const [rail, canvas, accent] = th.preview || [th.swatch, '#ffffff', th.swatch]
            const isLightRail = th.id === 'light' || th.id === 'pure'
            const isActive = !customTheme && th.id === theme
            return (
              <button
                key={th.id}
                type="button"
                className={`settings-theme-card${isActive ? ' active' : ''}`}
                aria-pressed={isActive}
                title={followsSystemTheme ? t('settings.manualThemeHint') : themeLabel(th)}
                onClick={() => setTheme(th.id)}
                data-theme-id={th.id}
              >
                <div className="settings-theme-mini">
                  <div className={`settings-theme-mini-rail${isLightRail ? ' is-light-rail' : ''}`} style={{ background: rail }}>
                    <span style={{ width: '72%' }} />
                    <span style={{ width: '54%' }} />
                    <span style={{ width: '65%' }} />
                  </div>
                  <div className="settings-theme-mini-canvas" style={{ background: canvas }}>
                    <div className="settings-theme-mini-title" style={{ background: accent }} />
                    <div className="settings-theme-mini-line" style={{ background: '#1e293b' }} />
                    <div className="settings-theme-mini-line short" style={{ background: '#1e293b' }} />
                  </div>
                </div>
                <div className="settings-theme-card-meta">
                  <span>{themeLabel(th)}</span>
                  <span className="settings-theme-dot" style={{ background: accent }} />
                </div>
              </button>
            )
          })}
        </div>
        <div className="settings-theme-group-label">{lang === 'zh' ? '深色主题' : 'Dark Themes'}</div>
        <div className="settings-theme-grid">
          {THEMES.filter((th) => th.dark).map((th) => {
            const [rail, canvas, accent] = th.preview || [th.swatch, '#18181b', th.swatch]
            const isActive = !customTheme && th.id === theme
            return (
              <button
                key={th.id}
                type="button"
                className={`settings-theme-card${isActive ? ' active' : ''}`}
                aria-pressed={isActive}
                title={followsSystemTheme ? t('settings.manualThemeHint') : themeLabel(th)}
                onClick={() => setTheme(th.id)}
                data-theme-id={th.id}
              >
                <div className="settings-theme-mini">
                  <div className="settings-theme-mini-rail" style={{ background: rail }}>
                    <span style={{ width: '72%' }} />
                    <span style={{ width: '54%' }} />
                    <span style={{ width: '65%' }} />
                  </div>
                  <div className="settings-theme-mini-canvas" style={{ background: canvas }}>
                    <div className="settings-theme-mini-title" style={{ background: accent }} />
                    <div className="settings-theme-mini-line" style={{ background: '#f8fafc' }} />
                    <div className="settings-theme-mini-line short" style={{ background: '#f8fafc' }} />
                  </div>
                </div>
                <div className="settings-theme-card-meta">
                  <span>{themeLabel(th)}</span>
                  <span className="settings-theme-dot" style={{ background: accent }} />
                </div>
              </button>
            )
          })}
        </div>
        {window.api.capabilities?.customThemes && (
          <ThemeImports
            themes={customThemes}
            active={customTheme}
            onPick={onPickCustom}
            onRefresh={onRefreshThemes}
            onForget={onForgetTheme}
            onOpenFolder={onOpenThemesFolder}
            onGetMore={onGetMoreThemes}
            lang={lang}
            t={t}
          />
        )}
      </section>
      <DocumentAppearanceSettings
        settings={settings}
        onUpdateSettings={onUpdateSettings}
        onHoverFont={onHoverFont}
        activeCssSnippetId={activeCssSnippetId}
        onActiveCssSnippetIdChange={onActiveCssSnippetIdChange}
        t={t}
      />
    </>
  )
}
