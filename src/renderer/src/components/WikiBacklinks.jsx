import { useEffect, useState } from 'react'
import { useI18n } from '../i18n.jsx'
import { findBacklinks } from '../lib/wiki-backlinks.js'
import { baseName, dirName } from '../paths.js'
import { Icon } from './icons.jsx'

function otherTabs(tabs, target) {
  return tabs.filter((tab) => tab.path && tab.path !== target)
}

export default function WikiBacklinks({ target, tabs, files, roots, liveContentRef, onOpen }) {
  const { t } = useI18n()
  const [expanded, setExpanded] = useState(false)
  const [revision, setRevision] = useState(0)
  const [result, setResult] = useState(null)
  // Editing the target does not change its incoming links. Re-scan when
  // another tab changes, without restarting on each target keystroke.
  const [sources, setSources] = useState(() => otherTabs(tabs, target))
  useEffect(() => {
    const after = otherTabs(tabs, target)
    if (sources.length !== after.length || sources.some((tab, i) =>
      tab.id !== after[i].id || tab.path !== after[i].path || tab.content !== after[i].content)) setSources(after)
  }, [tabs, sources, target])
  useEffect(() => {
    setResult(null)
    if (!expanded) return
    let stopped = false
    const timer = setTimeout(async () => {
      const snapshot = await findBacklinks({
        target, tabs: sources, files, roots, live: liveContentRef.current,
        read: window.api.readWikiSource, cancelled: () => stopped
      })
      if (!stopped) setResult(snapshot)
    }, 180)
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [expanded, revision, target, sources, files, roots, liveContentRef])

  return (
    <section className="wiki-incoming" aria-label={t('wiki.backlinks')}>
      <div className="wiki-incoming-head">
        <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          <Icon name={expanded ? 'chevron-down' : 'chevron-right'} size={15} />
          {t('wiki.backlinks')}
          {result && <strong>{result.rows.length}</strong>}
        </button>
        {expanded && (
          <button type="button" aria-label={t('wiki.refresh')} title={t('wiki.refresh')} onClick={() => setRevision((n) => n + 1)}>
            <Icon name="refresh" size={15} />
          </button>
        )}
      </div>
      {expanded && (
        <div className="wiki-incoming-list">
          <div role="status">
            {!result ? t('wiki.loading') : result.skipped ? t('wiki.partial', { n: result.skipped }) : !result.rows.length && t('wiki.empty')}
          </div>
          {result?.rows.map(({ path, count, line }) => (
            <button key={path} type="button" title={path} onClick={() => onOpen(path)}>
              <span>{baseName(path)}</span>
              <small>{t('wiki.line', { n: count, line })}</small>
              <small dir="auto">{dirName(path)}</small>
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
