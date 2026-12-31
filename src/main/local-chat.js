// This transport accepts a port, never a URL. The native prompt and the HTTP
// body use the same private snapshot. No discovery, credentials or retries.
import { request as httpRequest } from 'node:http'

const HOST = '127.0.0.1'
const PATH = '/v1/chat/completions'
const MAX_BYTES = 1024 * 1024
const MAX_TEXT = 60000
const fail = (error) => ({ ok: false, error })
const only = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key))
const validText = (s) => typeof s === 'string' && s.length <= MAX_TEXT && s.trim() && !/[\0\ud800-\udfff]/u.test(s)
const validId = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(id)

function snapshot(payload) {
  if (!only(payload, ['requestId', 'port', 'model', 'messages'])) return null
  const { requestId, port, model, messages } = payload
  if (!validId(requestId) || !Number.isInteger(port) || port < 1024 || port > 65535) return null
  if (typeof model !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/.test(model) || model.includes('://')) return null
  if (!Array.isArray(messages) || messages.length < 1 || messages.length > 63) return null
  const items = []
  let size = 0
  for (const item of messages) {
    if (!only(item, ['role', 'content'])) return null
    const { role, content } = item
    if ((role !== 'user' && role !== 'assistant') || !validText(content)) return null
    size += content.length
    if (size > 200000) return null
    items.push({ role, content })
  }
  if (items[0].role !== 'user' || items.at(-1).role !== 'user') return null
  const body = JSON.stringify({ model, messages: items, stream: false })
  if (Buffer.byteLength(body) > MAX_BYTES) return null
  return { requestId, port, model, count: items.length, size, body }
}

function confirmation({ port, model, count, size }, signal, locale) {
  const zh = String(locale).toLowerCase().startsWith('zh')
  const endpoint = 'http://' + HOST + ':' + port + PATH
  return {
    type: 'question', title: 'QuillMD', defaultId: 0, cancelId: 0, noLink: true, signal,
    buttons: zh ? ['取消', '发送'] : ['Cancel', 'Send'],
    message: zh ? '发送预览中的文字给本机模型？' : 'Send the previewed text to a local model?',
    detail: [
      endpoint,
      zh ? '模型：' + model : 'Model: ' + model,
      zh ? count + ' 条消息，共 ' + size + ' 个 UTF-16 码元' : count + ' messages, ' + size + ' UTF-16 code units',
      '',
      zh
        ? '请确认该端口上运行的是你信任的模型服务。QuillMD 只连接本机，服务本身可能记录或向外转发内容。'
        : 'Check that you trust the service listening on this port. QuillMD connects only to this computer. The service itself may record or forward your text.'
    ].join('\n')
  }
}

function parseReply(chunks) {
  try {
    const parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)))
    const message = Array.isArray(parsed?.choices) && parsed.choices[0]?.message
    if (message?.role !== 'assistant' || typeof message.content !== 'string') return fail('response')
    if (message.content.length > MAX_TEXT) return fail('tooLarge')
    if (!validText(message.content)) return fail('response')
    return { ok: true, text: message.content }
  } catch {
    return fail('response')
  }
}

// An isolated one-shot Node HTTP connection bypasses the app's proxy session,
// cookies and redirect handling. The overall deadline also covers slow chunks.
function post(snapshot, signal, request, timeoutMs) {
  return new Promise((resolve) => {
    let req
    let settled = false
    const finish = (result) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
      resolve(result)
      if (!result.ok) req?.destroy()
    }
    const cancel = () => finish(fail('cancelled'))
    const failed = () => finish(fail('unavailable'))
    const timer = setTimeout(() => finish(fail('timeout')), timeoutMs)
    if (signal.aborted) return cancel()
    signal.addEventListener('abort', cancel, { once: true })
    try {
      const body = Buffer.from(snapshot.body)
      req = request({
        hostname: HOST, port: snapshot.port, family: 4, method: 'POST', path: PATH,
        agent: false, maxHeaderSize: 16384,
        headers: {
          Accept: 'application/json', 'Content-Type': 'application/json',
          'Content-Length': body.length, Connection: 'close'
        }
      }, (res) => {
        res.once('error', failed)
        res.once('close', failed)
        if (settled) return res.destroy()
        if (res.statusCode !== 200) return finish(fail('http'))
        const type = res.headers['content-type'] || ''
        const encoding = res.headers['content-encoding'] || 'identity'
        if (!/^application\/json(?:\s*;|$)/i.test(type) || encoding.toLowerCase() !== 'identity') return finish(fail('response'))
        if (Number(res.headers['content-length']) > MAX_BYTES) return finish(fail('tooLarge'))
        let size = 0
        const chunks = []
        res.on('data', (part) => {
          if (settled) return
          size += part.length
          if (size > MAX_BYTES) return finish(fail('tooLarge'))
          chunks.push(part)
        })
        res.once('end', () => {
          if (!settled) finish(res.complete ? parseReply(chunks) : fail('response'))
        })
      })
      req.once('error', failed)
      req.once('close', failed)
      req.once('upgrade', (_res, socket) => {
        socket.destroy()
        finish(fail('response'))
      })
      req.end(body)
    } catch {
      failed()
    }
  })
}

export function registerLocalChatIpc({
  ipcMain, isMainFrame, getMainWindow, dialog, isOffline, onOfflineEnabled,
  locale = () => 'zh', request = httpRequest, timeoutMs = 120000
}) {
  let active = null
  const trusted = (event, win, frame) => {
    try {
      return win && win === getMainWindow() && !win.isDestroyed() && event.sender === win.webContents &&
        !event.sender.isDestroyed() && frame && frame === event.sender.mainFrame && isMainFrame(event)
    } catch {
      return false
    }
  }
  const stop = (error) => {
    const job = active
    if (!job) return
    active = null
    job.error = error
    job.controller.abort()
    job.finish()
  }
  onOfflineEnabled(() => stop('offline'))
  ipcMain.handle('local-chat:cancel', (event, id) => {
    if (!active || active.id !== id || !trusted(event, active.win, active.frame)) return { ok: false }
    stop('cancelled')
    return { ok: true }
  })
  ipcMain.handle('local-chat:send', async (event, payload) => {
    const win = getMainWindow()
    const frame = event.senderFrame
    if (!trusted(event, win, frame)) return fail('forbidden')
    if (isOffline()) return fail('offline')
    if (active) return fail('busy')
    const data = snapshot(payload)
    if (!data) return fail('invalid')
    const controller = new AbortController()
    const job = { id: data.requestId, controller, win, frame }
    const cancelled = new Promise((resolve) => { job.finish = resolve })
    active = job
    const blocked = () => {
      if (job.error) return fail(job.error)
      if (active !== job || !trusted(event, win, frame)) return fail('cancelled')
      if (isOffline()) return fail('offline')
      return null
    }
    try {
      const options = confirmation(data, controller.signal, locale())
      const answer = await Promise.race([dialog.showMessageBox(win, options), cancelled])
      const denied = blocked()
      if (denied) return denied
      if (answer?.response !== 1) return fail('declined')
      const reply = await post(data, controller.signal, request, timeoutMs)
      return blocked() || reply
    } catch {
      return blocked() || fail('unavailable')
    } finally {
      if (active === job) active = null
    }
  })
  return { cancelAll: () => stop('cancelled') }
}
