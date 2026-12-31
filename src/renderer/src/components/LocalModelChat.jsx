import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { appendLocalAnswer, createLocalChatRequest, prepareLocalTurn } from '../lib/local-model-chat.js'

const inputProps = { spellCheck: false, autoComplete: 'off', autoCapitalize: 'off', autoCorrect: 'off' }

export default function LocalModelChat({ t, api, chat, offline, onLock, onAnswer, onBack }) {
  const [port, setPort] = useState('')
  const [model, setModel] = useState('')
  const [history, setHistory] = useState(false)
  const [turn, setTurn] = useState(null)
  const [status, setStatus] = useState(null)
  const request = useMemo(() => createLocalChatRequest(api), [api])
  const active = useRef(null)
  const review = useRef(null)
  const reviewedChat = useRef(null)
  const sending = status === 'sending'
  const messages = {
    port: t('请输入 1024 至 65535 的端口号。', 'Enter a port from 1024 to 65535.'),
    model: t('请填写模型 ID，最长 128 个字符。不要输入网址或密钥。', 'Enter a model ID up to 128 characters. Do not enter a URL or key.'),
    question: t('请结束摘要编辑，并以“我”的身份加入本轮问题。', 'Finish editing the summary and add your question as “Me”.'),
    first: t('历史首条是回复。请取消带上历史，或整理早期消息。', 'History starts with a reply. Omit history or summarize earlier entries.'),
    space: t('请先删减记录，为回答留出一条消息和 60,000 个字符的空间。', 'Remove entries to leave room for one reply of up to 60,000 characters.'),
    budget: t('本轮超出预算。请减少历史内容，或返回复制预览调整预算。', 'Over budget. Reduce history or adjust the budget in the copy preview.'),
    invalid: t('请检查端口、模型 ID 和消息内容。', 'Check the port, model ID and messages.'),
    offline: t('离线模式或状态未确认，已停用本机问答。仍可手动整理。', 'Offline or status unknown. Manual organization remains available.'),
    busy: t('已有问答正在进行，请稍后再试。', 'Another request is in progress. Try again later.'),
    declined: t('未确认，本轮未发送。', 'Confirmation declined. Nothing sent.'),
    cancelled: t('已停止等待，迟到的回复将被忽略。', 'Stopped waiting. Late replies will be ignored.'),
    forbidden: t('当前窗口无权发起问答。', 'This window cannot send requests.'),
    timeout: t('等待超时，请检查本机服务。', 'Timed out. Check your local service.'),
    unavailable: t('无法连接，请检查本机服务和端口。', 'Connection failed. Check your local service and port.'),
    http: t('服务返回错误，请检查接口和模型 ID。', 'Service error. Check the endpoint and model ID.'),
    response: t('未收到有效的纯文本回答。', 'No valid plain-text answer received.'),
    tooLarge: t('回答过长，未加入对话。', 'Answer too long to add.'),
    sending: t('等待系统确认或本机回答…', 'Waiting for confirmation or local reply…'),
    received: t('回答已加入对话，可继续添加新问题。', 'Reply added. Add another question to continue.')
  }
  const end = (result) => {
    active.current = null
    reviewedChat.current = null
    request.cancel()
    setTurn(null)
    setHistory(false)
    setStatus(result)
    onLock(false)
  }

  useLayoutEffect(() => {
    if (offline) end('offline')
    else setStatus(value => value === 'offline' ? null : value)
    const stop = api.onOfflineChanged?.(value => {
      if (value !== false) end('offline')
    })
    return () => {
      active.current = null
      request.cancel()
      stop?.()
    }
  }, [api, request, offline])

  useLayoutEffect(() => {
    if (!turn) return
    if (chat !== reviewedChat.current) end('cancelled')
    else review.current?.focus()
  }, [turn, chat])

  const prepare = () => {
    if (offline || turn || active.current) return
    const next = prepareLocalTurn(chat, { port, model, history })
    if (next.error) return setStatus(next.error)
    setStatus(null)
    reviewedChat.current = chat
    setTurn(next)
    onLock(true)
  }
  const send = async () => {
    if (offline || !turn || active.current || chat !== reviewedChat.current) return
    active.current = turn
    setStatus('sending')
    const result = await request.run(turn)
    if (!result || active.current !== turn) return
    if (result.error) return end(result.error)
    const next = appendLocalAnswer(chat, result.text)
    if (next.error) return end(next.error)
    end('received')
    onAnswer(next.messages)
  }
  const notice = offline ? 'offline' : status
  return (
    <section className="lai-model" aria-labelledby="lai-model-title">
      <div className="lai-row">
        <h3 id="lai-model-title">{turn ? t('核对本轮问答', 'Review this turn') : t('本机问答', 'Local model')}</h3>
        {!sending && <button data-ai="model-back" onClick={() => turn ? end(null) : onBack()}>
          {turn ? t('返回修改', 'Edit') : t('返回复制预览', 'Copy preview')}
        </button>}
      </div>
      <p>{t('仅连接此设备上的兼容服务。服务本身可能保存或转发内容，请先确认可信。', 'Connects only to a compatible service on this device. Use a trusted service. It could store or forward messages.')}</p>
      {turn ? (
        <>
          <div className="lai-endpoint">
            <code>{'http://127.0.0.1:' + turn.port + '/v1/chat/completions'}</code>
            <strong>{turn.model}</strong>
            <p>{turn.messages.length}{t(' 条 · ', ' messages · ')}{turn.length}{t(' 字符 · 约 ', ' characters · ≈ ')}{turn.tokens} tokens</p>
          </div>
          <div className="lai-list" data-ai="model-preview" ref={review} tabIndex={0}
            role="region" aria-label={t('本轮发送的全部消息', 'All messages for this turn')}>
            {turn.messages.map((entry, index) => (
              <article data-ai="model-entry" data-role={entry.role} key={index}>
                <strong>{index + 1} · {entry.role}
                  {turn.sources[index] === 'selection' && t(' · 已加入的选区', ' · Added selection')}
                  {turn.sources[index] === 'summary' && t(' · 手写摘要', ' · Manual summary')}
                </strong>
                <pre>{entry.content}</pre>
              </article>
            ))}
          </div>
          <p>{t('只发送以上消息，仍需在系统对话框中确认。', 'Only the messages above will be sent, after system confirmation.')}</p>
          {sending
            ? <button data-ai="model-cancel" onClick={() => end('cancelled')}>{t('取消本轮', 'Cancel request')}</button>
            : <button data-ai="model-send" className="lai-primary" disabled={offline} onClick={send}>{t('确认本轮并继续', 'Continue to confirmation')}</button>}
        </>
      ) : (
        <>
          <div className="lai-address">
            <label>{t('本机端口', 'Local port')}
              <input {...inputProps} data-ai="model-port" type="text" inputMode="numeric" value={port}
                onChange={e => {
                  setPort(e.target.value)
                  setStatus(null)
                }} />
            </label>
            <label>{t('模型 ID', 'Model ID')}
              <input {...inputProps} data-ai="model-name" type="text" value={model}
                onChange={e => {
                  setModel(e.target.value)
                  setStatus(null)
                }} />
            </label>
          </div>
          <p>{t('请填本机服务提供的模型 ID。无需密钥，请勿输入密码或令牌。', 'Use the model ID from your service. Do not enter a password or token.')}</p>
          <label className="lai-row">
            <input data-ai="model-history" type="checkbox" checked={history}
              onChange={e => {
                setHistory(e.target.checked)
                setStatus(null)
              }} />
            {t('本轮带上已加入的历史、选区和摘要', 'Include added history, selections and summary this turn')}
          </label>
          <p>{t('默认只发最后一条已加入的问题。草稿不发送。摘要会替代已整理的消息。', 'By default only the last added question is sent. Drafts stay here. A summary replaces earlier entries.')}</p>
          <button data-ai="model-review" className="lai-primary" disabled={offline} onClick={prepare}>{t('预览本轮内容', 'Preview this turn')}</button>
        </>
      )}
      <p data-ai="model-status" role="status" className={notice && !['received', 'sending', 'cancelled', 'declined'].includes(notice) ? 'lai-danger' : ''}>
        {messages[notice]}
      </p>
    </section>
  )
}
