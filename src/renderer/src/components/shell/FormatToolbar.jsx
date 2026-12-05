// Toggleable Word-style formatting ribbon placed above the editor area.
// Supports both WYSIWYG (via active editorApi) and Source mode (direct textarea
// wrapping/insertion). Popovers use fixed positioning so horizontal toolbar
// scrolling never clips menus on narrow windows.

import { useEffect, useRef, useState } from 'react'
import { HIGHLIGHT_COLORS } from '../editor-highlight.js'
import { INLINE_FONT_FAMILIES, INLINE_FONT_SIZES, TEXT_COLORS } from '../../lib/inline-style.js'
import { PAGE_BREAK_HTML, TOC_COMMENT_HTML } from '../../lib/block-layout.js'

const HL_SWATCH_CSS = {
  yellow: '#fde047',
  green: '#86efac',
  blue: '#93c5fd',
  pink: '#f9a8d4',
  purple: '#d8b4fe',
  orange: '#fdba74',
  red: '#fca5a5',
  gray: '#cbd5e1'
}

const HL_LABELS = {
  yellow: ['明黄', 'Yellow'],
  green: ['嫩绿', 'Green'],
  blue: ['天蓝', 'Blue'],
  pink: ['樱粉', 'Pink'],
  purple: ['淡紫', 'Purple'],
  orange: ['浅橙', 'Orange'],
  red: ['浅红', 'Red'],
  gray: ['浅灰', 'Gray']
}

const BLOCK_OPTIONS = [
  { id: 'paragraph', zh: '正文', en: 'Normal' },
  { id: 'h1', zh: '标题 1', en: 'Heading 1' },
  { id: 'h2', zh: '标题 2', en: 'Heading 2' },
  { id: 'h3', zh: '标题 3', en: 'Heading 3' },
  { id: 'h4', zh: '标题 4', en: 'Heading 4' },
  { id: 'h5', zh: '标题 5', en: 'Heading 5' },
  { id: 'h6', zh: '标题 6', en: 'Heading 6' }
]

const PAGE_SIZES = ['A4', 'Letter', 'B5']
const LINE_HEIGHT_PRESETS = [
  { value: null, zh: '默认', en: 'Auto' },
  { value: 1.15, zh: '1.15', en: '1.15' },
  { value: 1.35, zh: '1.35', en: '1.35' },
  { value: 1.5, zh: '1.5', en: '1.5' },
  { value: 1.75, zh: '1.75', en: '1.75' },
  { value: 2, zh: '2.0', en: '2.0' },
  { value: 2.5, zh: '2.5', en: '2.5' }
]
const PARA_SPACE_PRESETS = [0, 6, 12, 18, 24]

function wrapSourceTextarea(ta, before, after = '', placeholder = '') {
  if (!ta || ta.readOnly) return false
  const start = ta.selectionStart ?? 0
  const end = ta.selectionEnd ?? start
  const val = ta.value
  const selected = val.slice(start, end)
  const mid = selected || placeholder
  const next = val.slice(0, start) + before + mid + after + val.slice(end)
  ta.focus()
  ta.setRangeText(before + mid + after, start, end, selected ? 'select' : 'end')
  if (!selected && placeholder) {
    ta.setSelectionRange(start + before.length, start + before.length + placeholder.length)
  } else if (ta.value !== next) {
    ta.value = next
  }
  ta.dispatchEvent(new Event('input', { bubbles: true }))
  return true
}

function prefixSourceLine(ta, prefix) {
  if (!ta || ta.readOnly) return false
  const start = ta.selectionStart ?? 0
  const lineStart = ta.value.lastIndexOf('\n', Math.max(0, start - 1)) + 1
  ta.focus()
  ta.setRangeText(prefix, lineStart, lineStart, 'end')
  ta.dispatchEvent(new Event('input', { bubbles: true }))
  return true
}

function buildMarkdownTable(rows, cols) {
  const header = `| ${Array.from({ length: cols }, (_, i) => `列 ${i + 1}`).join(' | ')} |`
  const sep = `| ${Array.from({ length: cols }, () => '---').join(' | ')} |`
  const body = Array.from({ length: Math.max(1, rows - 1) }, () => `| ${Array.from({ length: cols }, () => ' ').join(' | ')} |`)
  return `\n\n${header}\n${sep}\n${body.join('\n')}\n\n`
}

