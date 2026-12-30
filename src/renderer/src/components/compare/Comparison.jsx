import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { buildTextIndex, clearFindHighlights, paintFindHighlights, scrollRangeIntoView } from '../../find.js'
import { searchSnapshot } from './search.js'
import { Icon } from '../icons.jsx'
import { acceptSnapshot, readingView } from './reading.js'
import './comparison.css'

const bridge = window.comparison
const labels = {
  en: {
    title: 'Read-only comparison', untitled: 'Untitled', tab: 'Tab', dirty: 'Unsaved',
    source: 'Go to tab', refresh: 'Refresh', close: 'Close window',
    reading: 'Reading', raw: 'Source', image: 'Image', empty: 'This document is empty.',
    zoomIn: 'Increase text size', zoomOut: 'Decrease text size', reset: 'Reset text size',
    find: 'Find in snapshot', next: 'Next match', previous: 'Previous match', hide: 'Close search',
    loading: 'Loading snapshot…', focusSource: 'Locating tab…', refreshing: 'Refreshing…',
    timeout: 'No response. Try again.', unavailable: 'Source unavailable. Try again.',
    detached: 'Source tab closed. This snapshot is still readable.',
    snapshot: 'Read-only snapshot', refreshed: 'Snapshot refreshed',
    fallback: 'Showing the original text. Reading view is unavailable.'
  },
  zh: {
    title: '只读对照', untitled: '未命名', tab: '标签', dirty: '未保存',
    source: '返回原标签', refresh: '刷新', close: '关闭对照窗口',
    reading: '排版', raw: '原文', image: '图片', empty: '这篇文档还没有内容。',
    zoomIn: '增大字号', zoomOut: '减小字号', reset: '重置字号',
    find: '在快照中查找', next: '下一处', previous: '上一处', hide: '关闭查找',
    loading: '正在载入快照…', focusSource: '正在定位原标签…', refreshing: '正在刷新…',
    timeout: '响应超时，请重试。', unavailable: '无法访问原文档，请重试。',
    detached: '原标签已关闭，仍可查看当前快照。',
    snapshot: '只读快照', refreshed: '快照已刷新',
    fallback: '无法显示排版，已切换至原文。'
  }
}

function Tool({ id, label, icon, children, ...props }) {
  return (
    <button type="button" id={'compare-' + id} aria-label={label} title={label} {...props}>
      {icon && <Icon name={icon} />}{children}
    </button>
  )
}

function FindBar({ content, t, mode, markdown, onClose }) {
  const [query, setQuery] = useState('')
  const [ranges, setRanges] = useState([])
  const [index, setIndex] = useState(0)
  const move = (step) => {
    if (ranges.length) setIndex((n) => (n + step + ranges.length) % ranges.length)
  }
  useEffect(() => {
    const timer = setTimeout(() => {
      setRanges(markdown && query ? searchSnapshot(buildTextIndex(content.current), query) : [])
      setIndex(0)
    }, 100)
    return () => clearTimeout(timer)
  }, [content, markdown, mode, query])
  useEffect(() => {
    const current = ranges.at(index)
    if (current) {
      paintFindHighlights([current], 0)
      scrollRangeIntoView(current, content.current)
    }
    return clearFindHighlights
  }, [ranges, index, content])
  return (
    <div role="search" className="find-bar">
      <input id="compare-query" autoFocus spellCheck={false} autoComplete="off" value={query}
        placeholder={t.find} aria-label={t.find} onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            event.preventDefault()
            move(event.shiftKey ? -1 : 1)
          }
        }} />
      <output>{query && (ranges.length ? (index + 1) + '/' + ranges.length + (ranges.more ? '+' : '') : '0/0')}</output>
      <Tool id="previous" label={t.previous} icon="chevron-up" disabled={!ranges.length} onClick={() => move(-1)} />
      <Tool id="next" label={t.next} icon="chevron-down" disabled={!ranges.length} onClick={() => move(1)} />
      <Tool id="hide" label={t.hide} icon="close" onClick={onClose} />
    </div>
  )
}

