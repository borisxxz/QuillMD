// ProseMirror decorations & node views for Word-style document layout:
// 1. Hides `<!-- quillmd-table: ... -->` and `<!-- quillmd-style: ... -->`
//    wrapper paragraphs (zero height, untouched in Markdown source).
// 2. Applies `<!-- quillmd-style: {"align":"center","indent":2,"lineHeight":2} -->`
//    onto the immediately following paragraph or heading via Decoration.node
//    (native Markdown stays 100% editable, PDF/HTML export inherits inline style).
// 3. Renders manual page breaks (`<div class="qm-page-break" ...></div>`).
// 4. Renders live clickable Table of Contents for `<!-- quillmd-toc -->` and `[TOC]`.
// 5. Decorates inline footnote refs `[^label]` with hover preview tooltips.

import { Plugin, PluginKey } from '@milkdown/prose/state'
import { Decoration, DecorationSet } from '@milkdown/prose/view'
import {
  blockStyleToInlineCss,
  isBlockStyleComment,
  isTocComment,
  isTocParagraphText,
  parseBlockStyleComment,
  serializeBlockStyleComment
} from '../lib/block-layout.js'
import { isTableMetaComment, parseTableMetaComment } from '../lib/table-layout.js'

const blockLayoutKey = new PluginKey('quillmd-block-layout')

function extractHeadingsFromDoc(doc) {
  const list = []
  doc.descendants((node, pos) => {
    if (node.type.name === 'heading') {
      const text = node.textContent.trim()
      if (text) list.push({ level: node.attrs.level || 1, text, pos })
      return false
    }
  })
  return list
}

function buildTocDom(doc, view, { isZh = true, onDelete = null } = {}) {
  const wrap = document.createElement('nav')
  wrap.className = 'qm-toc-card'
  wrap.contentEditable = 'false'
  wrap.setAttribute('aria-label', isZh ? '目录' : 'Table of Contents')

  const head = document.createElement('div')
  head.className = 'qm-toc-header'
  const title = document.createElement('span')
  title.textContent = isZh ? '目录' : 'Table of Contents'
  head.appendChild(title)
  if (onDelete) {
    const del = document.createElement('button')
    del.type = 'button'
    del.className = 'qm-toc-del qm-editor-ui'
    del.textContent = '×'
    del.title = isZh ? '删除目录' : 'Remove TOC'
    del.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation() })
    del.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); onDelete() })
    head.appendChild(del)
  }
  wrap.appendChild(head)

  const headings = extractHeadingsFromDoc(doc)
  if (!headings.length) {
    const empty = document.createElement('div')
    empty.className = 'qm-toc-empty'
    empty.textContent = isZh ? '暂无标题 — 添加 H1–H6 标题后自动生成目录' : 'No headings yet — add H1–H6 headings to populate.'
    wrap.appendChild(empty)
    return wrap
  }

  const minLevel = Math.min(...headings.map((h) => h.level))
  const listEl = document.createElement('ul')
  listEl.className = 'qm-toc-list'
  for (const h of headings) {
    const li = document.createElement('li')
    li.className = `qm-toc-item qm-toc-l${h.level}`
    li.style.paddingLeft = `${(h.level - minLevel) * 16}px`
    const a = document.createElement('a')
    a.href = '#'
    a.textContent = h.text
    a.addEventListener('click', (e) => {
      e.preventDefault()
      e.stopPropagation()
      try {
        const targetDom = view?.nodeDOM(h.pos)
        const el = targetDom?.nodeType === 1 ? targetDom : targetDom?.parentElement
        el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      } catch { /* ignore */ }
    })
    li.appendChild(a)
    listEl.appendChild(li)
  }
  wrap.appendChild(listEl)
  return wrap
}

function collectFootnoteDefs(doc) {
  const defs = new Map()
  doc.descendants((node) => {
    if (node.type.name === 'footnote_definition') {
      const label = String(node.attrs?.label || '').trim()
      if (label) defs.set(label, node.textContent.trim())
      return false
    }
    if (node.isTextblock && !node.type.spec.code) {
      const m = node.textContent.match(/^\[\^([^\]\s]+)\]:[ \t]*(.+)$/)
      if (m) defs.set(m[1], m[2].trim())
    }
  })
  return defs
}

function isZhT(getT) {
  return (getT?.('settings.language') || '') === '语言' || (getT?.('tb.bold') || '').includes('粗')
}

