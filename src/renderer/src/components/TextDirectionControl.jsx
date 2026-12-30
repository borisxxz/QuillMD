import { useSyncExternalStore } from 'react'
import { useI18n } from '../i18n.jsx'
import { documentDirections } from '../lib/document-directions.js'
import './text-direction-control.css'

export default function TextDirectionControl({ tab, onPick }) {
  const { t } = useI18n()
  const choice = useSyncExternalStore(documentDirections.subscribe, () => documentDirections.of(tab))
  if (!tab || tab.kind === 'settings') return null
  return (
    <label className="qm-text-direction" title={t('direction.hint')}>
      {t('direction.label')}
      <select
        data-text-direction=""
        value={choice}
        onChange={(event) => {
          documentDirections.set(tab, event.target.value)
          onPick?.()
        }}
      >
        {['auto', 'ltr', 'rtl'].map((value) => (
          <option key={value} value={value}>{t('direction.' + value)}</option>
        ))}
      </select>
    </label>
  )
}