const zoomLevels = [75, 85, 100, 110, 125, 150, 175, 200]
const normal = zoomLevels.indexOf(100)

function Comparison() {
  const [snapshot, setSnapshot] = useState(null)
  const [raw, setRaw] = useState(false)
  const [finding, setFinding] = useState(false)
  const [zoom, setZoom] = useState(normal)
  const [pending, setPending] = useState('')
  const [notice, setNotice] = useState('')
  const content = useRef(null)
  const lang = snapshot?.lang || (navigator.language.startsWith('zh') ? 'zh' : 'en')
  const t = labels[lang]
  const title = snapshot?.title || t.untitled
  const detached = snapshot?.detached
  const blocked = !snapshot || !!pending || detached
  const markdown = snapshot?.markdown || ''
  const plain = snapshot?.plainText
  const reading = useMemo(() => plain ? null : readingView(markdown, t.image), [markdown, plain, t])
  const mode = raw || !reading ? 'raw' : 'reading'
  const zoomBy = useCallback((step) => {
    setZoom((level) => step === 0 ? normal : Math.min(zoomLevels.length - 1, Math.max(0, level + step)))
  }, [])
  const showFind = useCallback(() => {
    setFinding(true)
    document.getElementById('compare-query')?.select()
  }, [])
  const closeFind = () => {
    setFinding(false)
    document.getElementById('compare-find')?.focus()
  }

  useEffect(() => {
    let alive = true
    const receive = (next) => {
      if (!alive) return
      if (!next) return setNotice('unavailable')
      setSnapshot((previous) => acceptSnapshot(previous, next))
      setNotice('')
    }
    const cleanups = [bridge.onSnapshot(receive), bridge.onZoomStep(zoomBy), bridge.onFind(showFind)]
    bridge.ready().then(receive, () => receive(null))
    const dispose = () => {
      if (!alive) return
      alive = false
      cleanups.forEach((off) => off())
    }
    window.addEventListener('pagehide', dispose)
    return () => {
      window.removeEventListener('pagehide', dispose)
      dispose()
    }
  }, [showFind, zoomBy])

  useLayoutEffect(() => {
    document.documentElement.lang = lang
    if (snapshot) {
      document.documentElement.dataset.theme = snapshot.dark ? 'dark' : 'light'
      document.title = title + ' · ' + t.tab + ' ' + snapshot.tabNumber + ' · ' + t.title + ' · QuillMD'
    }
  }, [lang, title, t, snapshot])

  const request = useCallback(async (action) => {
    if (blocked) return
    setPending(action === 'refresh' ? 'refreshing' : 'focusSource')
    setNotice('')
    try {
      const result = await bridge[action]()
      if (!result?.ok && result?.code !== 'superseded') {
        setNotice(result?.code === 'timeout' ? 'timeout' : 'unavailable')
      }
    } catch {
      setNotice('unavailable')
    } finally {
      setPending('')
    }
  }, [blocked])

  useEffect(() => {
    if (mode !== 'raw') return
    // Chromium's displayed selection can drop the last LF of a pre. Copy
    // the actual text range, leaving the find box and rich view untouched.
    const onCopy = (event) => {
      if (!event.clipboardData || event.defaultPrevented || event.target.tagName === 'INPUT' ||
          document.activeElement?.tagName === 'INPUT') return
      const selection = window.getSelection()
      if (selection.isCollapsed || selection.rangeCount !== 1) return
      const range = selection.getRangeAt(0)
      const pre = content.current.querySelector('article > pre')
      if (!pre?.contains(range.commonAncestorContainer)) return
      event.clipboardData.setData('text/plain', range.cloneContents().textContent)
      event.preventDefault()
    }
    document.addEventListener('copy', onCopy)
    return () => document.removeEventListener('copy', onCopy)
  }, [mode])

  useEffect(() => {
    const onKey = (event) => {
      if (event.isComposing || event.defaultPrevented || event.altKey) return
      const mod = event.ctrlKey || event.metaKey
      const key = event.key.toLowerCase()
      if (key === 'escape') finding ? closeFind() : bridge.close()
      else if (mod && key === 'f') showFind()
      else if (mod && key === 'r') request('refresh')
      else if (mod && key === 'w') bridge.close()
      else if (mod && key === 'a' && event.target.tagName !== 'INPUT') {
        const text = content.current.querySelector('[data-mode="raw"] article > pre:only-child')?.firstChild
        const selection = window.getSelection()
        // A text node has no child nodes. Use its character offsets so the
        // selection includes a terminal newline but no block separators.
        if (text?.nodeType === Node.TEXT_NODE) selection.setBaseAndExtent(text, 0, text, text.length)
        else selection.selectAllChildren(content.current)
      } else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [finding, request, showFind])

  const state = detached ? 'detached' : snapshot ? 'ready' : 'loading'
  const status = detached ? 'detached' : pending || notice || (!snapshot ? 'loading' :
    !reading && !plain && markdown ? 'fallback' : snapshot.revision > 1 ? 'refreshed' : 'snapshot')
  return (
    <main className="comparison" data-state={state} data-revision={snapshot?.revision} aria-label={t.title}>
      <header>
        <div className="identity">
          <h1 id="compare-title" title={title} dir="auto">{title}</h1>
          <div className="metadata">
            {snapshot && <span>{t.tab} {snapshot.tabNumber}</span>}
            {snapshot?.dirty && <strong>{t.dirty}</strong>}
          </div>
        </div>
        <Tool id="source" label={t.source} icon="file" disabled={blocked} onClick={() => request('focusSource')}>{t.source}</Tool>
        <Tool id="refresh" label={t.refresh} icon="refresh" disabled={blocked} onClick={() => request('refresh')}>{t.refresh}</Tool>
        <Tool id="close" label={t.close} icon="close" onClick={() => bridge.close()} />
      </header>
      <div className="tools">
        <div className="modes">
          <Tool id="reading" icon="book" label={t.reading} disabled={!reading} aria-pressed={mode === 'reading'} onClick={() => setRaw(false)}>{t.reading}</Tool>
          <Tool id="raw" icon="code" label={t.raw} aria-pressed={mode === 'raw'} onClick={() => setRaw(true)}>{t.raw}</Tool>
        </div>
        <Tool id="find" label={t.find} icon="search" aria-expanded={finding} onClick={finding ? closeFind : showFind} />
        <div className="zoom">
          <Tool id="zoom-out" icon="search-minus" label={t.zoomOut} disabled={zoom === 0} onClick={() => zoomBy(-1)} />
          <Tool id="zoom-reset" label={t.reset} onClick={() => zoomBy(0)}>{zoomLevels[zoom]}%</Tool>
          <Tool id="zoom-in" icon="search-plus" label={t.zoomIn} disabled={zoom === zoomLevels.length - 1} onClick={() => zoomBy(1)} />
        </div>
      </div>
      {finding && <FindBar content={content} mode={mode} markdown={markdown} t={t} onClose={closeFind} />}
      <section ref={content} id="compare-content" tabIndex={0} dir={snapshot?.direction || 'auto'}
        aria-label={t[mode]} data-mode={mode} data-zoom={zoomLevels[zoom]}>
        <article>
          {!markdown ? <p className="empty">{snapshot ? t.empty : t.loading}</p>
            : mode === 'reading' ? reading : <pre>{markdown}</pre>}
        </article>
      </section>
      <footer>
        <Icon name="book" />
        <span id="compare-status" role="status" aria-live="polite">{t[status]}</span>
        <span className="read-only">{t.title}</span>
      </footer>
    </main>
  )
}

createRoot(document.getElementById('root')).render(<Comparison />)
