import { useCallback, useEffect, useRef, useState } from 'react'
import { createComparisonSource } from '../lib/compare-source.js'
import { fireToast } from '../ui.js'

export function useCompareWindows(options) {
  const latest = useRef(options)
  const [composing] = useState(() => new WeakSet())
  latest.current = { ...options, composing }
  const [source] = useState(() => window.api?.capabilities?.comparisonWindow
    ? createComparisonSource(window.api, () => latest.current) : null)

  useEffect(() => {
    if (!source) return
    const start = (event) => composing.add(event.target)
    const end = (event) => composing.delete(event.target)
    window.addEventListener('compositionstart', start, true)
    window.addEventListener('compositionend', end, true)
    const stop = window.api.onComparisonRequest(source.request)
    return () => {
      stop()
      window.removeEventListener('compositionstart', start, true)
      window.removeEventListener('compositionend', end, true)
    }
  }, [source, composing])
  useEffect(() => { source?.sync() }, [source, options.tabs])

  return useCallback(async (id) => {
    if (!source) return
    const result = await source.open(id)
    if (!result?.ok) {
      const key = result?.code === 'closed' ? 'error.compareSourceClosed' : 'error.compareUnavailable'
      fireToast(latest.current.tRef.current(key))
    }
  }, [source])
}
