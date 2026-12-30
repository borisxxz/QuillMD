import { useRef, useState } from 'react'
import './theme-imports.css'

export default function ThemeImports({ themes, active, onPick, onRefresh, onForget, onOpenFolder, onGetMore, lang, t }) {
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState(null)
  const addButton = useRef(null)

  const manage = async (action, item) => {
    if (busy) return
    setBusy(true)
    setStatus(null)
    try {
      if (action === 'refresh') {
        if (!await onRefresh()) throw new Error()
        setStatus({ key: 'theme.refreshed' })
        return
      }
      if (action === 'folder') {
        if (await onOpenFolder()) throw new Error()
        return
      }
      const result = action === 'remove'
        ? await window.api.themeRemove(item.file, lang)
        : await window.api.themeImport()
      if (result?.canceled) return
      if (!result?.ok) {
        setStatus({ key: `theme.error.${result?.reason || 'io'}`, error: true })
        return
      }
      if (action === 'remove') {
        onForget(item.file)
        setStatus({ key: 'theme.removed', name: item.name })
      } else {
        onPick(result.entry.file)
        setStatus({
          key: result.skipped ? 'theme.importedPartial' : 'theme.imported',
          name: result.entry.name, count: result.skipped
        })
      }
      await onRefresh()
    } catch {
      setStatus({ key: 'theme.error.io', error: true })
    } finally {
      setBusy(false)
      if (action !== 'folder') requestAnimationFrame(() => addButton.current?.focus({ preventScroll: true }))
    }
  }

  return (
    <div className="theme-import" aria-busy={busy}>
      <div className="settings-theme-group-label">{t('theme.custom')}</div>
      <div className="settings-row-desc">{t('theme.importHint')}</div>
      <div className="theme-import-actions">
        <button type="button" className="theme-import-add" ref={addButton} disabled={busy} onClick={() => manage('add')}>
          {t('theme.import')}
        </button>
        {active && (
          <button type="button" className="theme-import-reset" disabled={busy} onClick={() => {
            onPick(null)
            setStatus({ key: 'theme.restored' })
            addButton.current?.focus()
          }}>{t('theme.restore')}</button>
        )}
        <button type="button" className="settings-link-btn" disabled={busy} onClick={() => manage('refresh')}>
          {t('theme.refresh')}
        </button>
      </div>
      <div role="status" className="theme-import-status" aria-live="polite" data-error={status?.error}>
        {busy ? t('theme.working') : status ? t(status.key, status) : ''}
      </div>
      {themes.map((item) => (
        <div key={item.file} className="theme-import-row">
          <button type="button" disabled={busy} className="theme-import-choice" aria-pressed={active === item.file}
            onClick={() => { onPick(item.file); setStatus(null) }}>
            <span>{item.name}{item.dir ? ` · ${item.dir}` : ''}</span>
            {active === item.file && <strong>{t('theme.active')}</strong>}
          </button>
          {item.imported && (
            <button type="button" className="theme-import-remove" disabled={busy}
              aria-label={t('theme.removeName', { name: item.name })} onClick={() => manage('remove', item)}>
              {t('theme.remove')}
            </button>
          )}
        </div>
      ))}
      <div className="theme-import-actions">
        <button type="button" disabled={busy} className="settings-link-btn" onClick={() => manage('folder')}>{t('settings.openThemesFolder')}</button>
        <button type="button" disabled={busy} className="settings-link-btn" onClick={onGetMore}>{t('settings.getMoreThemes')}</button>
      </div>
    </div>
  )
}