export function createBlockLayoutPlugin(getT) {
  return new Plugin({
    key: blockLayoutKey,
    props: {
      decorations(state) {
        const decos = []
        const { doc } = state
        const defs = collectFootnoteDefs(doc)
        let pendingStyle = null
        let pendingTableMeta = null

        doc.forEach((child, offset) => {
          const singleHtml =
            child.type.name === 'paragraph' &&
            child.childCount === 1 &&
            child.firstChild.type.name === 'html'
              ? String(child.firstChild.attrs.value || '')
              : null

          if (singleHtml != null) {
            if (isTableMetaComment(singleHtml)) {
              decos.push(Decoration.node(offset, offset + child.nodeSize, { class: 'qm-meta-para' }))
              pendingTableMeta = parseTableMetaComment(singleHtml)
              pendingStyle = null
              return
            }
            if (isBlockStyleComment(singleHtml)) {
              decos.push(Decoration.node(offset, offset + child.nodeSize, { class: 'qm-meta-para' }))
              pendingStyle = parseBlockStyleComment(singleHtml)
              pendingTableMeta = null
              return
            }
            if (isTocComment(singleHtml)) {
              decos.push(Decoration.node(offset, offset + child.nodeSize, { class: 'qm-toc-host-para' }))
              decos.push(
                Decoration.widget(
                  offset + child.nodeSize,
                  (view) =>
                    buildTocDom(view.state.doc, view, {
                      isZh: isZhT(getT),
                      onDelete: () => {
                        const cur = view.state.doc.nodeAt(offset)
                        if (cur) view.dispatch(view.state.tr.delete(offset, offset + cur.nodeSize))
                      }
                    }),
                  { side: -1, key: `toc:${offset}:${doc.childCount}` }
                )
              )
              pendingStyle = null
              pendingTableMeta = null
              return
            }
          }

          if (pendingTableMeta && child.type.name === 'table') {
            const tm = pendingTableMeta
            const hasCols = Boolean(tm.cols?.some((w) => w != null))
            const tableW = tm.width || (hasCols ? `${tm.cols.reduce((a, w) => a + (w || 120), 0)}px` : '')
            const tAttrs = {}
            if (hasCols || tableW) tAttrs['data-qm-sized'] = '1'
            if (tableW) {
              tAttrs['data-qm-table-w'] = tableW
              tAttrs.style = `--qm-table-w:${tableW}`
            }
            if (hasCols) tAttrs['data-qm-fixed'] = '1'
            if (tm.striped) tAttrs['data-qm-striped'] = '1'
            if (tm.borders) tAttrs['data-qm-borders'] = tm.borders
            if (Object.keys(tAttrs).length) {
              decos.push(Decoration.node(offset, offset + child.nodeSize, tAttrs))
            }

            const merges = tm.merges || []
            const rowCount = child.childCount
            const covered = new Set()
            const anchors = new Map()
            for (const m of merges) {
              if (m.r >= rowCount) continue
              anchors.set(`${m.r},${m.c}`, m)
              for (let rr = m.r; rr < Math.min(rowCount, m.r + m.rs); rr++) {
                for (let cc = m.c; cc < m.c + m.cs; cc++) {
                  if (rr !== m.r || cc !== m.c) covered.add(`${rr},${cc}`)
                }
              }
            }

            let rowPos = offset + 1
            for (let ri = 0; ri < rowCount; ri++) {
              const row = child.child(ri)
              const rowH = tm.rows?.[ri]
              if (rowH) {
                decos.push(Decoration.node(rowPos, rowPos + row.nodeSize, { style: `height:${rowH}px` }))
              }
              let cellPos = rowPos + 1
              for (let ci = 0; ci < row.childCount; ci++) {
                const cell = row.child(ci)
                const key = `${ri},${ci}`
                const cStyles = []
                const cAttrs = {}
                const anchor = anchors.get(key)
                if (covered.has(key)) {
                  cStyles.push('display:none')
                  cAttrs['data-qm-merged-hidden'] = '1'
                } else if (anchor) {
                  const cs = Math.min(anchor.cs, row.childCount - ci)
                  const rs = Math.min(anchor.rs, rowCount - ri)
                  if (cs > 1) cAttrs.colspan = String(cs)
                  if (rs > 1) cAttrs.rowspan = String(rs)
                }
                const colW = tm.cols?.[ci]
                if (colW && (!anchor || anchor.cs === 1)) {
                  cStyles.push(`width:${colW}px`, `min-width:${colW}px`)
                }
                if (rowH) cStyles.push(`height:${rowH}px`)
                const cellStyle = tm.cells?.[key]
                if (cellStyle?.bg) {
                  cStyles.push(`background-color:${cellStyle.bg}`)
                  cAttrs['data-qm-bg'] = '1'
                }
                if (cellStyle?.color) {
                  cStyles.push(`color:${cellStyle.color}`)
                }
                if (cStyles.length) cAttrs.style = cStyles.join(';')
                if (Object.keys(cAttrs).length) {
                  decos.push(Decoration.node(cellPos, cellPos + cell.nodeSize, cAttrs))
                }
                cellPos += cell.nodeSize
              }
              rowPos += row.nodeSize
            }
          }
          pendingTableMeta = null

          if (pendingStyle && (child.type.name === 'paragraph' || child.type.name === 'heading')) {
            const css = blockStyleToInlineCss(pendingStyle)
            if (css) {
              decos.push(
                Decoration.node(offset, offset + child.nodeSize, {
                  style: css,
                  class: `qm-styled-block${pendingStyle.align ? ` qm-align-${pendingStyle.align}` : ''}${pendingStyle.indent ? ' qm-indented' : ''}`
                })
              )
            }
          }
          pendingStyle = null

          // `[TOC]` standalone paragraph renders live TOC right below the marker
          if (child.type.name === 'paragraph' && isTocParagraphText(child.textContent)) {
            decos.push(Decoration.node(offset, offset + child.nodeSize, { class: 'qm-toc-marker-para' }))
            decos.push(
              Decoration.widget(
                offset + child.nodeSize,
                (view) => buildTocDom(view.state.doc, view, { isZh: isZhT(getT) }),
                { side: -1, key: `toc-tag:${offset}:${doc.childCount}` }
              )
            )
          }
        })

        // Footnote reference badges: both native GFM `footnote_reference` nodes
        // and unresolved literal `[^label]` text spans get hover preview tooltips.
        const FN_REF_RE = /\[\^([^\]\s]+)\](?!:)/g
        doc.descendants((node, pos) => {
          if (node.type.spec.code) return false
          if (node.type.name === 'footnote_reference') {
            const label = String(node.attrs?.label || '').trim()
            if (!label) return false
            const def = defs.get(label)
            const tip = def
              ? `[${label}] ${def}`
              : isZhT(getT)
                ? `脚注 [^${label}]（未定义，可在脚注面板中补充）`
                : `Footnote [^${label}] (undefined)`
            decos.push(
              Decoration.node(pos, pos + node.nodeSize, {
                class: `qm-fn-ref${def ? '' : ' is-missing'}`,
                title: tip
              })
            )
            return false
          }
          if (!node.isText || !node.text || !node.text.includes('[^')) return
          FN_REF_RE.lastIndex = 0
          let m
          while ((m = FN_REF_RE.exec(node.text)) !== null) {
            const label = m[1]
            const def = defs.get(label)
            const tip = def
              ? `[${label}] ${def}`
              : isZhT(getT)
                ? `脚注 [^${label}]（未定义，可在脚注面板中补充）`
                : `Footnote [^${label}] (undefined)`
            decos.push(
              Decoration.inline(pos + m.index, pos + m.index + m[0].length, {
                class: `qm-fn-ref${def ? '' : ' is-missing'}`,
                title: tip,
                'data-fn-label': label
              })
            )
          }
        })

        return DecorationSet.create(doc, decos)
      }
    }
  })
}

