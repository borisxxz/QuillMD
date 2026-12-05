// Floating Footnote Manager drawer for viewing, adding, editing, renumbering,
// and deleting standard Markdown footnotes (`[^label]` / `[^label]: content`).

import { useState } from 'react'

export default function FootnoteDrawer({
  open,
  lang,
  readOnly,
  footnotes = [],
  onClose,
  onAdd,
  onSave,
  onDelete,
  onRenumber
}) {
  const zh = lang === 'zh'
  const [drafts, setDrafts] = useState({})

  if (!open) return null

  const getDraft = (note) => (drafts[note.label] !== undefined ? drafts[note.label] : note.content)

  return (
    <aside className="qm-fn-drawer" aria-label={zh ? '脚注管理' : 'Footnote Manager'}>
      <header className="qm-fn-head">
        <div className="qm-fn-title">
          <span>{zh ? '脚注管理' : 'Footnotes'}</span>
          <span className="qm-fn-badge">{footnotes.length}</span>
        </div>
        <div className="qm-fn-head-actions">
          {!readOnly && footnotes.length > 0 && (
            <button
              type="button"
              className="qm-fn-action"
              title={zh ? '按正文出现顺序重排为 1, 2, 3…' : 'Renumber sequentially (1, 2, 3…)'}
              onClick={() => {
                setDrafts({})
                onRenumber?.()
              }}
            >{zh ? '重编号' : 'Renumber'}</button>
          )}
          {!readOnly && (
            <button type="button" className="qm-fn-action primary" onClick={onAdd}>
              {zh ? '+ 新增' : '+ Add'}
            </button>
          )}
          <button type="button" className="qm-fn-close" onClick={onClose} title={zh ? '关闭' : 'Close'}>✕</button>
        </div>
      </header>

      <div className="qm-fn-body">
        {footnotes.length === 0 ? (
          <div className="qm-fn-empty">
            {zh
              ? '当前文档还没有脚注。点击「+ 新增」或工具栏 [^] 在光标处插入。'
              : 'No footnotes in this document yet. Click "+ Add" or [^] to insert at the caret.'}
          </div>
        ) : (
          footnotes.map((note) => {
            const val = getDraft(note)
            const dirty = val !== note.content
            return (
              <div key={note.label} className={`qm-fn-card${!note.hasDef ? ' is-missing' : ''}`}>
                <div className="qm-fn-card-top">
                  <code className="qm-fn-label">[^{note.label}]</code>
                  <span className="qm-fn-meta">
                    {note.refCount > 0
                      ? (zh ? `引用 ${note.refCount} 次` : `${note.refCount} ref${note.refCount > 1 ? 's' : ''}`)
                      : (zh ? '未引用' : 'Unused')}
                    {!note.hasDef && (zh ? ' · 缺定义' : ' · missing def')}
                  </span>
                  {!readOnly && (
                    <button
                      type="button"
                      className="qm-fn-del"
                      title={zh ? '删除脚注及其引用' : 'Delete footnote and references'}
                      onClick={() => onDelete?.(note.label)}
                    >🗑</button>
                  )}
                </div>
                <textarea
                  className="qm-fn-input"
                  rows={2}
                  readOnly={readOnly}
                  value={val}
                  placeholder={zh ? '输入脚注说明文字…' : 'Enter footnote text…'}
                  onChange={(e) => setDrafts((prev) => ({ ...prev, [note.label]: e.target.value }))}
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && dirty) {
                      e.preventDefault()
                      onSave?.(note.label, val)
                      setDrafts((prev) => { const n = { ...prev }; delete n[note.label]; return n })
                    }
                  }}
                />
                {!readOnly && (dirty || !note.hasDef) && (
                  <div className="qm-fn-card-foot">
                    <button
                      type="button"
                      className="qm-fn-save"
                      onClick={() => {
                        onSave?.(note.label, val)
                        setDrafts((prev) => { const n = { ...prev }; delete n[note.label]; return n })
                      }}
                    >{zh ? '保存脚注' : 'Save'}</button>
                  </div>
                )}
              </div>
            )
          })
        )}
      </div>
    </aside>
  )
}
