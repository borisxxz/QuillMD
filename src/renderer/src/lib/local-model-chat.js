import { CONTEXT_LIMIT, MESSAGE_COUNT, MESSAGE_LIMIT, appendMessage, previewContext } from './local-ai-context.js'

const errors = new Set([
  'invalid', 'forbidden', 'offline', 'busy', 'declined', 'cancelled',
  'timeout', 'unavailable', 'http', 'response', 'tooLarge'
])

export function localChatSupported(api) {
  return ['sendLocalChat', 'cancelLocalChat', 'getOfflineMode'].every(key => typeof api?.[key] === 'function')
}

// Produce the exact plain messages for the review step. Keep the UI-only
// source labels separate from them. An unadded draft is never a question.
export function prepareLocalTurn(chat, { port, model, history = false }) {
  if (typeof port !== 'string' || !/^[1-9]\d{3,4}$/.test(port) || +port < 1024 || +port > 65535) {
    return { error: 'port' }
  }
  if (typeof model !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/.test(model) || model.includes('://')) {
    return { error: 'model' }
  }
  const { messages, summary, budget } = chat
  const question = messages.at(-1)
  if (question?.role !== 'user' || chat.editing) return { error: 'question' }
  if (messages.length >= MESSAGE_COUNT ||
      messages.reduce((total, m) => total + m.text.length, 0) > CONTEXT_LIMIT - MESSAGE_LIMIT) {
    return { error: 'space' }
  }
  const entries = history === true
    ? (summary ? [summary, ...messages.slice(summary.count)] : messages)
    : [question]
  if (entries[0].role === 'assistant') return { error: 'first' }
  const payload = []
  let length = 0
  for (const { role, text } of entries) {
    if (!['user', 'assistant', 'summary', 'selection'].includes(role) ||
        typeof text !== 'string' || !text.trim() || text.length > MESSAGE_LIMIT ||
        /\0|[\ud800-\udfff]/u.test(text)) return { error: 'invalid' }
    payload.push(Object.freeze({ role: role === 'assistant' ? 'assistant' : 'user', content: text }))
    length += text.length
  }
  const estimate = previewContext({
    messages: payload.map(({ role, content }) => ({ role, text: content })), budget
  })
  if (length > CONTEXT_LIMIT || estimate.remaining < 0) return { error: 'budget' }
  return Object.freeze({
    port: +port, model, messages: Object.freeze(payload),
    sources: Object.freeze(entries.map(entry => entry.role)), length, tokens: estimate.high
  })
}

export function appendLocalAnswer(chat, text) {
  const next = appendMessage(chat, 'assistant', text)
  if (next.error) return { error: next.error === 'tooLong' ? 'tooLarge' : 'response' }
  next.messages.at(-1).localModel = true
  return next
}

// One instance per mounted chat view. Invalidate synchronously, including
// while awaiting the initial offline check or the native consent dialog.
export function createLocalChatRequest(api, nextId = () => crypto.randomUUID()) {
  let current = null
  return {
    cancel() {
      const ticket = current
      current = null
      if (!ticket?.sent) return
      try {
        Promise.resolve(api.cancelLocalChat(ticket.id)).catch(() => {})
      } catch { /* A disconnected bridge cannot deliver any usable reply. */ }
    },
    async run(turn) {
      if (current) return { error: 'busy' }
      if (!localChatSupported(api) || !turn?.messages) return { error: 'invalid' }
      const ticket = { sent: false }
      current = ticket
      try {
        const offline = await api.getOfflineMode()
        if (current !== ticket) return null
        if (offline !== false) return { error: 'offline' }
        ticket.id = nextId()
        ticket.sent = true
        const result = await api.sendLocalChat({
          requestId: ticket.id, port: turn.port, model: turn.model, messages: turn.messages
        })
        if (current !== ticket) return null
        if (result?.ok !== true) return { error: errors.has(result?.error) ? result.error : 'response' }
        const offlineNow = await api.getOfflineMode()
        if (current !== ticket) return null
        return offlineNow === false ? { text: result.text } : { error: 'offline' }
      } catch {
        return current === ticket ? { error: 'unavailable' } : null
      } finally {
        if (current === ticket) current = null
      }
    }
  }
}
