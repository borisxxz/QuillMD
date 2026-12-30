import { useState, useSyncExternalStore } from 'react'
import { DEFAULT_LANG } from '../i18n.jsx'
import { createSharedPreferences } from '../lib/shared-preferences.js'

export function useSharedPreferences({ session, secondary = false } = {}) {
  const [store] = useState(() => createSharedPreferences({ host: window, session, secondary, defaultLang: DEFAULT_LANG }))
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot)
  return { ...store, ...snapshot }
}
