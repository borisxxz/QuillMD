import { useMemo, useState, useSyncExternalStore } from 'react'
import { createKeybindingPreferences, getEffectiveKeybindingMap } from '../lib/commands/keybinding-store.js'

export function useKeybindings() {
  const [store] = useState(() => createKeybindingPreferences(window))
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot)

  const effectiveKeybindings = useMemo(
    () => getEffectiveKeybindingMap(state.overrides),
    [state.overrides]
  )

  return {
    keybindingState: state,
    effectiveKeybindings,
    setKeybindings: store.setKeybindings,
    resetCommand: store.resetCommand,
    resetAll: store.resetAll
  }
}
