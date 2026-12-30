import { useCallback, useEffect, useState } from 'react'

// Only a deliberate toggle writes the offline flag. Host broadcasts and a
// startup read are observations, never commands to change another window.
export function useOfflinePreference({ settings, setSettings, updateSettings }) {
  const [ready, setReady] = useState(() => !window.api.getOfflineMode)
  useEffect(() => {
    if (!window.api.getOfflineMode) return
    let current = true
    let notified = false
    const accept = (value) => {
      if (!current || typeof value !== 'boolean') return
      setSettings((prev) => prev.offlineMode === value ? prev : { ...prev, offlineMode: value })
      setReady(true)
    }
    const stop = window.api.onOfflineChanged?.((value) => {
      notified = true
      accept(value)
    })
    window.api.getOfflineMode().then((value) => {
      if (!notified) accept(value)
    }).catch(() => { /* remain disabled until a host notification */ })
    return () => { current = false; stop?.() }
  }, [setSettings])
  const update = useCallback((partial) => {
    if (!Object.hasOwn(partial, 'offlineMode')) return updateSettings(partial)
    const { offlineMode, ...rest } = partial
    if (Object.keys(rest).length) updateSettings(rest)
    if (ready && typeof offlineMode === 'boolean') {
      window.api.setOfflineMode?.(offlineMode).catch(() => { /* do not publish an unconfirmed state */ })
    }
  }, [ready, updateSettings])
  return { offlineStateSynced: ready, offlineMode: !ready || settings.offlineMode === true, updateSettings: update }
}
