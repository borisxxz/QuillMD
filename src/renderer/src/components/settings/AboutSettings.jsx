
import UpdateChecker from './UpdateChecker.jsx'

const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : ''

export default function AboutSettings({ t, offline = false }) {
  return (
    <section className="settings-block">
      <h2 className="settings-block-title">{t('settings.about')}</h2>
      <div className="settings-row">
        <div className="settings-row-label">QuillMD {APP_VERSION && <span className="settings-version">{APP_VERSION}</span>}</div>
      </div>
      {window.api.windowRole === 'settings' ? (
        <button type="button" className="settings-link-btn" onClick={() => window.api.requestMain('about')}>
          {t('settings.updateInMain')}
        </button>
      ) : <UpdateChecker t={t} offline={offline} />}
    </section>
  )
}
