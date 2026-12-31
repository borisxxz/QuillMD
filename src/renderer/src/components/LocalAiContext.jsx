import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Icon } from './icons.jsx'
import LocalModelChat from './LocalModelChat.jsx'
import { localChatSupported } from '../lib/local-model-chat.js'
import { copyToClipboard } from '../ui.js'
import {
  appendMessage, BUDGETS, CONTEXT_LIMIT, MESSAGE_COUNT, MESSAGE_LIMIT, newLocalContext,
  previewContext, removeMessage, summariseMessages
} from '../lib/local-ai-context.js'
import '../styles/local-ai-context.css'

const inputOptions = { spellCheck: false, autoComplete: 'off', autoCorrect: 'off', autoCapitalize: 'off' }

export default function LocalAiContext({ zh, initial, selection, onSave, onClose, offline, localChatApi }) {
  const t = (cn, en) => zh ? cn : en
  const dialog = useRef(null)
  const list = useRef(null)
  const copyId = useRef(0)
  const [chat, setChat] = useState(() => initial || newLocalContext())
  const [pending, setPending] = useState(selection?.text)
  const [notice, setNotice] = useState(selection?.error)
  const [confirm, setConfirm] = useState(null)
  const [modelOpen, setModelOpen] = useState(false)
  const [locked, setLocked] = useState(false)
  const supported = localChatSupported(localChatApi)
  const { messages, summary, draft, role, budget, notes = '', cutoff = 1, editing = false } = chat
  const preview = useMemo(() => previewContext({ messages, summary, budget }), [messages, summary, budget])
  const over = preview.remaining < 0
  const labels = {
    user: t('我', 'Me'), assistant: t('回复（手动录入）', 'Reply (manual)'),
    selection: t('选区', 'Selection'), summary: t('手写摘要', 'Manual summary')
  }
  const notices = {
    noSelection: t('未读到文字选区。请关闭此窗口并重新选中文字。', 'No selected text. Close this window and select text again.'),
    tooLong: t('单条长度上限为 ', 'Maximum length per entry is ') + MESSAGE_LIMIT + t('，未添加。', '. Entry not added.'),
    full: t('已达到对话容量上限。', 'Reached the chat limit. ') + MESSAGE_COUNT + t(' 条或 ', ' entries or ') + CONTEXT_LIMIT + t(' 个字符。', ' characters.'),
    empty: t('请先输入文字。', 'Enter text first.'),
    invalid: t('文本中含有无法完整复制的字符。', 'This text contains characters that cannot be copied intact.'),
    range: t('请至少保留最后一条消息。', 'Keep at least the latest message.'),
    longSummary: t('摘要未减少预计用量。请缩短摘要或增加整理条数。', 'Shorten the summary or include more entries to save tokens.'),
    copied: t('预览内容已复制。', 'Preview copied.'),
    copyFailed: t('复制失败。请在预览中手动选择并复制。', 'Copy failed. Select and copy the preview manually.')
  }

  useLayoutEffect(() => {
    const node = dialog.current
    node.showModal()
    return () => node.close()
  }, [])
  useLayoutEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight
  }, [messages.length])

  const change = (patch) => {
    copyId.current++
    setConfirm(null)
    if (patch.draft?.length > MESSAGE_LIMIT || patch.notes?.length > MESSAGE_LIMIT) {
      setNotice('tooLong')
      return
    }
    setNotice(null)
    const next = { ...chat, ...patch }
    setChat(next)
    onSave(next)
  }
  const add = (fromSelection) => {
    const next = appendMessage(chat, fromSelection ? 'selection' : role, fromSelection ? pending : draft)
    if (next.error) return setNotice(next.error)
    if (fromSelection) setPending(null)
    change({ messages: next.messages, draft: fromSelection ? draft : '' })
  }
  const applySummary = () => {
    const next = summariseMessages(chat, cutoff, notes)
    if (next.error) return setNotice(next.error)
    change({ summary: next.summary, editing: false, notes: '' })
  }
  const reset = () => {
    setModelOpen(false)
    setLocked(false)
    setPending(null)
    change({ ...newLocalContext(), editing: false, notes: '', cutoff: 1 })
  }
  const copy = async () => {
    if (over || !preview.text) return
    const current = ++copyId.current
    const ok = await copyToClipboard(preview.text, notices.copied)
    if (current === copyId.current) setNotice(ok ? 'copied' : 'copyFailed')
  }
  const confirmButton = (key, action) => confirm === key ? (
    <>
      <button data-ai="confirm" className="lai-danger" onClick={action}>{t('确认删除', 'Confirm removal')}</button>
      <button onClick={() => setConfirm(null)}>{t('取消', 'Cancel')}</button>
    </>
  ) : (
    <button data-ai={key === 'all' ? 'clear' : 'remove'} onClick={() => setConfirm(key)}>
      {key === 'all' ? t('清空对话和草稿', 'Clear chat and drafts') : t('删除', 'Remove')}
    </button>
  )

  return (
    <dialog className="local-ai" ref={dialog} aria-labelledby="lai-title" aria-describedby="lai-privacy"
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onKeyDown={(e) => e.stopPropagation()}>
      <header>
        <div className="lai-row">
          <Icon name="sparkle" size={18} />
          <h2 id="lai-title">{t('AI 对话整理（仅本地）', 'AI chat organizer (local only)')}</h2>
          <button data-ai="close" aria-label={t('关闭', 'Close')} onClick={onClose}><Icon name="close" size={16} /></button>
        </div>
        <p id="lai-privacy">{t('手动整理不发送内容。关闭文档标签后清除对话和草稿。', 'Manual organization sends nothing. Closing this document tab clears the conversation and drafts.')}</p>
      </header>
      <div className="lai-body">
        <fieldset disabled={locked} className="lai-editor" aria-label={t('对话编辑', 'Edit conversation')}>
          <div className="lai-row">
            <h3>{t('对话记录', 'Conversation')} · {messages.length}</h3>
            {!summary && !editing && messages.length > 1 &&
              <button data-ai="summarise" onClick={() => change({ editing: true })}>{t('整理早期消息', 'Summarize earlier entries')}</button>}
            {summary && <button data-ai="restore" onClick={() => change({ summary: null, notes: summary.text })}>{t('恢复原文', 'Restore originals')}</button>}
          </div>
          <div className="lai-list" ref={list}>
            {!messages.length && <p>{t('添加问题、粘贴已有回复，或通过命令面板预览当前选区。加入对话的内容才会出现在预览里。', 'Add a question, paste an existing reply or preview a selection from the command palette. Only added entries appear in the preview.')}</p>}
            {summary && <p>{t('预览已用手写摘要替代前 ', 'A manual summary replaces the first ') + summary.count + t(' 条，原文仍保留在此。', ' entries in the preview. Originals remain here.')}</p>}
            {messages.map((msg, i) => (
              <article className="local-ai-message" key={i}>
                <div className="lai-row">
                  <strong>{i + 1} · {msg.localModel ? t('本机模型回复', 'Local model reply') : labels[msg.role]}</strong>
                  {i < (summary?.count || 0) && <span>{t('已摘要', 'Summarized')}</span>}
                  {!editing && !summary && confirmButton(i, () => change({
                    messages: removeMessage(chat, i).messages, cutoff: 1
                  }))}
                </div>
                <pre>{msg.text}</pre>
              </article>
            ))}
          </div>
          {pending && (
            <div className="lai-selection">
              <strong>{t('选区预览', 'Selected text')}</strong>
              <pre>{pending}</pre>
              <div className="lai-row">
                <button data-ai="selection" onClick={() => add(true)}>{t('将选区加入对话', 'Add selection')}</button>
                <button onClick={() => setPending(null)}>{t('忽略', 'Dismiss')}</button>
              </div>
            </div>
          )}
          {editing ? (
            <>
              <label className="lai-row">{t('摘要覆盖的消息', 'Entries to summarize')}
                <select data-ai="count" value={cutoff} onChange={(e) => change({ cutoff: Number(e.target.value) })}>
                  {messages.slice(1).map((_, i) => <option value={i + 1} key={i}>{t('前 ', 'First ') + (i + 1) + t(' 条', '')}</option>)}
                </select>
              </label>
              <textarea {...inputOptions} data-ai="summary" value={notes} rows={3} aria-label={labels.summary}
                placeholder={t('写下目标、约束和已达成的结论。', 'Summarize goals, constraints and decisions.')}
                onChange={(e) => change({ notes: e.target.value })} />
              <div className="lai-row">
                <button data-ai="apply" className="lai-primary" onClick={applySummary}>{t('应用摘要', 'Apply summary')}</button>
                <button onClick={() => change({ editing: false })}>{t('返回对话', 'Back to chat')}</button>
              </div>
            </>
          ) : (
            <>
              <textarea {...inputOptions} data-ai="draft" value={draft} rows={3}
                aria-label={t('消息草稿', 'Message draft')} placeholder={t('输入问题或粘贴一条回复', 'Enter a question or paste a reply')}
                onChange={(e) => change({ draft: e.target.value })} />
              <div className="lai-row">
                <select data-ai="role" aria-label={t('消息来源', 'Entry role')} value={role} onChange={(e) => change({ role: e.target.value })}>
                  {['user', 'assistant'].map(key => <option key={key} value={key}>{labels[key]}</option>)}
                </select>
                <button className="lai-primary" data-ai="add" onClick={() => add(false)}>{t('加入对话', 'Add entry')}</button>
              </div>
            </>
          )}
        </fieldset>
        {modelOpen && supported ? (
          <LocalModelChat t={t} api={localChatApi} chat={chat} offline={offline !== false}
            onLock={setLocked} onBack={() => setModelOpen(false)}
            onAnswer={messages => change({ messages })} />
        ) : <section>
          <div className="lai-row">
            <h3>{t('复制预览', 'Copy preview')}</h3>
            <label>{t('预算 ', 'Budget ')}
              <select data-ai="budget" value={budget} onChange={(e) => change({ budget: Number(e.target.value) })}>
                {BUDGETS.map(n => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
          </div>
          <div className={over ? 'lai-danger' : ''}>
            <strong>{preview.low}–{preview.high} tokens</strong> · {over ? t('预计超出 ', 'Over by ') : t('预计剩余 ', 'Remaining ')}{Math.abs(preview.remaining)}
            <progress max={budget} value={Math.min(preview.high, budget)} aria-label={t('预计用量', 'Estimated use')} />
          </div>
          <p>{t('按预览文本估算，实际用量取决于模型分词。', 'Estimate based on the preview. Actual token counts vary by model.')}</p>
          <pre data-ai="preview" tabIndex={0}>{preview.text}</pre>
          {over && <p className="lai-danger">{t('请先整理对话或调整预算。预览保留全部内容。', 'Summarize entries or raise the budget. Preview is intact.')}</p>}
          <button data-ai="copy" className="lai-primary" onClick={copy} disabled={over || !preview.text}>
            <Icon name="copy" size={15} />{t('复制预览到剪贴板', 'Copy preview to clipboard')}
          </button>
          {supported && <button data-ai="model-open" onClick={() => {
            setConfirm(null)
            setModelOpen(true)
          }}>{t('本机问答', 'Local model')}</button>}
        </section>}
      </div>
      <footer className="lai-row">
        <span role="status" className={notice === 'copied' ? '' : 'lai-danger'}>{notices[notice]}</span>
        {confirmButton('all', reset)}
      </footer>
    </dialog>
  )
}
