import assert from 'node:assert/strict'
import { appendMessage, newLocalContext, summariseMessages } from '../src/renderer/src/lib/local-ai-context.js'
import { appendLocalAnswer, createLocalChatRequest, localChatSupported, prepareLocalTurn } from '../src/renderer/src/lib/local-model-chat.js'

const config = { port: '11434', model: 'local/synthetic-model:1.0' }
const fresh = { ...newLocalContext(), draft: 'unadded', notes: 'unused notes', path: 'never include path' }
const first = appendMessage(fresh, 'user', 'A long earlier question.'.repeat(20))
const second = appendMessage(first, 'assistant', 'manual reply')
const selected = appendMessage(second, 'selection', 'explicitly added selection')
const full = appendMessage(selected, 'user', 'question')
const chat = summariseMessages(full, 1, 'short')
const only = prepareLocalTurn(chat, config)
const history = prepareLocalTurn(chat, { ...config, history: true })
assert.deepEqual(only.messages, [{ role: 'user', content: 'question' }])
assert.deepEqual(history.messages, [
  { role: 'user', content: 'short' },
  { role: 'assistant', content: 'manual reply' },
  { role: 'user', content: 'explicitly added selection' },
  { role: 'user', content: 'question' }
])
assert.equal(only.port, 11434)
assert.equal(history.length, history.messages.reduce((n, entry) => n + entry.content.length, 0))
assert.throws(() => { history.messages[0].content = 'different' }, TypeError)
assert.throws(() => { history.port = 5555 }, TypeError)
assert.equal(prepareLocalTurn(full, { ...config, history: 'true' }).messages.length, 1)
for (const invalid of [fresh, second, selected, { ...chat, editing: true }]) {
  assert.equal(prepareLocalTurn(invalid, config).error, 'question')
}
for (const port of ['0', '00080', '1023', '65536', '8000 ', '1e4', '+1234', 'localhost:1234', 8080]) {
  assert.equal(prepareLocalTurn(chat, { ...config, port }).error, 'port')
}
for (const port of ['1024', '65535']) {
  assert.equal(prepareLocalTurn(chat, { ...config, port }).port, Number(port))
}
for (const model of ['', ' ', 'a b', 'a\tb', 'foo\nbar', '-a', 'http://127.0.0.1', 'a'.repeat(129), {}, 'a?b']) {
  assert.equal(prepareLocalTurn(chat, { ...config, model }).error, 'model')
}
const tooMany = Array.from({ length: 64 }).reduce(c => appendMessage(c, 'user', 'x'), fresh)
assert.equal(prepareLocalTurn(tooMany, config).error, 'space')
const tooLong = Array.from({ length: 3 }).reduce(c => appendMessage(c, 'user', 'x'.repeat(48000)), fresh)
assert.equal(prepareLocalTurn(tooLong, config).error, 'space')
assert.equal(prepareLocalTurn(appendMessage(fresh, 'user', '字'.repeat(8200)), config).error, 'budget')
assert.equal(prepareLocalTurn({ ...chat, summary: null, messages: full.messages.slice(1) }, { ...config, history: true }).error, 'first')
assert.equal(appendLocalAnswer(chat, 'x'.repeat(60001)).error, 'tooLarge')
for (const bad of [null, '  ', 'bad\0text', '\ud834', { content: 'x' }]) {
  assert.equal(appendLocalAnswer(chat, bad).error, 'response')
}
const answer = appendLocalAnswer(chat, '<img src="about:blank">')
assert.equal(answer.messages.at(-1).localModel, true)
assert.equal(answer.draft, chat.draft)
assert.equal(answer.summary, chat.summary)
assert.equal(chat.messages.length, 4)

// IPC stand-in only. No HTTP, global bridge or user data.
const deferred = () => {
  let resolve
  const promise = new Promise(done => { resolve = done })
  return { promise, resolve }
}
const sent = []
const cancelled = []
let offline = false
let id = 0
const api = {
  getOfflineMode: async () => offline,
  sendLocalChat(payload) {
    const pending = deferred()
    sent.push({ payload, pending })
    return pending.promise
  },
  cancelLocalChat(requestId) { cancelled.push(requestId) }
}
assert.equal(localChatSupported(null), false)
assert.equal(localChatSupported(api), true)
const request = createLocalChatRequest(api, () => 'local-test-' + (++id))
for (const value of [true, undefined, 'false', null]) {
  offline = value
  assert.equal((await request.run(only)).error, 'offline')
}
offline = false
const interrupted = request.run(only)
request.cancel()
assert.equal(await interrupted, null)
assert.equal(sent.length, 0)
assert.deepEqual(cancelled, [])
const previous = request.run(history)
await Promise.resolve()
assert.deepEqual(sent[0].payload, {
  requestId: 'local-test-1', port: 11434, model: config.model, messages: history.messages
})
assert.equal((await request.run(only)).error, 'busy')
request.cancel()
assert.deepEqual(cancelled, ['local-test-1'])
const next = request.run(only)
await Promise.resolve()
sent[0].pending.resolve({ ok: true, text: 'late synthetic reply' })
assert.equal(await previous, null)
assert.equal((await request.run(only)).error, 'busy')
sent[1].pending.resolve({ ok: true, text: 'fresh reply' })
assert.deepEqual(await next, { text: 'fresh reply' })
const interruptedAfterReply = request.run(only)
await Promise.resolve()
offline = true
sent.at(-1).pending.resolve({ ok: true, text: 'offline late' })
assert.equal((await interruptedAfterReply).error, 'offline')
offline = false
for (const error of ['declined', 'cancelled', 'timeout', 'service detail should be suppressed']) {
  const attempt = request.run(only)
  await Promise.resolve()
  sent.at(-1).pending.resolve({ ok: false, error })
  assert.deepEqual(await attempt, { error: error.startsWith('service') ? 'response' : error })
}
api.sendLocalChat = async () => { throw new Error('synthetic detail') }
assert.deepEqual(await request.run(only), { error: 'unavailable' })
console.log('PASS local model mock: scope, frozen messages, limits, offline, cancel, stale replies, duplicates and safe errors')
