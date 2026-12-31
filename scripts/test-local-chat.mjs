// Use only loopback servers created in this process. No real model, app
// profile, proxy or credentials are required by these tests.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { registerLocalChatIpc } from '../src/main/local-chat.js'
import { isOffline, onOfflineEnabled, setOfflineMode } from '../src/main/offline.js'

const host = '127.0.0.1'
const ok = { ok: true, text: '合成答复 😊 <b>literal</b>' }
const answer = { choices: [{ message: { role: 'assistant', content: ok.text } }] }
const denied = (error) => ({ ok: false, error })

async function listen(t, respond) {
  const server = createServer(respond)
  server.listen(0, host)
  await once(server, 'listening')
  t.after(() => {
    server.close()
    server.closeAllConnections()
  })
  return server.address().port
}

function fixture(t, options = {}) {
  const handlers = new Map()
  const frame = {}
  const sender = { mainFrame: frame, isDestroyed: () => false }
  const main = { sender, senderFrame: frame }
  const win = { webContents: sender, isDestroyed: () => false }
  const prompts = []
  const dialog = {
    async showMessageBox(parent, args) {
      assert.equal(parent, win)
      prompts.push(args)
      return { response: 1 }
    }
  }
  const ipc = registerLocalChatIpc({
    ipcMain: { handle: (name, fn) => handlers.set(name, fn) },
    isMainFrame: (e) => e.sender === sender && e.senderFrame === sender.mainFrame,
    getMainWindow: () => win,
    dialog,
    isOffline,
    onOfflineEnabled: (fn) => { t.after(onOfflineEnabled(fn)) },
    ...options
  })
  t.after(() => {
    ipc.cancelAll()
    setOfflineMode(false)
  })
  return {
    ipc, dialog, main, prompts,
    send: (payload, event = main) => handlers.get('local-chat:send')(event, payload),
    cancel: (id, event = main) => handlers.get('local-chat:cancel')(event, id)
  }
}

const question = (port) => ({
  requestId: 'fixture-0001', model: 'sample/model:local.1', port,
  messages: [{ role: 'user', content: 'synthetic question 你好' }]
})

test('the confirmed snapshot is the entire wire request and receives a plain answer', async (t) => {
  const calls = []
  const port = await listen(t, async (req, res) => {
    const parts = []
    for await (const part of req) parts.push(part)
    calls.push({ headers: req.headers, url: req.url, method: req.method, body: Buffer.concat(parts) })
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
    const bytes = Buffer.from(JSON.stringify(answer))
    res.write(bytes.subarray(0, 60))
    res.end(bytes.subarray(60))
  })
  const { send, prompts } = fixture(t)
  const payload = question(port)
  const expected = structuredClone(payload)
  const pending = send(payload)
  payload.messages[0].content = 'not approved'
  payload.port = 0
  assert.deepEqual(await pending, ok)
  assert.equal(prompts.length, 1)
  const prompt = prompts[0]
  assert.equal(prompt.defaultId, 0)
  assert.equal(prompt.cancelId, 0)
  assert.ok(prompt.detail.includes('http://' + host + ':' + port + '/v1/chat/completions'))
  assert.ok(prompt.detail.includes(expected.model))
  assert.equal(calls.length, 1)
  const { headers, url, method, body } = calls[0]
  assert.equal(method, 'POST')
  assert.equal(url, '/v1/chat/completions')
  assert.equal(headers.host, host + ':' + port)
  assert.equal(headers['content-type'], 'application/json')
  assert.equal(Number(headers['content-length']), body.length)
  assert.deepEqual(Object.keys(headers).sort(), ['accept', 'connection', 'content-length', 'content-type', 'host'])
  assert.deepEqual(JSON.parse(body.toString()), { model: expected.model, messages: expected.messages, stream: false })
})

test('no connection before confirmation, from other frames, after navigation, or in strict offline mode', async (t) => {
  let requests = 0
  const { send, main, dialog, prompts, cancel, ipc } = fixture(t, {
    request() { requests++; throw new Error('unexpected request') }
  })
  const payload = question(12345)
  const other = { ...main, senderFrame: {} }
  assert.deepEqual(await send(payload, other), denied('forbidden'))
  assert.deepEqual(await send(payload, { ...main, sender: { ...main.sender } }), denied('forbidden'))
  setOfflineMode(true)
  assert.deepEqual(await send(payload), denied('offline'))
  setOfflineMode(false)
  assert.equal(prompts.length, 0)
  dialog.showMessageBox = async () => ({ response: 0 })
  assert.deepEqual(await send(payload), denied('declined'))
  for (const reason of ['offline', 'cancelled', 'close', 'newFrame']) {
    let reply
    dialog.showMessageBox = () => new Promise(resolve => { reply = resolve })
    const pending = send(payload)
    assert.deepEqual(await send(payload), denied('busy'))
    assert.equal(cancel(payload.requestId, other).ok, false)
    assert.equal(cancel('another-id').ok, false)
    if (reason === 'offline') {
      setOfflineMode(true)
      setOfflineMode(false)
    } else if (reason === 'close') ipc.cancelAll()
    else if (reason === 'newFrame') main.sender.mainFrame = {}
    else assert.equal(cancel(payload.requestId).ok, true)
    reply({ response: 1 })
    assert.deepEqual(await pending, denied(reason === 'offline' ? reason : 'cancelled'))
    main.sender.mainFrame = main.senderFrame
  }
  assert.equal(requests, 0)
})