export function renderMetaCommentNodeView(value) {
  const span = document.createElement('span')
  span.className = 'qm-meta-comment'
  span.setAttribute('data-type', 'html')
  span.setAttribute('data-value', value)
  span.contentEditable = 'false'
  return { dom: span, ignoreMutation: () => true }
}

export function renderPageBreakNodeView(value, view, getPos, { getT, onEdit, canEdit } = {}) {
  const zh = isZhT(getT)
  const dom = document.createElement('div')
  dom.className = 'qm-page-break'
  dom.style.pageBreakAfter = 'always'
  dom.style.breakAfter = 'page'
  dom.setAttribute('data-type', 'html')
  dom.setAttribute('data-value', value)
  dom.contentEditable = 'false'

  const label = document.createElement('span')
  label.className = 'qm-page-break-label qm-editor-ui'
  label.textContent = zh ? '✂ 分页符' : '✂ Page Break'

  const del = document.createElement('button')
  del.type = 'button'
  del.className = 'qm-page-break-del qm-editor-ui'
  del.textContent = '×'
  del.title = zh ? '删除分页符' : 'Remove page break'
  del.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation() })
  del.addEventListener('click', (e) => {
    e.preventDefault()
    e.stopPropagation()
    if (canEdit && !canEdit()) return
    const pos = typeof getPos === 'function' ? getPos() : null
    if (!Number.isFinite(pos)) return
    const $p = view.state.doc.resolve(pos)
    onEdit?.()
    if ($p.parent.type.name === 'paragraph' && $p.parent.childCount === 1) {
      const pPos = $p.before($p.depth)
      view.dispatch(view.state.tr.delete(pPos, pPos + $p.parent.nodeSize))
    } else {
      const node = view.state.doc.nodeAt(pos)
      if (node) view.dispatch(view.state.tr.delete(pos, pos + node.nodeSize))
    }
  })

  dom.append(label, del)
  return {
    dom,
    ignoreMutation: () => true,
    stopEvent: (event) => Boolean(event.target?.closest?.('.qm-editor-ui'))
  }
}