export default function FormatToolbar({
  visible,
  readOnly,
  sourceMode,
  plainText,
  lang,
  getApi,
  getSourceTextarea,
  settings,
  onUpdateSettings,
  onInsertFootnote,
  onToggleFootnotes,
  footnoteDrawerOpen,
  footnoteCount = 0,
  onHide
}) {
  const zh = lang === 'zh'
  const [fmt, setFmt] = useState({
    block: 'paragraph',
    bold: false,
    italic: false,
    underline: false,
    strike: false,
    code: false,
    sup: false,
    sub: false,
    highlight: '',
    color: '',
    bgColor: '',
    fontSize: '',
    fontFamily: '',
    align: 'left',
    indent: 0,
    lineHeight: null,
    spaceBefore: 0,
    spaceAfter: 0,
    canUndo: false,
    canRedo: false
  })
  const [lastColor, setLastColor] = useState('#dc2626')
  const [lastHl, setLastHl] = useState('yellow')
  const [openMenu, setOpenMenu] = useState(null) // { kind, left, top }
  const [gridHover, setGridHover] = useState({ r: 3, c: 3 })
  const [brushMode, setBrushMode] = useState(null) // null | 'once' | 'locked'
  const brushRef = useRef(null)
  const menuRef = useRef(null)
  const lastNonFullWidthRef = useRef(
    typeof settings?.pageWidth === 'number' ? settings.pageWidth : 1280
  )

  useEffect(() => {
    if (typeof settings?.pageWidth === 'number' && Number.isFinite(settings.pageWidth)) {
      lastNonFullWidthRef.current = settings.pageWidth
    }
  }, [settings?.pageWidth])

  const refreshState = () => {
    if (!visible || sourceMode || plainText) return
    const api = getApi?.()
    if (api?.getFormatState) {
      try {
        setFmt(api.getFormatState())
      } catch { /* editor switching */ }
    }
  }

  useEffect(() => {
    if (!visible) return
    refreshState()
    const onSel = () => refreshState()
    document.addEventListener('selectionchange', onSel)
    window.addEventListener('keyup', onSel)
    window.addEventListener('mouseup', onSel)
    return () => {
      document.removeEventListener('selectionchange', onSel)
      window.removeEventListener('keyup', onSel)
      window.removeEventListener('mouseup', onSel)
    }
  }, [visible, sourceMode, plainText])

  // Close open floating popovers on outside click / Escape
  useEffect(() => {
    if (!openMenu) return
    const onDown = (e) => {
      if (menuRef.current?.contains(e.target)) return
      if (e.target.closest?.('.qm-fmt-menu-trigger')) return
      setOpenMenu(null)
    }
    const onKey = (e) => { if (e.key === 'Escape') setOpenMenu(null) }
    document.addEventListener('mousedown', onDown, true)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown, true)
      window.removeEventListener('keydown', onKey)
    }
  }, [openMenu])

  // Format Painter mouseup listener across the ProseMirror canvas
  useEffect(() => {
    document.body.classList.toggle('qm-brush-active', Boolean(brushMode))
    if (!brushMode) return
    const onMouseUp = (e) => {
      if (!e.target.closest?.('.ProseMirror')) return
      const api = getApi?.()
      if (!api?.applyFormatBrush || !brushRef.current) return
      const applied = api.applyFormatBrush(brushRef.current)
      if (applied) {
        refreshState()
        if (brushMode === 'once') {
          brushRef.current = null
          setBrushMode(null)
        }
      }
    }
    const onKey = (e) => {
      if (e.key === 'Escape') {
        brushRef.current = null
        setBrushMode(null)
      }
    }
    window.addEventListener('mouseup', onMouseUp)
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.classList.remove('qm-brush-active')
      window.removeEventListener('mouseup', onMouseUp)
      window.removeEventListener('keydown', onKey)
    }
  }, [brushMode])

  if (!visible || plainText) return null

  const toggleMenu = (kind, e) => {
    e.preventDefault()
    e.stopPropagation()
    if (openMenu?.kind === kind) {
      setOpenMenu(null)
      return
    }
    const rect = e.currentTarget.getBoundingClientRect()
    setOpenMenu({
      kind,
      left: Math.max(8, Math.min(rect.left, window.innerWidth - 260)),
      top: rect.bottom + 4
    })
  }

  const keepFocus = (e) => { e.preventDefault() }

  const doInline = (kind) => {
    if (readOnly) return
    if (sourceMode) {
      const ta = getSourceTextarea?.()
      const map = {
        bold: ['**', '**', zh ? '粗体' : 'bold'],
        italic: ['*', '*', zh ? '斜体' : 'italic'],
        underline: ['<u>', '</u>', zh ? '下划线' : 'underline'],
        strike: ['~~', '~~', zh ? '删除线' : 'strike'],
        code: ['`', '`', 'code'],
        sup: ['<sup>', '</sup>', '2'],
        sub: ['<sub>', '</sub>', '2'],
        link: ['[', '](https://)', zh ? '链接文字' : 'link']
      }
      const pair = map[kind]
      if (pair) wrapSourceTextarea(ta, pair[0], pair[1], pair[2])
      return
    }
    getApi?.()?.toggleInlineMark?.(kind)
    setTimeout(refreshState, 0)
  }

  const doBlock = (blockId) => {
    if (readOnly) return
    if (sourceMode) {
      const ta = getSourceTextarea?.()
      const m = blockId.match(/^h([1-6])$/)
      prefixSourceLine(ta, m ? '#'.repeat(Number(m[1])) + ' ' : '')
      return
    }
    getApi?.()?.setBlock?.(blockId)
    setTimeout(refreshState, 0)
  }

  const doColor = (color) => {
    if (readOnly) return
    if (color) setLastColor(color)
    setOpenMenu(null)
    if (sourceMode) {
      const ta = getSourceTextarea?.()
      if (color) wrapSourceTextarea(ta, `<span style="color: ${color}">`, '</span>', zh ? '文字' : 'text')
      return
    }
    getApi?.()?.applyInlineStyle?.({ color: color || null })
    setTimeout(refreshState, 0)
  }

  const doHighlight = (color) => {
    if (readOnly) return
    if (color) setLastHl(color)
    setOpenMenu(null)
    if (sourceMode) {
      const ta = getSourceTextarea?.()
      if (!color) return
      if (color === 'yellow') wrapSourceTextarea(ta, '==', '==', zh ? '高亮' : 'highlight')
      else wrapSourceTextarea(ta, `<mark class="hm-hl-${color}">`, '</mark>', zh ? '高亮' : 'highlight')
      return
    }
    getApi?.()?.applyHighlightColor?.(color || '')
    setTimeout(refreshState, 0)
  }

  const doFontSize = (px) => {
    if (readOnly) return
    if (sourceMode) {
      if (px) wrapSourceTextarea(getSourceTextarea?.(), `<span style="font-size: ${px}px">`, '</span>', zh ? '文字' : 'text')
      return
    }
    getApi?.()?.applyInlineStyle?.({ 'font-size': px ? `${px}px` : null })
    setTimeout(refreshState, 0)
  }

  const doFontFamily = (family) => {
    if (readOnly) return
    if (sourceMode) {
      if (family) wrapSourceTextarea(getSourceTextarea?.(), `<span style="font-family: ${family.replace(/"/g, "'")}">`, '</span>', zh ? '文字' : 'text')
      return
    }
    getApi?.()?.applyInlineStyle?.({ 'font-family': family || null })
    setTimeout(refreshState, 0)
  }

  const doAlign = (align) => {
    if (readOnly) return
    if (sourceMode) {
      if (align === 'left') return
      wrapSourceTextarea(getSourceTextarea?.(), `\n<!-- quillmd-style: {"align":"${align}"} -->\n\n`, '')
      return
    }
    getApi?.()?.applyBlockStyle?.({ align: align === 'left' ? null : align })
    setTimeout(refreshState, 0)
  }

  const doIndentToggle = () => {
    if (readOnly) return
    if (sourceMode) {
      wrapSourceTextarea(getSourceTextarea?.(), `\n<!-- quillmd-style: {"indent":2} -->\n\n`, '')
      return
    }
    getApi?.()?.applyBlockStyle?.({ indent: fmt.indent > 0 ? 0 : 2 })
    setTimeout(refreshState, 0)
  }

  const doParagraphSpacing = (patch) => {
    if (readOnly) return
    if (sourceMode) {
      const clean = {}
      if (patch.lineHeight != null) clean.lineHeight = patch.lineHeight
      if (patch.spaceBefore > 0) clean.spaceBefore = patch.spaceBefore
      if (patch.spaceAfter > 0) clean.spaceAfter = patch.spaceAfter
      if (Object.keys(clean).length) {
        wrapSourceTextarea(getSourceTextarea?.(), `\n<!-- quillmd-style: ${JSON.stringify(clean)} -->\n\n`, '')
      }
      setOpenMenu(null)
      return
    }
    getApi?.()?.applyBlockStyle?.(patch)
    setTimeout(refreshState, 0)
  }

  const toggleFullWidth = () => {
    const isFull = settings.pageWidth === 'full' && !settings.pageView
    if (isFull) {
      onUpdateSettings?.({ pageWidth: lastNonFullWidthRef.current || 1280 })
    } else {
      onUpdateSettings?.({ pageView: false, pageWidth: 'full' })
    }
  }

  const doListOrQuote = (kind) => {
    if (readOnly) return
    if (sourceMode) {
      const map = { bullet: '- ', ordered: '1. ', task: '- [ ] ', blockquote: '> ' }
      prefixSourceLine(getSourceTextarea?.(), map[kind] || '')
      return
    }
    getApi?.()?.toggleListOrQuote?.(kind)
    setTimeout(refreshState, 0)
  }

  const doInsertTable = (r, c) => {
    setOpenMenu(null)
    if (readOnly) return
    if (sourceMode) {
      wrapSourceTextarea(getSourceTextarea?.(), buildMarkdownTable(r, c))
      return
    }
    getApi?.()?.insertTableGrid?.(r, c)
  }

  const doInsertSpecial = (kind) => {
    setOpenMenu(null)
    if (readOnly) return
    const ta = getSourceTextarea?.()
    if (sourceMode) {
      if (kind === 'hr') wrapSourceTextarea(ta, '\n\n---\n\n')
      else if (kind === 'pagebreak') wrapSourceTextarea(ta, `\n\n${PAGE_BREAK_HTML}\n\n`)
      else if (kind === 'toc') wrapSourceTextarea(ta, `\n\n${TOC_COMMENT_HTML}\n\n`)
      else if (kind === 'image') wrapSourceTextarea(ta, '![', '](image.png)', zh ? '图片说明' : 'alt')
      else if (kind === 'codeblock') wrapSourceTextarea(ta, '\n```js\n', '\n```\n', '')
      else if (kind === 'math') wrapSourceTextarea(ta, '\n$$\n', '\n$$\n', 'E = mc^2')
      else if (kind === 'mermaid') wrapSourceTextarea(ta, '\n```mermaid\ngraph TD\n  A[开始] --> B[结束]\n```\n')
      return
    }
    const api = getApi?.()
    if (kind === 'hr') api?.insertHr?.()
    else if (kind === 'pagebreak') api?.insertPageBreak?.()
    else if (kind === 'toc') api?.insertToc?.()
    else if (kind === 'image') api?.insertImageBlock?.()
    else if (kind === 'codeblock') api?.insertCodeBlock?.('', '')
    else if (kind === 'math') api?.insertCodeBlock?.('latex', 'E = mc^2')
    else if (kind === 'mermaid') api?.insertCodeBlock?.('mermaid', zh ? 'graph TD\n  A[开始] --> B[处理] --> C[完成]' : 'graph TD\n  A[Start] --> B[Process] --> C[Done]')
  }

  const triggerFormatPainter = (locked) => {
    if (readOnly || sourceMode) return
    if (brushMode && !locked) {
      brushRef.current = null
      setBrushMode(null)
      return
    }
    const captured = getApi?.()?.captureFormatBrush?.()
    if (!captured) return
    brushRef.current = captured
    setBrushMode(locked ? 'locked' : 'once')
  }

  const curFontSizeNum = fmt.fontSize ? fmt.fontSize.replace(/px$/i, '') : ''

  return (
    <div className="qm-format-bar" role="toolbar" aria-label={zh ? '格式化工具栏' : 'Formatting Toolbar'}>
      <div className="qm-format-bar-scroll">
        {/* Undo / Redo */}
        <button type="button" className="qm-fbtn" disabled={readOnly} onMouseDown={keepFocus}
          title={zh ? '撤销 (Ctrl/Cmd+Z)' : 'Undo'}
          onClick={() => (sourceMode ? document.execCommand('undo') : getApi?.()?.runHistory?.('undo'))}>
          <svg viewBox="0 0 16 16"><path d="M4 6h6a3.5 3.5 0 1 1 0 7H7M4 6l2.5-2.5M4 6l2.5 2.5" /></svg>
        </button>
        <button type="button" className="qm-fbtn" disabled={readOnly} onMouseDown={keepFocus}
          title={zh ? '重做 (Ctrl/Cmd+Y)' : 'Redo'}
          onClick={() => (sourceMode ? document.execCommand('redo') : getApi?.()?.runHistory?.('redo'))}>
          <svg viewBox="0 0 16 16"><path d="M12 6H6a3.5 3.5 0 1 0 0 7h3M12 6 9.5 3.5M12 6 9.5 8.5" /></svg>
        </button>

        {/* Format Painter & Clear Format */}
        <button type="button" className={`qm-fbtn${brushMode ? ' is-active' : ''}`}
          disabled={readOnly || sourceMode} onMouseDown={keepFocus}
          title={brushMode === 'locked'
            ? (zh ? '格式刷已锁定（Esc 或单击退出）' : 'Format painter locked (Esc to exit)')
            : (zh ? '格式刷（单击刷一次，双击锁定连续刷）' : 'Format painter (click once, double-click to lock)')}
          onClick={() => triggerFormatPainter(false)}
          onDoubleClick={() => triggerFormatPainter(true)}>
          <svg viewBox="0 0 16 16"><rect x="2.5" y="2.5" width="9" height="4" rx="1"/><path d="M11.5 4.5h1.5v3.5H8v5.5"/></svg>
        </button>
        <button type="button" className="qm-fbtn" disabled={readOnly || sourceMode} onMouseDown={keepFocus}
          title={zh ? '清除选中文字格式' : 'Clear formatting'}
          onClick={() => { getApi?.()?.clearFormatting?.(); setTimeout(refreshState, 0) }}>
          <svg viewBox="0 0 16 16"><path d="M3 4h9M7.5 4l-2 8.5M10.5 10l3 3M13.5 10l-3 3"/></svg>
        </button>

        <span className="qm-fsep" />

        {/* Block Style / Heading */}
        <select
          className="qm-fselect qm-fselect-block"
          aria-label={zh ? '段落样式' : 'Block style'}
          disabled={readOnly}
          value={BLOCK_OPTIONS.some((o) => o.id === fmt.block) ? fmt.block : 'paragraph'}
          onChange={(e) => doBlock(e.target.value)}
        >
          {BLOCK_OPTIONS.map((o) => (
            <option key={o.id} value={o.id}>{zh ? o.zh : o.en}</option>
          ))}
        </select>

        {/* Inline Font Family */}
        <select
          className="qm-fselect qm-fselect-font"
          aria-label={zh ? '文字字体' : 'Font family'}
          disabled={readOnly}
          value={fmt.fontFamily || ''}
          onChange={(e) => doFontFamily(e.target.value)}
        >
          {INLINE_FONT_FAMILIES.map((f) => (
            <option key={f.id || 'default'} value={f.id}>{zh ? f.labelZh : f.labelEn}</option>
          ))}
        </select>

        {/* Inline Font Size */}
        <select
          className="qm-fselect qm-fselect-size"
          aria-label={zh ? '文字字号' : 'Font size'}
          disabled={readOnly}
          value={curFontSizeNum}
          onChange={(e) => doFontSize(e.target.value)}
        >
          <option value="">{zh ? '字号' : 'Size'}</option>
          {INLINE_FONT_SIZES.map((sz) => (
            <option key={sz} value={String(sz)}>{sz}px</option>
          ))}
        </select>

        <span className="qm-fsep" />

        {/* B / I / U / S / Code / Sup / Sub */}
        <button type="button" className={`qm-fbtn qm-fbtn-txt${fmt.bold ? ' is-active' : ''}`}
          disabled={readOnly} onMouseDown={keepFocus} title={zh ? '加粗 (Ctrl/Cmd+B)' : 'Bold'}
          onClick={() => doInline('bold')}><strong>B</strong></button>
        <button type="button" className={`qm-fbtn qm-fbtn-txt${fmt.italic ? ' is-active' : ''}`}
          disabled={readOnly} onMouseDown={keepFocus} title={zh ? '斜体 (Ctrl/Cmd+I)' : 'Italic'}
          onClick={() => doInline('italic')}><em>I</em></button>
        <button type="button" className={`qm-fbtn qm-fbtn-txt${fmt.underline ? ' is-active' : ''}`}
          disabled={readOnly} onMouseDown={keepFocus} title={zh ? '下划线 (Ctrl/Cmd+U)' : 'Underline'}
          onClick={() => doInline('underline')}><u>U</u></button>
        <button type="button" className={`qm-fbtn qm-fbtn-txt${fmt.strike ? ' is-active' : ''}`}
          disabled={readOnly} onMouseDown={keepFocus} title={zh ? '删除线' : 'Strikethrough'}
          onClick={() => doInline('strike')}><s>S</s></button>
        <button type="button" className={`qm-fbtn qm-fbtn-txt${fmt.code ? ' is-active' : ''}`}
          disabled={readOnly} onMouseDown={keepFocus} title={zh ? '行内代码' : 'Inline code'}
          onClick={() => doInline('code')}><code>&lt;/&gt;</code></button>
        <button type="button" className={`qm-fbtn qm-fbtn-txt${fmt.sup ? ' is-active' : ''}`}
          disabled={readOnly} onMouseDown={keepFocus} title={zh ? '上标' : 'Superscript'}
          onClick={() => doInline('sup')}>x<sup>2</sup></button>
        <button type="button" className={`qm-fbtn qm-fbtn-txt${fmt.sub ? ' is-active' : ''}`}
          disabled={readOnly} onMouseDown={keepFocus} title={zh ? '下标' : 'Subscript'}
          onClick={() => doInline('sub')}>x<sub>2</sub></button>

        {/* Text Color split button */}
        <div className="qm-fsplit">
          <button type="button" className="qm-fbtn qm-fbtn-color" disabled={readOnly} onMouseDown={keepFocus}
            title={zh ? '应用文字颜色' : 'Text color'} onClick={() => doColor(lastColor)}>
            <span className="qm-fcolor-letter">A</span>
            <span className="qm-fcolor-bar" style={{ background: fmt.color || lastColor }} />
          </button>
          <button type="button" className="qm-fbtn qm-fbtn-caret qm-fmt-menu-trigger" disabled={readOnly}
            onMouseDown={keepFocus} title={zh ? '选择文字颜色' : 'Pick text color'}
            onClick={(e) => toggleMenu('color', e)}>▾</button>
        </div>

        {/* Highlight Color split button */}
        <div className="qm-fsplit">
          <button type="button" className={`qm-fbtn qm-fbtn-color${fmt.highlight ? ' is-active' : ''}`}
            disabled={readOnly} onMouseDown={keepFocus}
            title={zh ? '荧光笔高亮' : 'Highlight'} onClick={() => doHighlight(lastHl)}>
            <svg viewBox="0 0 16 16" style={{ width: 13, height: 13 }}><path d="M3 11.5 2 14l2.5-.8L12.5 5l-1.8-1.8Z"/></svg>
            <span className="qm-fcolor-bar" style={{ background: HL_SWATCH_CSS[fmt.highlight || lastHl] || '#fde047' }} />
          </button>
          <button type="button" className="qm-fbtn qm-fbtn-caret qm-fmt-menu-trigger" disabled={readOnly}
            onMouseDown={keepFocus} title={zh ? '选择荧光笔颜色' : 'Pick highlight color'}
            onClick={(e) => toggleMenu('highlight', e)}>▾</button>
        </div>

        <span className="qm-fsep" />

        {/* Paragraph Alignment + First-Line Indent */}
        <button type="button" className={`qm-fbtn${fmt.align === 'left' ? ' is-active' : ''}`}
          disabled={readOnly} onMouseDown={keepFocus} title={zh ? '左对齐' : 'Align left'}
          onClick={() => doAlign('left')}>
          <svg viewBox="0 0 16 16"><path d="M2 3.5h12M2 6.8h8M2 10.1h11M2 13.4h7"/></svg>
        </button>
        <button type="button" className={`qm-fbtn${fmt.align === 'center' ? ' is-active' : ''}`}
          disabled={readOnly} onMouseDown={keepFocus} title={zh ? '居中对齐' : 'Center'}
          onClick={() => doAlign('center')}>
          <svg viewBox="0 0 16 16"><path d="M2 3.5h12M4 6.8h8M2.5 10.1h11M4.5 13.4h7"/></svg>
        </button>
        <button type="button" className={`qm-fbtn${fmt.align === 'right' ? ' is-active' : ''}`}
          disabled={readOnly} onMouseDown={keepFocus} title={zh ? '右对齐' : 'Align right'}
          onClick={() => doAlign('right')}>
          <svg viewBox="0 0 16 16"><path d="M2 3.5h12M6 6.8h8M3 10.1h11M7 13.4h7"/></svg>
        </button>
        <button type="button" className={`qm-fbtn${fmt.align === 'justify' ? ' is-active' : ''}`}
          disabled={readOnly} onMouseDown={keepFocus} title={zh ? '两端对齐' : 'Justify'}
          onClick={() => doAlign('justify')}>
          <svg viewBox="0 0 16 16"><path d="M2 3.5h12M2 6.8h12M2 10.1h12M2 13.4h9"/></svg>
        </button>
        <button type="button" className={`qm-fbtn${fmt.indent > 0 ? ' is-active' : ''}`}
          disabled={readOnly} onMouseDown={keepFocus} title={zh ? '段落首行缩进 (2 字符)' : 'First-line indent (2em)'}
          onClick={doIndentToggle}>
          <svg viewBox="0 0 16 16"><path d="M6 3.5h8M2 6.8h12M2 10.1h12M2 13.4h10M2 2.5l2.2 1.6L2 5.7"/></svg>
        </button>
        <button
          type="button"
          className={`qm-fbtn qm-fbtn-label qm-fmt-menu-trigger${fmt.lineHeight || fmt.spaceBefore || fmt.spaceAfter ? ' is-active' : ''}`}
          disabled={readOnly}
          onMouseDown={keepFocus}
          title={zh ? '段落行距与段前/段后间距' : 'Line height & paragraph spacing'}
          onClick={(e) => toggleMenu('spacing', e)}
        >
          <span>↕▾</span>
        </button>

        <span className="qm-fsep" />

        {/* Lists & Quote */}
        <button type="button" className="qm-fbtn" disabled={readOnly} onMouseDown={keepFocus}
          title={zh ? '无序列表' : 'Bullet list'} onClick={() => doListOrQuote('bullet')}>
          <svg viewBox="0 0 16 16"><circle cx="3" cy="4" r="1" fill="currentColor" stroke="none"/><circle cx="3" cy="8" r="1" fill="currentColor" stroke="none"/><circle cx="3" cy="12" r="1" fill="currentColor" stroke="none"/><path d="M6 4h8M6 8h8M6 12h8"/></svg>
        </button>
        <button type="button" className="qm-fbtn" disabled={readOnly} onMouseDown={keepFocus}
          title={zh ? '有序列表' : 'Ordered list'} onClick={() => doListOrQuote('ordered')}>
          <svg viewBox="0 0 16 16"><path d="M6.5 4H14M6.5 8H14M6.5 12H14M2.5 3h1v2.5M2 7.5h2L2 10h2M2 11.5h2"/></svg>
        </button>
        <button type="button" className="qm-fbtn" disabled={readOnly} onMouseDown={keepFocus}
          title={zh ? '任务清单' : 'Task list'} onClick={() => doListOrQuote('task')}>
          <svg viewBox="0 0 16 16"><rect x="2" y="2.5" width="4" height="4" rx="0.8"/><path d="M3 4.5l.8.8 1.5-1.6M8 4.5h6M2 10h4v4H2zM8 12h6"/></svg>
        </button>
        <button type="button" className="qm-fbtn" disabled={readOnly} onMouseDown={keepFocus}
          title={zh ? '引用块' : 'Blockquote'} onClick={() => doListOrQuote('blockquote')}>
          <svg viewBox="0 0 16 16"><path d="M3 3v10M6.5 5h7M6.5 8.5h6M6.5 12h4.5"/></svg>
        </button>

        <span className="qm-fsep" />

        {/* Insert: Table grid picker, Image, Link, More (Page break, TOC, Code, Math, Mermaid, HR) */}
        <button type="button" className="qm-fbtn qm-fmt-menu-trigger" disabled={readOnly} onMouseDown={keepFocus}
          title={zh ? '插入表格（可视化选行列）' : 'Insert table'}
          onClick={(e) => toggleMenu('table', e)}>
          <svg viewBox="0 0 16 16"><rect x="2" y="2.5" width="12" height="11" rx="1"/><path d="M2 6h12M2 9.8h12M6 2.5v11M10 2.5v11"/></svg>
        </button>
        <button type="button" className="qm-fbtn" disabled={readOnly} onMouseDown={keepFocus}
          title={zh ? '插入图片' : 'Insert image'} onClick={() => doInsertSpecial('image')}>
          <svg viewBox="0 0 16 16"><rect x="2" y="2.5" width="12" height="11" rx="1.2"/><circle cx="5.5" cy="6" r="1.1"/><path d="M2.5 12l3.5-3.2 2.4 2.2 2.2-2.2 2.9 3.2"/></svg>
        </button>
        <button type="button" className="qm-fbtn" disabled={readOnly} onMouseDown={keepFocus}
          title={zh ? '插入链接' : 'Insert link'} onClick={() => doInline('link')}>
          <svg viewBox="0 0 16 16"><path d="M6.8 9.2l2.4-2.4M5.4 10.6a2.5 2.5 0 0 1 0-3.5l1.5-1.5a2.5 2.5 0 0 1 3.5 0M10.6 5.4a2.5 2.5 0 0 1 0 3.5l-1.5 1.5a2.5 2.5 0 0 1-3.5 0"/></svg>
        </button>
        <button type="button" className="qm-fbtn qm-fbtn-label qm-fmt-menu-trigger" disabled={readOnly}
          onMouseDown={keepFocus} title={zh ? '插入更多元素（分页符/目录/公式/图表/代码块）' : 'Insert more'}
          onClick={(e) => toggleMenu('insert', e)}>
          <span>{zh ? '+ 插入 ▾' : '+ Insert ▾'}</span>
        </button>
        <button type="button" className="qm-fbtn qm-fbtn-label" disabled={readOnly} onMouseDown={keepFocus}
          title={zh ? '插入脚注 [^n]' : 'Insert footnote'} onClick={() => onInsertFootnote?.()}>
          <span>[^]</span>
        </button>

        <span className="qm-fsep" />

        {/* Full-Width / Page View / Ruler / Footnotes Manager */}
        <button
          type="button"
          className={`qm-fbtn qm-fbtn-label${settings.pageWidth === 'full' && !settings.pageView ? ' is-active' : ''}`}
          onMouseDown={keepFocus}
          title={zh ? '一键切换正文铺满窗口宽度（消除宽屏左右留白）' : 'Toggle full-width editor canvas'}
          onClick={toggleFullWidth}
        >
          <span>{zh ? '铺满' : 'Full'}</span>
        </button>
        <button
          type="button"
          className={`qm-fbtn qm-fbtn-label${settings.pageView ? ' is-active' : ''}`}
          onMouseDown={keepFocus}
          title={zh ? '切换 Word 纸张页面视图（支持 A4/Letter/B5 及页眉页脚）' : 'Toggle Page View (A4/Letter/B5)'}
          onClick={() => onUpdateSettings?.({ pageView: !settings.pageView })}
        >
          <span>{settings.pageView ? (settings.pageSize || 'A4') : (zh ? '页面' : 'Page')}</span>
        </button>
        {settings.pageView && (
          <select
            className="qm-fselect qm-fselect-paper"
            aria-label={zh ? '纸张大小' : 'Paper size'}
            value={settings.pageSize || 'A4'}
            onChange={(e) => onUpdateSettings?.({ pageSize: e.target.value })}
          >
            {PAGE_SIZES.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        )}
        <button
          type="button"
          className={`qm-fbtn qm-fbtn-label${settings.showRuler ? ' is-active' : ''}`}
          onMouseDown={keepFocus}
          title={zh ? '显示/隐藏顶部标尺（拖拽调整页边距与全局首行缩进）' : 'Toggle top ruler'}
          onClick={() => onUpdateSettings?.({ showRuler: !settings.showRuler })}
        >
          <span>{zh ? '标尺' : 'Ruler'}</span>
        </button>
        <button
          type="button"
          className={`qm-fbtn qm-fbtn-label${footnoteDrawerOpen ? ' is-active' : ''}`}
          onMouseDown={keepFocus}
          title={zh ? '管理文档脚注' : 'Manage footnotes'}
          onClick={() => onToggleFootnotes?.()}
        >
          <span>{zh ? `脚注${footnoteCount ? `(${footnoteCount})` : ''}` : `Notes${footnoteCount ? `(${footnoteCount})` : ''}`}</span>
        </button>
      </div>

      {onHide && (
        <button
          type="button"
          className="qm-fbtn qm-fbtn-close"
          onMouseDown={keepFocus}
          title={zh ? '收起格式工具栏（可在顶栏重新打开）' : 'Hide formatting toolbar'}
          onClick={onHide}
        >✕</button>
      )}

      {/* Fixed-position Popovers */}
      {openMenu?.kind === 'color' && (
        <div ref={menuRef} className="qm-fmt-pop" style={{ left: openMenu.left, top: openMenu.top }}>
          <div className="qm-fmt-pop-title">{zh ? '文字颜色' : 'Text Color'}</div>
          <div className="qm-fmt-swatch-grid">
            {TEXT_COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`qm-fmt-swatch${!c.value ? ' is-clear' : ''}${fmt.color === c.value ? ' is-active' : ''}`}
                style={c.value ? { background: c.value } : undefined}
                title={zh ? c.labelZh : c.labelEn}
                onMouseDown={keepFocus}
                onClick={() => doColor(c.value)}
              >{!c.value ? '×' : ''}</button>
            ))}
          </div>
          <label className="qm-fmt-custom-color">
            <span>{zh ? '自定义颜色' : 'Custom'}</span>
            <input
              type="color"
              value={/^#[0-9a-f]{6}$/i.test(lastColor) ? lastColor : '#dc2626'}
              onChange={(e) => doColor(e.target.value)}
            />
          </label>
        </div>
      )}

      {openMenu?.kind === 'highlight' && (
        <div ref={menuRef} className="qm-fmt-pop" style={{ left: openMenu.left, top: openMenu.top }}>
          <div className="qm-fmt-pop-title">{zh ? '荧光笔背景色' : 'Highlight Color'}</div>
          <div className="qm-fmt-swatch-grid">
            <button
              type="button"
              className={`qm-fmt-swatch is-clear${!fmt.highlight ? ' is-active' : ''}`}
              title={zh ? '清除高亮' : 'Clear highlight'}
              onMouseDown={keepFocus}
              onClick={() => doHighlight('')}
            >×</button>
            {HIGHLIGHT_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className={`qm-fmt-swatch${fmt.highlight === c ? ' is-active' : ''}`}
                style={{ background: HL_SWATCH_CSS[c] || '#fde047' }}
                title={zh ? HL_LABELS[c]?.[0] || c : HL_LABELS[c]?.[1] || c}
                onMouseDown={keepFocus}
                onClick={() => doHighlight(c)}
              />
            ))}
          </div>
        </div>
      )}

      {openMenu?.kind === 'spacing' && (
        <div ref={menuRef} className="qm-fmt-pop qm-spacing-pop" style={{ left: openMenu.left, top: openMenu.top }}>
          <div className="qm-spacing-section">
            <div className="qm-fmt-pop-title">{zh ? '当前段落行距' : 'Line Height'}</div>
            <div className="qm-spacing-chips">
              {LINE_HEIGHT_PRESETS.map((opt) => {
                const active = opt.value == null ? !fmt.lineHeight : Number(fmt.lineHeight) === opt.value
                return (
                  <button
                    key={String(opt.value)}
                    type="button"
                    className={`qm-spacing-chip${active ? ' is-active' : ''}`}
                    onMouseDown={keepFocus}
                    onClick={() => doParagraphSpacing({ lineHeight: opt.value })}
                  >{zh ? opt.zh : opt.en}</button>
                )
              })}
            </div>
          </div>
          <div className="qm-spacing-section">
            <div className="qm-fmt-pop-title">{zh ? '段前间距 (px)' : 'Space Before (px)'}</div>
            <div className="qm-spacing-chips">
              {PARA_SPACE_PRESETS.map((px) => (
                <button
                  key={`b-${px}`}
                  type="button"
                  className={`qm-spacing-chip${(fmt.spaceBefore || 0) === px ? ' is-active' : ''}`}
                  onMouseDown={keepFocus}
                  onClick={() => doParagraphSpacing({ spaceBefore: px || null })}
                >{px === 0 ? (zh ? '默认' : '0') : `${px}`}</button>
              ))}
            </div>
          </div>
          <div className="qm-spacing-section">
            <div className="qm-fmt-pop-title">{zh ? '段后间距 (px)' : 'Space After (px)'}</div>
            <div className="qm-spacing-chips">
              {PARA_SPACE_PRESETS.map((px) => (
                <button
                  key={`a-${px}`}
                  type="button"
                  className={`qm-spacing-chip${(fmt.spaceAfter || 0) === px ? ' is-active' : ''}`}
                  onMouseDown={keepFocus}
                  onClick={() => doParagraphSpacing({ spaceAfter: px || null })}
                >{px === 0 ? (zh ? '默认' : '0') : `${px}`}</button>
              ))}
            </div>
          </div>
          <button
            type="button"
            className="qm-spacing-reset"
            onMouseDown={keepFocus}
            onClick={() => {
              doParagraphSpacing({ lineHeight: null, spaceBefore: null, spaceAfter: null })
              setOpenMenu(null)
            }}
          >{zh ? '重置段落间距' : 'Reset Spacing'}</button>
        </div>
      )}

      {openMenu?.kind === 'table' && (
        <div ref={menuRef} className="qm-fmt-pop qm-fmt-table-pop" style={{ left: openMenu.left, top: openMenu.top }}>
          <div className="qm-fmt-pop-title">
            {zh ? `插入表格：${Math.max(2, gridHover.r)} 行 × ${gridHover.c} 列` : `Insert Table: ${Math.max(2, gridHover.r)} × ${gridHover.c}`}
          </div>
          <div className="qm-table-grid-picker" onMouseLeave={() => setGridHover({ r: 3, c: 3 })}>
            {Array.from({ length: 8 }, (_, rIdx) =>
              Array.from({ length: 8 }, (_, cIdx) => {
                const r = rIdx + 1
                const c = cIdx + 1
                const active = r <= Math.max(2, gridHover.r) && c <= gridHover.c
                return (
                  <button
                    key={`${r}-${c}`}
                    type="button"
                    className={`qm-grid-cell${active ? ' is-active' : ''}`}
                    onMouseEnter={() => setGridHover({ r, c })}
                    onMouseDown={keepFocus}
                    onClick={() => doInsertTable(Math.max(2, r), c)}
                    aria-label={`${Math.max(2, r)}x${c}`}
                  />
                )
              })
            )}
          </div>
        </div>
      )}

      {openMenu?.kind === 'insert' && (
        <div ref={menuRef} className="qm-fmt-pop qm-fmt-list-pop" style={{ left: openMenu.left, top: openMenu.top }}>
          <button type="button" className="qm-fmt-menu-item" onMouseDown={keepFocus} onClick={() => doInsertSpecial('pagebreak')}>
            <span>✂</span><span>{zh ? '分页符（PDF 导出换页）' : 'Page Break'}</span>
          </button>
          <button type="button" className="qm-fmt-menu-item" onMouseDown={keepFocus} onClick={() => doInsertSpecial('toc')}>
            <span>📑</span><span>{zh ? '动态目录 [TOC]' : 'Table of Contents'}</span>
          </button>
          <button type="button" className="qm-fmt-menu-item" onMouseDown={keepFocus} onClick={() => doInsertSpecial('hr')}>
            <span>―</span><span>{zh ? '水平分割线' : 'Horizontal Rule'}</span>
          </button>
          <div className="qm-fmt-menu-sep" />
          <button type="button" className="qm-fmt-menu-item" onMouseDown={keepFocus} onClick={() => doInsertSpecial('codeblock')}>
            <span>&lt;/&gt;</span><span>{zh ? '代码块' : 'Code Block'}</span>
          </button>
          <button type="button" className="qm-fmt-menu-item" onMouseDown={keepFocus} onClick={() => doInsertSpecial('math')}>
            <span>∑</span><span>{zh ? 'LaTeX 数学公式块' : 'Math Block'}</span>
          </button>
          <button type="button" className="qm-fmt-menu-item" onMouseDown={keepFocus} onClick={() => doInsertSpecial('mermaid')}>
            <span>◇</span><span>{zh ? 'Mermaid 流程图' : 'Mermaid Diagram'}</span>
          </button>
        </div>
      )}
    </div>
  )
}