test('reject arbitrary destinations, credentials, attachments, hidden fields and malformed data', async (t) => {
  const { send, prompts } = fixture(t, { request: () => assert.fail('invalid input reached transport') })
  const base = question(12345)
  const user = base.messages[0]
  const errors = [
    { url: 'http://example.invalid/' }, { apiKey: 'unused' }, { headers: {} }, { stream: true },
    { requestId: '' }, { requestId: 'invalid\nrequest' },
    ...[0, 80, 65536, 1234.5, '12345', NaN, Infinity, {}].map(port => ({ port })),
    ...['', 'http://example.invalid', 'bad\nid', 'token@host', 'x'.repeat(129)].map(model => ({ model })),
    ...[[], Array(64).fill(user), [null], [{ ...user, role: 'system' }], [{ ...user, role: 'assistant' }],
      [{ ...user, attachments: ['x'] }], [{ ...user, content: '\0' }], [{ ...user, content: '\ud800' }],
      [{ ...user, content: '  ' }], [{ ...user, content: 'a'.repeat(60001) }],
      Array(4).fill({ ...user, content: 'a'.repeat(60000) })].map(messages => ({ messages }))
  ]
  for (const item of errors) assert.deepEqual(await send({ ...base, ...item }), denied('invalid'))
  assert.equal(prompts.length, 0)
})

test('no redirect, error detail, malformed reply, wrong content type or unbounded response', async (t) => {
  let count = 0
  const target = await listen(t, (req, res) => { count++; res.end() })
  let current
  const calls = []
  const port = await listen(t, (req, res) => {
    calls.push(req.url)
    req.resume()
    const [status, type, data, headers = {}] = current
    res.writeHead(status, { 'Content-Type': type, ...headers })
    res.end(data)
  })
  const json = 'application/json'
  const { send } = fixture(t)
  const redirect = 'http://' + host + ':' + target + '/unexpected'
  const bodies = [
    [307, json, 'private', 'http', { Location: redirect }],
    [403, json, 'private', 'http'],
    [200, 'text/html', JSON.stringify(answer), 'response'],
    [200, json, Buffer.from([255, 255]), 'response'],
    [200, json, 'private', 'response'],
    [200, json, '{"choices":[]}', 'response'],
    [200, json, JSON.stringify({ choices: [{ message: { role: 'tool', content: 'private' } }] }), 'response'],
    [200, json, JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'x'.repeat(60001) } }] }), 'tooLarge'],
    [200, json, 'x'.repeat(1024 * 1024 + 1), 'tooLarge'],
    [200, json, '', 'tooLarge', { 'Content-Length': 2 * 1024 * 1024 }]
  ]
  for (const [status, type, data, expected, headers] of bodies) {
    current = [status, type, data, headers]
    assert.deepEqual(await send(question(port)), denied(expected))
  }
  assert.equal(count, 0)
  assert.equal(calls.length, bodies.length)
})

test('cancel, strict offline and deadline close stalled response streams without stale replies', { timeout: 8000 }, async (t) => {
  const responses = []
  let waiting
  const port = await listen(t, (req, res) => {
    req.resume()
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.write('{"choices":[')
    responses.push(once(res, 'close'))
    waiting()
  })
  const payload = question(port)
  const a = fixture(t)
  for (const reason of ['cancelled', 'offline']) {
    const started = new Promise(resolve => { waiting = resolve })
    const pending = a.send(payload)
    await started
    assert.deepEqual(await a.send(payload), denied('busy'))
    if (reason === 'cancelled') a.cancel(payload.requestId)
    else setOfflineMode(true)
    assert.deepEqual(await pending, denied(reason))
    await responses.at(-1)
    setOfflineMode(false)
  }
  const b = fixture(t, { timeoutMs: 100 })
  assert.deepEqual(await b.send(payload), denied('timeout'))
  await Promise.all(responses)
})
