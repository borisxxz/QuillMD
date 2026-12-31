import { useLayoutEffect, useRef, useState } from 'react'
import LocalAiContext from '../components/LocalAiContext.jsx'
import { readLocalSelection } from '../lib/local-ai-context.js'
import { localChatSupported } from '../lib/local-model-chat.js'

export function useLocalAiContext(options) {
  const { tabs, tabsRef, home, pickEditableId, outlineId, outlineSourceMode, lang, offlineMode, localChatApi } = options
  const sessions = useRef(new Map())
  const [opened, setOpened] = useState(null)
  const zh = lang === 'zh'
  const id = home ? null : outlineId
  const available = id != null && tabs.some(t => t.id === id && t.kind !== 'settings')
  const visible = available && opened?.id === id && opened.sourceMode === outlineSourceMode

  useLayoutEffect(() => {
    for (const key of sessions.current.keys()) {
      if (!tabs.some(t => t.id === key && t.kind !== 'settings')) sessions.current.delete(key)
    }
    if (opened && !visible) setOpened(null)
  }, [tabs, opened, visible])

  const open = (withSelection) => {
    if (!available || !tabsRef.current.some(t => t.id === id && t.kind !== 'settings')) return
    // Only the second command may look at an editor. Require both pane
    // trackers to agree before even touching its selection.
    const selection = withSelection ? readLocalSelection(pickEditableId(), options) : null
    setOpened({ id, selection, sourceMode: outlineSourceMode })
  }
  const commands = available ? [
    {
      id: 'ai.localContext', icon: 'sparkle', run: () => open(false),
      title: zh ? 'AI 对话整理（仅本地）' : 'AI chat organizer (local only)',
      hint: localChatSupported(localChatApi)
        ? (zh ? '本机问答 · 手写摘要 · Token 估算' : 'Local model · Manual summary · Token estimate')
        : (zh ? '手写摘要 · Token 估算' : 'Manual summary · Token estimate')
    },
    {
      id: 'ai.localSelection', icon: 'sparkle', run: () => open(true),
      title: zh ? 'AI · 用当前选区整理对话（仅本地）' : 'AI chat with selection (local only)',
      hint: zh ? '预览选区' : 'Preview selection'
    }
  ] : []
  const panel = visible && (
    <LocalAiContext
      key={id}
      zh={zh}
      initial={sessions.current.get(id)}
      selection={opened.selection}
      offline={offlineMode !== false}
      localChatApi={localChatApi}
      onSave={(value) => sessions.current.set(id, value)}
      onClose={() => setOpened(null)}
    />
  )
  return { commands, panel }
}
