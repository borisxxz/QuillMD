import { THEMES } from '../../themes.js'
import Toggle from '../ui/Toggle.jsx'
import DocumentAppearanceSettings from './DocumentAppearanceSettings.jsx'

export default function AppearanceSettings({
  settings,
  onUpdateSettings,
  theme,
  setTheme,
  customThemes,
  customTheme,
  onPickCustom,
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

  return (
    <>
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
        {customThemes.length > 0 && (
          <>
            <div className="settings-theme-group-label">{t('theme.custom')}</div>
            <div className="settings-swatches">
              {customThemes.map((c) => (
                <button
                  key={c.file}
                  className={`settings-swatch settings-swatch-custom${customTheme === c.file ? ' active' : ''}`}
                  style={{ background: c.swatch || 'var(--accent-soft)' }}
                  title={c.name}
                  onClick={() => onPickCustom && onPickCustom(c.file)}
                >
                  <span className="settings-swatch-name">{c.name}</span>
                </button>
              ))}
            </div>
          </>
        )}
        <div className="settings-row settings-row-actions">
          <button className="settings-link-btn" onClick={() => onOpenThemesFolder && onOpenThemesFolder()}>{t('settings.openThemesFolder')}</button>
          <button className="settings-link-btn" onClick={() => onGetMoreThemes && onGetMoreThemes()}>{t('settings.getMoreThemes')}</button>
        </div>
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
