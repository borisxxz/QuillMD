import { COMMAND_DEFINITIONS, resolveCommandId } from './command-definitions.js'
import { normalizeKeybindings } from './keybinding-normalize.js'
import { getConflictsForCommand } from './keybinding-conflicts.js'
import { isAlwaysReservedKeybinding } from './keybinding-reserved.js'

export const KEYBINDINGS_KEY = 'horsemd.keybindings.v1'
export const KEYBINDINGS_VERSION = 1

export function getDefaultKeybindingMap(commands = COMMAND_DEFINITIONS) {
  return Object.fromEntries(
    commands.map((command) => [command.id, normalizeKeybindings(command.defaultKeybindings || [])])
  )
}

export function normalizeKeybindingOverrides(overrides, commands = COMMAND_DEFINITIONS) {
  const knownIds = new Set(commands.map((command) => command.id))
  const out = {}
  if (!overrides || typeof overrides !== 'object') return out
  for (const [commandId, bindings] of Object.entries(overrides)) {
    const resolvedId = resolveCommandId(commandId)
    if (!resolvedId || !knownIds.has(resolvedId)) continue
    const rawBindings = Array.isArray(bindings) ? bindings : []
    const normalized = normalizeKeybindings(rawBindings).filter((binding) => !isAlwaysReservedKeybinding(binding))
    if (rawBindings.length > 0 && normalized.length === 0) continue
    out[resolvedId] = normalized
  }
  return out
}

export function getEffectiveKeybindingMap(
  overrides = {}, commands = COMMAND_DEFINITIONS, platform = globalThis.window?.api?.platform || 'darwin'
) {
  const map = { ...getDefaultKeybindingMap(commands), ...normalizeKeybindingOverrides(overrides, commands) }
  // Earlier versions let any other command take Ctrl/Cmd+Comma. Leave those
  // overrides intact. Resetting another command can also reclaim its default
  // key from Settings. Once the shortcut is free, reactivate it automatically.
  if (map['app.settings']?.length) {
    map['app.settings'] = map['app.settings'].filter((key) =>
      !getConflictsForCommand('app.settings', [key], map, platform).length)
  }
  return map
}

export function loadKeybindingState(storage, fallback) {
  try {
    const raw = JSON.parse((storage || globalThis.localStorage).getItem(KEYBINDINGS_KEY) || '{}')
    return {
      version: KEYBINDINGS_VERSION,
      overrides: normalizeKeybindingOverrides(raw.overrides)
    }
  } catch {
    return fallback || resetAllKeybindings()
  }
}

export function saveKeybindingState(state, storage, onUnavailable) {
  const payload = {
    version: KEYBINDINGS_VERSION,
    overrides: normalizeKeybindingOverrides(state?.overrides)
  }
  try {
    const target = storage || globalThis.localStorage
    const value = JSON.stringify(payload)
    if (target.getItem?.(KEYBINDINGS_KEY) !== value) target.setItem(KEYBINDINGS_KEY, value)
  } catch {
    onUnavailable?.()
  }
  return payload
}

export function setCommandKeybindings(state, commandId, bindings) {
  const next = {
    version: KEYBINDINGS_VERSION,
    overrides: { ...(state?.overrides || {}) }
  }
  next.overrides[commandId] = normalizeKeybindings(bindings)
  next.overrides = normalizeKeybindingOverrides(next.overrides)
  return next
}

export function resetCommandKeybindings(state, commandId) {
  const next = {
    version: KEYBINDINGS_VERSION,
    overrides: { ...(state?.overrides || {}) }
  }
  delete next.overrides[commandId]
  return next
}

export function resetAllKeybindings() {
  return { version: KEYBINDINGS_VERSION, overrides: {} }
}

// A recorder can be open while the other window changes a different command.
// Rebase each action on the current record, including an explicit reset to {}.
export function createKeybindingPreferences(host) {
  let storage
  try { storage = host.localStorage } catch { /* private mode */ }
  let state = storage ? loadKeybindingState(storage) : resetAllKeybindings()
  const listeners = new Set()
  // At most one pending edit per command. A failed save must not unsubscribe
  // the window or mask unrelated commands updated by the other renderer.
  const pending = new Map()
  function latest() {
    let current = storage ? loadKeybindingState(storage, state) : state
    for (const [id, bindings] of pending) {
      current = bindings === null
        ? resetCommandKeybindings(current, id)
        : setCommandKeybindings(current, id, bindings)
    }
    return current
  }
  function publish(next) {
    if (JSON.stringify(state.overrides) === JSON.stringify(next.overrides)) return
    state = next
    for (const listener of listeners) listener()
  }
  function onStorage(event) {
    if (!storage || event.storageArea !== storage) return
    if (event.key === KEYBINDINGS_KEY || event.key === null) publish(latest())
  }
  function persist() {
    const next = latest()
    let failed = false
    if (storage) saveKeybindingState(next, storage, () => { failed = true })
    if (!failed) pending.clear()
    publish(next)
  }
  return {
    getSnapshot: () => state,
    subscribe(listener) {
      listeners.add(listener)
      if (listeners.size === 1) {
        host.addEventListener('storage', onStorage)
        if (storage) publish(latest())
      }
      return () => {
        listeners.delete(listener)
        if (!listeners.size) host.removeEventListener('storage', onStorage)
      }
    },
    setKeybindings(id, bindings) {
      pending.set(id, normalizeKeybindings(bindings))
      persist()
    },
    resetCommand(id) {
      pending.set(id, null)
      persist()
    },
    resetAll() {
      for (const id of Object.keys(latest().overrides)) pending.set(id, null)
      persist()
    }
  }
}
