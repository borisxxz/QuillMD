// Local scratchpad only. These plain-text labels are for the clipboard, never
// sent as messages to a provider or applied as edits to a document.
export const MESSAGE_LIMIT = 60000
export const CONTEXT_LIMIT = 200000
export const MESSAGE_COUNT = 64
export const BUDGETS = [4096, 8192, 16384, 32768, 65536, 131072]

export function newLocalContext() {
  return { messages: [], summary: null, draft: '', role: 'user', budget: BUDGETS[1] }
}

// Same rough range as HorseMD. Include every label and separator in the
// exported text. Exact tokenization depends on the destination model.
// https://github.com/BND-1/horseMD/blob/3e797a544bc32d32083139957f35464deb1e3fee/src/shared/ai/tokens.js
export function estimateTokens(text) {
  let wide = 0
  for (const ch of text) {
    if (/[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]/.test(ch)) wide++
  }
  const other = text.length - wide
  return { low: Math.ceil(wide * 0.5 + other * 0.2), high: Math.ceil(wide + other * 0.35) }
}

export function previewContext({ messages, summary, budget }) {
  const entries = summary ? [summary, ...messages.slice(summary.count)] : messages
  const text = entries.map(({ role, text }) => '[' + role + ']\n' + text).join('\n\n')
  const { low, high } = estimateTokens(text)
  return { text, low, high, remaining: budget - high }
}

function validateText(text) {
  if (typeof text !== 'string' || !text.trim()) return 'empty'
  if (text.length > MESSAGE_LIMIT) return 'tooLong'
  // Clipboard text cannot safely round-trip NUL or isolated surrogate halves.
  if (/\0|[\ud800-\udfff]/u.test(text)) return 'invalid'
}

export function appendMessage(context, role, text) {
  const error = validateText(text)
  if (error) return { error }
  if (!['user', 'assistant', 'selection'].includes(role)) return { error: 'invalid' }
  if (context.messages.length >= MESSAGE_COUNT ||
      context.messages.reduce((size, m) => size + m.text.length, text.length) > CONTEXT_LIMIT) {
    return { error: 'full' }
  }
  return { ...context, messages: [...context.messages, { role, text }] }
}

export function summariseMessages(context, count, text) {
  const error = validateText(text)
  if (error) return { error }
  if (!Number.isInteger(count) || count < 1 || count >= context.messages.length) return { error: 'range' }
  const original = { ...context, summary: null }
  const next = { ...context, summary: { count, role: 'summary', text } }
  if (previewContext(next).high >= previewContext(original).high) return { error: 'longSummary' }
  // Keep the original prefix intact, including after more messages are added.
  return next
}

export function removeMessage(context, index) {
  if (context.summary || !Number.isInteger(index) || !context.messages[index]) return context
  return { ...context, messages: context.messages.filter((_, i) => i !== index) }
}

// Resolve only the requested pane. A stale/empty selection is never a request
// for another pane, a whole document, an attachment or a clipboard read.
export function readLocalSelection(id, { outlineId, outlineSourceMode, sourceTextareas, editorApis }) {
  if (id == null || id !== outlineId) return { error: 'noSelection' }
  try {
    const source = outlineSourceMode ? sourceTextareas.current[id] : null
    const state = outlineSourceMode ? null : editorApis.current[id]?.getView?.()?.state
    const from = source ? source.selectionStart : state?.selection.from
    const to = source ? source.selectionEnd : state?.selection.to
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to <= from || state?.selection.empty) {
      return { error: 'noSelection' }
    }
    if (to - from > MESSAGE_LIMIT) return { error: 'tooLong' }
    const text = source ? source.value.slice(from, to) : state.doc.textBetween(from, to, '\n')
    const error = validateText(text)
    return error ? { error: error === 'empty' ? 'noSelection' : error } : { text }
  } catch {
    return { error: 'noSelection' }
  }
}