/**
 * Inspect top-level paragraph/heading block style comment at current selection.
 */
export function getActiveBlockStyle(view) {
  const empty = { align: 'left', indent: 0, lineHeight: null, spaceBefore: 0, spaceAfter: 0 }
  if (!view) return empty
  const { state } = view
  const { $from } = state.selection
  if ($from.depth < 1) return empty
  const blockIdx = $from.index(0)
  const block = state.doc.child(blockIdx)
  if (!block || (block.type.name !== 'paragraph' && block.type.name !== 'heading')) {
    return empty
  }
  if (blockIdx > 0) {
    const prev = state.doc.child(blockIdx - 1)
    if (
      prev.type.name === 'paragraph' &&
      prev.childCount === 1 &&
      prev.firstChild.type.name === 'html' &&
      isBlockStyleComment(prev.firstChild.attrs.value)
    ) {
      const parsed = parseBlockStyleComment(prev.firstChild.attrs.value)
      return {
        align: parsed?.align || 'left',
        indent: parsed?.indent || 0,
        lineHeight: parsed?.lineHeight || null,
        spaceBefore: parsed?.spaceBefore || 0,
        spaceAfter: parsed?.spaceAfter || 0
      }
    }
  }
  return empty
}

/**
 * Apply `{ align?, indent?, lineHeight? }` patch to every top-level paragraph
 * or heading overlapping the current selection.
 */
export function applyBlockStyleInView(view, patch, onEdit) {
  if (!view) return false
  const { state } = view
  const { from, to } = state.selection
  const targets = []

  let offset = 0
  for (let i = 0; i < state.doc.childCount; i++) {
    const child = state.doc.child(i)
    const end = offset + child.nodeSize
    const overlaps = end > from && offset <= to
    const isCaretInside = from === to && from >= offset && from <= end
    if ((overlaps || isCaretInside) && (child.type.name === 'paragraph' || child.type.name === 'heading')) {
      const isMeta =
        child.type.name === 'paragraph' &&
        child.childCount === 1 &&
        child.firstChild.type.name === 'html' &&
        (isBlockStyleComment(child.firstChild.attrs.value) || isTableMetaComment(child.firstChild.attrs.value))
      if (!isMeta) {
        let prevMetaPos = null
        let prevMetaSize = 0
        let prevStyle = {}
        if (i > 0) {
          const prev = state.doc.child(i - 1)
          if (
            prev.type.name === 'paragraph' &&
            prev.childCount === 1 &&
            prev.firstChild.type.name === 'html' &&
            isBlockStyleComment(prev.firstChild.attrs.value)
          ) {
            prevMetaPos = offset - prev.nodeSize
            prevMetaSize = prev.nodeSize
            prevStyle = parseBlockStyleComment(prev.firstChild.attrs.value) || {}
          }
        }
        targets.push({ blockPos: offset, prevMetaPos, prevMetaSize, prevStyle })
      }
    }
    offset = end
  }

  if (!targets.length) return false
  const htmlType = state.schema.nodes.html
  const paraType = state.schema.nodes.paragraph
  if (!htmlType || !paraType) return false

  const tr = state.tr
  // Apply from bottom to top so earlier positions remain stable.
  for (let idx = targets.length - 1; idx >= 0; idx--) {
    const t = targets[idx]
    const merged = { ...t.prevStyle, ...patch }
    const nextComment = serializeBlockStyleComment(merged)
    if (!nextComment) {
      if (t.prevMetaPos != null) tr.delete(t.prevMetaPos, t.prevMetaPos + t.prevMetaSize)
    } else if (t.prevMetaPos != null) {
      tr.setNodeMarkup(t.prevMetaPos + 1, htmlType, { value: nextComment })
    } else {
      tr.insert(t.blockPos, paraType.create(null, htmlType.create({ value: nextComment })))
    }
  }
  if (!tr.docChanged) return false
  onEdit?.()
  view.dispatch(tr)
  return true
}
