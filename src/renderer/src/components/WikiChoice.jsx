import { useLayoutEffect, useRef } from 'react'
import { useI18n } from '../i18n.jsx'
import { baseName, dirName } from '../paths.js'
import './wiki-choice.css'

export default function WikiChoice({ paths, partial, onChoose, onCancel }) {
  const { t } = useI18n()
  const ref = useRef(null)
  useLayoutEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])

  const move = (event) => {
    if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return
    const choices = [...event.currentTarget.querySelectorAll('button')]
    const index = choices.indexOf(event.target)
    if (index < 0) return
    event.preventDefault()
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? choices.length - 1
      : (index + (event.key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length
    choices[next].focus()
  }

  return (
    <dialog ref={ref} className="wiki-choice" aria-labelledby="wiki-choice-title"
      aria-describedby={partial ? 'wiki-choice-warning' : undefined}
      onCancel={onCancel} onKeyDown={(e) => e.stopPropagation()}>
      <h2 id="wiki-choice-title">{t('wiki.choose')}</h2>
      {partial && <p id="wiki-choice-warning">{t('wiki.incomplete')}</p>}
      <div className="wiki-choice-options" onKeyDown={move}>
        {paths.map((path) => (
          <button key={path} type="button" onClick={() => onChoose(path)}>
            <strong dir="auto">{baseName(path)}</strong>
            <span dir="auto">{dirName(path)}</span>
          </button>
        ))}
      </div>
      <button type="button" className="wiki-choice-cancel" onClick={onCancel}>{t('edit.cancel')}</button>
    </dialog>
  )
}
