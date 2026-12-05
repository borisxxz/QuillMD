// Word-style table studio for standard GFM tables:
// - Drag column borders to resize column width (persisted in `<!-- quillmd-table: {...} -->`)
// - Drag row bottom borders to resize row height (persisted in comment)
// - Drag right table edge to resize overall table width
// - Quick `+` strips on bottom and right edges to append rows/columns in 1 click
// - Floating toolbar above the active table: insert/delete row/col, alignment,
//   cell shading colors, merge right / merge down / split cell, distribute equal
//   widths, reset sizing (removes comment back to pure GFM), delete table.

import {
  addColumnAfter,
  addColumnBefore,
  addRowAfter,
  addRowBefore,
  deleteColumn,
  deleteRow,
  deleteTable
} from '@milkdown/prose/tables'
import { TextSelection } from '@milkdown/prose/state'
import {
  TABLE_CELL_COLORS,
  expandTableMerge,
  findMergeAt,
  isTableMetaComment,
  parseTableMetaComment,
  remapTableMetaOnColDelete,
  remapTableMetaOnColInsert,
  remapTableMetaOnRowDelete,
  remapTableMetaOnRowInsert,
  serializeTableMetaComment,
  splitTableMerge
} from '../lib/table-layout.js'

function isZhLocale(getT) {
  return (getT?.('settings.language') || '') === '语言' || (getT?.('tb.bold') || '').includes('粗')
}

function getTableInfoAtDoc(doc, tablePos) {
  const tableNode = doc.nodeAt(tablePos)
  if (!tableNode || tableNode.type.name !== 'table') return null
  const $t = doc.resolve(tablePos)
  const indexInParent = $t.index($t.depth)
  let metaPos = null
  let metaNodeSize = 0
  let meta = null
  if (indexInParent > 0) {
    const prev = $t.parent.child(indexInParent - 1)
    if (
      prev.type.name === 'paragraph' &&
      prev.childCount === 1 &&
      prev.firstChild.type.name === 'html' &&
      isTableMetaComment(prev.firstChild.attrs.value)
    ) {
      metaPos = tablePos - prev.nodeSize
      metaNodeSize = prev.nodeSize
      meta = parseTableMetaComment(prev.firstChild.attrs.value)
    }
  }
  const rowCount = tableNode.childCount
  const colCount = rowCount > 0 ? tableNode.child(0).childCount : 0
  return { tablePos, tableNode, metaPos, metaNodeSize, meta, rowCount, colCount }
}

function findActiveTableContext(view) {
  const { state } = view
  const { $from } = state.selection
  let tableDepth = -1
  let rowDepth = -1
  let cellDepth = -1
  for (let d = $from.depth; d > 0; d--) {
    const name = $from.node(d).type.name
    if (cellDepth < 0 && (name === 'table_cell' || name === 'table_header')) cellDepth = d
    if (rowDepth < 0 && (name === 'table_row' || name === 'table_header_row')) rowDepth = d
    if (tableDepth < 0 && name === 'table') {
      tableDepth = d
      break
    }
  }
  if (tableDepth < 0) return null
  const tablePos = $from.before(tableDepth)
  const info = getTableInfoAtDoc(state.doc, tablePos)
  if (!info) return null
  const rowIndex = rowDepth > 0 ? $from.index(tableDepth) : 0
  const colIndex = cellDepth > 0 && rowDepth > 0 ? $from.index(rowDepth) : 0
  return { ...info, rowIndex, colIndex, cellPos: cellDepth > 0 ? $from.before(cellDepth) : null }
}

function writeTableMeta(view, tablePos, nextMeta, onEdit) {
  const info = getTableInfoAtDoc(view.state.doc, tablePos)
  if (!info) return false
  const comment = serializeTableMetaComment(nextMeta)
  const { tr, schema } = view.state
  if (!comment) {
    if (info.metaPos == null) return false
    onEdit?.()
    view.dispatch(tr.delete(info.metaPos, info.metaPos + info.metaNodeSize))
    return true
  }
  const htmlNode = schema.nodes.html?.create({ value: comment })
  const paraNode = schema.nodes.paragraph?.create(null, htmlNode)
  if (!htmlNode || !paraNode) return false
  onEdit?.()
  if (info.metaPos != null) {
    const prevComment = view.state.doc.nodeAt(info.metaPos)?.firstChild?.attrs?.value
    if (prevComment === comment) return false
    view.dispatch(tr.setNodeMarkup(info.metaPos + 1, schema.nodes.html, { value: comment }))
  } else {
    view.dispatch(tr.insert(info.tablePos, paraNode))
  }
  return true
}

function findRealTableElement(dom) {
  if (!dom) return null
  if (dom.tagName === 'TABLE' && !dom.closest('.drag-preview')) return dom
  const ancestor = dom.closest?.('table')
  if (ancestor && !ancestor.closest('.drag-preview')) return ancestor
  const list = [...(dom.querySelectorAll?.('table') || [])].filter((el) => !el.closest('.drag-preview'))
  return list.find((el) => el.querySelector('tr')) || list[0] || null
}

function findTablePosByDom(view, tableEl) {
  let found = null
  const blockEl = tableEl.closest?.('.milkdown-table-block')
  view.state.doc.descendants((node, pos) => {
    if (found != null) return false
    if (node.type.name === 'table') {
      const dom = view.nodeDOM(pos)
      const real = findRealTableElement(dom)
      if (real === tableEl || dom === tableEl || dom === blockEl || dom?.contains?.(tableEl) || blockEl?.contains?.(dom)) {
        found = pos
        return false
      }
    }
  })
  return found
}

function getAllRows(tableEl) {
  return [...tableEl.querySelectorAll('tr')]
}

function applyTableMetaToDom(tableEl, meta) {
  const rows = getAllRows(tableEl)
  if (!rows.length) return

  // Overall width & table-layout
  if (meta?.width) {
    tableEl.style.width = meta.width
    tableEl.dataset.qmSized = '1'
  } else if (meta?.cols?.some((w) => w != null)) {
    const total = meta.cols.reduce((acc, w) => acc + (w || 120), 0)
    tableEl.style.width = `${total}px`
    tableEl.style.maxWidth = 'none'
    tableEl.dataset.qmSized = '1'
  } else if (tableEl.dataset.qmSized) {
    tableEl.style.width = ''
    tableEl.style.maxWidth = ''
    delete tableEl.dataset.qmSized
  }

  const hasCols = Boolean(meta?.cols?.some((w) => w != null))
  tableEl.style.tableLayout = hasCols ? 'fixed' : ''

  // Sync <colgroup>
  const colgroup = tableEl.querySelector(':scope > colgroup')
  if (colgroup) {
    const cols = [...colgroup.children]
    cols.forEach((col, ci) => {
      const w = meta?.cols?.[ci]
      col.style.width = w ? `${w}px` : ''
      col.style.minWidth = w ? `${w}px` : ''
    })
  }

  const merges = meta?.merges || []
  const covered = new Set()
  const anchors = new Map()
  for (const m of merges) {
    if (m.r >= rows.length) continue
    anchors.set(`${m.r},${m.c}`, m)
    for (let rr = m.r; rr < Math.min(rows.length, m.r + m.rs); rr++) {
      for (let cc = m.c; cc < m.c + m.cs; cc++) {
        if (rr !== m.r || cc !== m.c) covered.add(`${rr},${cc}`)
      }
    }
  }

  rows.forEach((tr, ri) => {
    const rowH = meta?.rows?.[ri]
    tr.style.height = rowH ? `${rowH}px` : ''
    const cells = [...tr.children].filter((el) => el.tagName === 'TD' || el.tagName === 'TH')
    cells.forEach((cell, ci) => {
      const key = `${ri},${ci}`
      const colW = meta?.cols?.[ci]
      const anchor = anchors.get(key)
      if (covered.has(key)) {
        cell.style.display = 'none'
        cell.dataset.qmMergedHidden = '1'
        cell.colSpan = 1
        cell.rowSpan = 1
      } else {
        if (cell.dataset.qmMergedHidden) {
          cell.style.display = ''
          delete cell.dataset.qmMergedHidden
        }
        cell.colSpan = anchor ? Math.min(anchor.cs, cells.length - ci) : 1
        cell.rowSpan = anchor ? Math.min(anchor.rs, rows.length - ri) : 1
      }
      if (colW && (!anchor || anchor.cs === 1)) {
        cell.style.width = `${colW}px`
        cell.style.minWidth = `${colW}px`
      } else {
        cell.style.width = ''
        cell.style.minWidth = ''
      }
      cell.style.height = rowH ? `${rowH}px` : ''

      const styleEntry = meta?.cells?.[key]
      if (styleEntry?.bg) {
        cell.style.backgroundColor = styleEntry.bg
        cell.dataset.qmBg = '1'
      } else if (cell.dataset.qmBg) {
        cell.style.backgroundColor = ''
        delete cell.dataset.qmBg
      }
      if (styleEntry?.color) {
        cell.style.color = styleEntry.color
        cell.dataset.qmFg = '1'
      } else if (cell.dataset.qmFg) {
        cell.style.color = ''
        delete cell.dataset.qmFg
      }
    })
  })
}

function setColumnAlignment(view, ctx, align, onEdit) {
  const { state } = view
  const { tr } = state
  let changed = false
  const table = state.doc.nodeAt(ctx.tablePos)
  if (!table || table.type.name !== 'table') return
  let rowPos = ctx.tablePos + 1
  for (let r = 0; r < table.childCount; r++) {
    const row = table.child(r)
    let cellPos = rowPos + 1
    for (let c = 0; c < row.childCount; c++) {
      const cell = row.child(c)
      if (c === ctx.colIndex && cell.attrs.alignment !== align) {
        tr.setNodeMarkup(cellPos, undefined, { ...cell.attrs, alignment: align })
        changed = true
      }
      cellPos += cell.nodeSize
    }
    rowPos += row.nodeSize
  }
  if (changed) {
    onEdit?.()
    view.dispatch(tr)
  }
}

export function mountTableStudio({ host, getView, onEdit, canEdit, getT, cleanups }) {
  const toolbar = document.createElement('div')
  toolbar.className = 'qm-table-toolbar qm-editor-ui'
  toolbar.hidden = true

  const addRowStrip = document.createElement('button')
  addRowStrip.type = 'button'
  addRowStrip.className = 'qm-table-add-row qm-editor-ui'
  addRowStrip.hidden = true

  const addColStrip = document.createElement('button')
  addColStrip.type = 'button'
  addColStrip.className = 'qm-table-add-col qm-editor-ui'
  addColStrip.hidden = true
  addColStrip.textContent = '+'

  const sizeBadge = document.createElement('div')
  sizeBadge.className = 'qm-table-size-badge qm-editor-ui'
  sizeBadge.hidden = true

  document.body.append(toolbar, addRowStrip, addColStrip, sizeBadge)

  let activeTableEl = null
  let activeTablePos = null
  let colorPopover = null
  let hoveredEdge = null // { type: 'col' | 'row' | 'table', tableEl, index }
  let dragging = false

  const closeColorPopover = () => {
    colorPopover?.remove()
    colorPopover = null
  }

  const hideOverlays = () => {
    closeColorPopover()
    toolbar.hidden = true
    addRowStrip.hidden = true
    addColStrip.hidden = true
    activeTableEl = null
    activeTablePos = null
  }

  const runTableMutation = (action, remapFn) => {
    const view = getView?.()
    if (!view || (canEdit && !canEdit())) return
    const ctx = findActiveTableContext(view)
    if (!ctx) return
    const prevMeta = ctx.meta
    const hadMeta = ctx.metaPos != null
    view.focus()
    onEdit?.()
    const ok = action(view.state, (tr) => view.dispatch(tr), view)
    if (!ok) return
    if (hadMeta && remapFn) {
      const updatedCtx = findActiveTableContext(view)
      const targetPos = updatedCtx?.tablePos ?? ctx.tablePos
      const remapped = remapFn(prevMeta, ctx)
      writeTableMeta(view, targetPos, remapped, onEdit)
    }
    scheduleRefresh()
  }

  const selectLastCellAndRun = (tablePos, cmd, remapFn) => {
    const view = getView?.()
    if (!view || (canEdit && !canEdit())) return
    const info = getTableInfoAtDoc(view.state.doc, tablePos)
    if (!info || info.rowCount === 0 || info.colCount === 0) return
    // Place caret in bottom-right cell so addRowAfter / addColumnAfter append cleanly at the end.
    let pos = tablePos + 1
    for (let r = 0; r < info.rowCount - 1; r++) pos += info.tableNode.child(r).nodeSize
    const lastRow = info.tableNode.child(info.rowCount - 1)
    let cPos = pos + 1
    for (let c = 0; c < lastRow.childCount - 1; c++) cPos += lastRow.child(c).nodeSize
    const target = Math.min(cPos + 2, view.state.doc.content.size)
    view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(target))))
    runTableMutation(cmd, remapFn)
  }

  addRowStrip.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation() })
  addRowStrip.addEventListener('click', (e) => {
    e.preventDefault()
    e.stopPropagation()
    if (activeTablePos != null) {
      selectLastCellAndRun(activeTablePos, addRowAfter, (m, c) => remapTableMetaOnRowInsert(m, c.rowCount))
    }
  })

  addColStrip.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation() })
  addColStrip.addEventListener('click', (e) => {
    e.preventDefault()
    e.stopPropagation()
    if (activeTablePos != null) {
      selectLastCellAndRun(activeTablePos, addColumnAfter, (m, c) => remapTableMetaOnColInsert(m, c.colCount))
    }
  })

  const buildToolbarButtons = (view, ctx) => {
    const zh = isZhLocale(getT)
    toolbar.innerHTML = ''
    closeColorPopover()

    const mk = (icon, title, onClick, { danger = false, disabled = false, active = false } = {}) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = `qm-tb-btn${danger ? ' is-danger' : ''}${active ? ' is-active' : ''}`
      b.title = title
      b.disabled = disabled
      b.innerHTML = icon
      b.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation() })
      b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); onClick(b) })
      toolbar.appendChild(b)
      return b
    }
    const sp = () => {
      const s = document.createElement('span')
      s.className = 'qm-tb-sep'
      toolbar.appendChild(s)
    }

    // Row actions
    mk('↑+', zh ? '在上方插入行' : 'Insert row above', () => {
      // Avoid inserting before header row when cursor is on header row
      if (ctx.rowIndex === 0) {
        runTableMutation(addRowAfter, (m, c) => remapTableMetaOnRowInsert(m, c.rowIndex + 1))
      } else {
        runTableMutation(addRowBefore, (m, c) => remapTableMetaOnRowInsert(m, c.rowIndex))
      }
    }, { disabled: ctx.rowIndex === 0 })
    mk('↓+', zh ? '在下方插入行' : 'Insert row below', () => {
      runTableMutation(addRowAfter, (m, c) => remapTableMetaOnRowInsert(m, c.rowIndex + 1))
    })
    mk('行×', zh ? '删除当前行' : 'Delete row', () => {
      runTableMutation(deleteRow, (m, c) => remapTableMetaOnRowDelete(m, c.rowIndex))
    }, { danger: true, disabled: ctx.rowCount <= 1 || ctx.rowIndex === 0 })
    sp()

    // Column actions
    mk('←+', zh ? '在左侧插入列' : 'Insert column left', () => {
      runTableMutation(addColumnBefore, (m, c) => remapTableMetaOnColInsert(m, c.colIndex))
    })
    mk('→+', zh ? '在右侧插入列' : 'Insert column right', () => {
      runTableMutation(addColumnAfter, (m, c) => remapTableMetaOnColInsert(m, c.colIndex + 1))
    })
    mk('列×', zh ? '删除当前列' : 'Delete column', () => {
      runTableMutation(deleteColumn, (m, c) => remapTableMetaOnColDelete(m, c.colIndex))
    }, { danger: true, disabled: ctx.colCount <= 1 })
    sp()

    // Column alignment
    const curCellNode = ctx.cellPos != null ? view.state.doc.nodeAt(ctx.cellPos) : null
    const curAlign = curCellNode?.attrs?.alignment || 'left'
    mk('⫷', zh ? '列左对齐' : 'Align left', () => setColumnAlignment(view, ctx, 'left', onEdit), { active: curAlign === 'left' || !curAlign })
    mk('☰', zh ? '列居中对齐' : 'Align center', () => setColumnAlignment(view, ctx, 'center', onEdit), { active: curAlign === 'center' })
    mk('⫸', zh ? '列右对齐' : 'Align right', () => setColumnAlignment(view, ctx, 'right', onEdit), { active: curAlign === 'right' })
    sp()

    // Cell shading color
    const curBg = ctx.meta?.cells?.[`${ctx.rowIndex},${ctx.colIndex}`]?.bg || ''
    mk(
      `<span class="qm-tb-swatch" style="background:${curBg || 'transparent'}"></span>`,
      zh ? '单元格背景色' : 'Cell background color',
      (anchorBtn) => {
        if (colorPopover) { closeColorPopover(); return }
        colorPopover = document.createElement('div')
        colorPopover.className = 'qm-table-color-pop qm-editor-ui'
        for (const item of TABLE_CELL_COLORS) {
          const sw = document.createElement('button')
          sw.type = 'button'
          sw.className = `qm-color-dot${curBg === item.value ? ' is-active' : ''}${!item.value ? ' is-clear' : ''}`
          sw.title = zh ? item.labelZh : item.labelEn
          if (item.value) sw.style.background = item.value
          else sw.textContent = '×'
          sw.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation() })
          sw.addEventListener('click', (e) => {
            e.preventDefault(); e.stopPropagation()
            const base = { ...(ctx.meta || {}) }
            const cells = { ...(base.cells || {}) }
            const key = `${ctx.rowIndex},${ctx.colIndex}`
            if (item.value) cells[key] = { ...(cells[key] || {}), bg: item.value }
            else if (cells[key]) {
              const nextCell = { ...cells[key] }
              delete nextCell.bg
              if (Object.keys(nextCell).length) cells[key] = nextCell
              else delete cells[key]
            }
            base.cells = cells
            writeTableMeta(view, ctx.tablePos, base, onEdit)
            closeColorPopover()
            scheduleRefresh()
          })
          colorPopover.appendChild(sw)
        }
        const rect = anchorBtn.getBoundingClientRect()
        document.body.appendChild(colorPopover)
        const popW = colorPopover.offsetWidth || 126
        const popH = colorPopover.offsetHeight || 100
        const clampedLeft = Math.max(8, Math.min(rect.left - 36, window.innerWidth - popW - 10))
        const clampedTop = rect.bottom + 6 + popH > window.innerHeight
          ? Math.max(8, rect.top - popH - 6)
          : rect.bottom + 6
        colorPopover.style.left = `${clampedLeft}px`
        colorPopover.style.top = `${clampedTop}px`
      },
      { active: Boolean(curBg) }
    )

    // Visual merge / split (persisted in metadata comment; underlying GFM grid stays valid)
    const activeMerge = findMergeAt(ctx.meta?.merges, ctx.rowIndex, ctx.colIndex)
    mk('⊞→', zh ? '向右合并单元格' : 'Merge right', () => {
      const next = expandTableMerge(ctx.meta, {
        r: ctx.rowIndex,
        c: ctx.colIndex,
        direction: 'right',
        rowCount: ctx.rowCount,
        colCount: ctx.colCount
      })
      writeTableMeta(view, ctx.tablePos, next, onEdit)
      scheduleRefresh()
    }, { disabled: (activeMerge ? activeMerge.c + activeMerge.cs : ctx.colIndex + 1) >= ctx.colCount })
    mk('⊞↓', zh ? '向下合并单元格' : 'Merge down', () => {
      const next = expandTableMerge(ctx.meta, {
        r: ctx.rowIndex,
        c: ctx.colIndex,
        direction: 'down',
        rowCount: ctx.rowCount,
        colCount: ctx.colCount
      })
      writeTableMeta(view, ctx.tablePos, next, onEdit)
      scheduleRefresh()
    }, { disabled: ctx.rowIndex === 0 || (activeMerge ? activeMerge.r + activeMerge.rs : ctx.rowIndex + 1) >= ctx.rowCount })
    if (activeMerge) {
      mk('⊟', zh ? '拆分合并单元格' : 'Split cell', () => {
        const next = splitTableMerge(ctx.meta, ctx.rowIndex, ctx.colIndex)
        writeTableMeta(view, ctx.tablePos, next, onEdit)
        scheduleRefresh()
      }, { active: true })
    }
    sp()

    // Distribute equal widths + reset sizing
    mk('⟺', zh ? '平均分布列宽' : 'Distribute columns evenly', () => {
      const containerW = Math.max(240, Math.round((activeTableEl?.parentElement?.clientWidth || view.dom.clientWidth) - 8))
      const perCol = Math.max(60, Math.round(containerW / Math.max(1, ctx.colCount)))
      const cols = Array.from({ length: ctx.colCount }, () => perCol)
      writeTableMeta(view, ctx.tablePos, { ...(ctx.meta || {}), cols, width: '100%' }, onEdit)
      scheduleRefresh()
    })
    mk('↺', zh ? '重置宽高与样式（恢复纯 GFM）' : 'Reset table layout', () => {
      writeTableMeta(view, ctx.tablePos, null, onEdit)
      scheduleRefresh()
    }, { disabled: !ctx.meta })
    mk('🗑', zh ? '删除整个表格' : 'Delete table', () => {
      if (ctx.metaPos != null) {
        writeTableMeta(view, ctx.tablePos, null, onEdit)
      }
      const nextCtx = findActiveTableContext(view)
      if (nextCtx) {
        onEdit?.()
        deleteTable(view.state, (tr) => view.dispatch(tr), view)
      }
      hideOverlays()
    }, { danger: true })

    // Live dim readout
    const infoTag = document.createElement('span')
    infoTag.className = 'qm-tb-info'
    infoTag.textContent = `${ctx.rowCount}×${ctx.colCount}`
    toolbar.appendChild(infoTag)
  }

  const positionOverlays = () => {
    const view = getView?.()
    if (!view || !host.isConnected || dragging) {
      if (!dragging) hideOverlays()
      return
    }
    // Table styles are rendered declaratively via ProseMirror Decoration.node in
    // editor-block-layout.js (immune to ProseMirror DOMObserver / Vue node view resets).
    if (host.offsetParent === null || host.getClientRects().length === 0 || (canEdit && !canEdit())) {
      hideOverlays()
      return
    }

    const ctx = findActiveTableContext(view)
    if (!ctx) {
      hideOverlays()
      return
    }
    const dom = view.nodeDOM(ctx.tablePos)
    const tableEl = findRealTableElement(dom)
    if (!tableEl || !tableEl.isConnected) {
      hideOverlays()
      return
    }
    const scrollEl = host.closest('.editor-scroll')
    const scrollRect = scrollEl?.getBoundingClientRect() || { top: 0, bottom: window.innerHeight, left: 0, right: window.innerWidth, width: window.innerWidth, height: window.innerHeight }
    const rect = tableEl.getBoundingClientRect()
    if (
      scrollRect.width === 0 ||
      scrollRect.height === 0 ||
      rect.width === 0 ||
      rect.height === 0 ||
      rect.bottom < scrollRect.top ||
      rect.top > scrollRect.bottom
    ) {
      hideOverlays()
      return
    }

    activeTableEl = tableEl
    activeTablePos = ctx.tablePos
    buildToolbarButtons(view, ctx)

    toolbar.hidden = false
    const tbW = toolbar.offsetWidth || 420
    const tbH = toolbar.offsetHeight || 30
    const clampedLeft = Math.max(scrollRect.left + 8, Math.min(rect.left, window.innerWidth - tbW - 12))
    const aboveTop = rect.top - tbH - 8
    const finalTop = aboveTop >= scrollRect.top + 4 ? aboveTop : Math.max(scrollRect.top + 6, Math.min(rect.bottom + 6, window.innerHeight - tbH - 8))
    toolbar.style.left = `${clampedLeft}px`
    toolbar.style.top = `${finalTop}px`

    const zh = isZhLocale(getT)
    addRowStrip.textContent = zh ? '+ 插入行' : '+ Add row'
    addRowStrip.title = zh ? '在表格末尾一键插入新行' : 'Append row'
    addRowStrip.style.left = `${Math.max(scrollRect.left + 4, rect.left)}px`
    addRowStrip.style.top = `${rect.bottom + 3}px`
    addRowStrip.style.width = `${Math.min(rect.width, scrollRect.right - Math.max(scrollRect.left + 4, rect.left) - 12)}px`
    addRowStrip.hidden = rect.bottom + 24 > scrollRect.bottom

    addColStrip.title = zh ? '在表格右侧一键插入新列' : 'Append column'
    addColStrip.style.left = `${Math.min(rect.right + 3, scrollRect.right - 22)}px`
    addColStrip.style.top = `${Math.max(scrollRect.top + 4, rect.top)}px`
    addColStrip.style.height = `${Math.max(28, Math.min(rect.bottom, scrollRect.bottom) - Math.max(scrollRect.top + 4, rect.top))}px`
    addColStrip.hidden = rect.right + 22 > scrollRect.right
  }

  let refreshTimer = 0
  const scheduleRefresh = () => {
    if (refreshTimer) window.clearTimeout(refreshTimer)
    refreshTimer = window.setTimeout(() => {
      refreshTimer = 0
      positionOverlays()
    }, 16)
  }

  // Edge hit-testing for dragging column width & row height.
  // Supports hovering either side of an inner cell divider AND transparently
  // pierces Crepe's `.line-handle` overlay sitting on top of cell borders.
  const EDGE_TOL = 6
  const matchCellEdge = (cell, tableEl, clientX, clientY) => {
    const tr = cell.parentElement
    if (!tableEl || !tr) return null
    const rect = cell.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return null
    const cells = [...tr.children].filter((el) => el.tagName === 'TD' || el.tagName === 'TH')
    const colIdx = cells.indexOf(cell)
    const rows = getAllRows(tableEl)
    const rowIdx = rows.indexOf(tr)
    if (colIdx < 0 || rowIdx < 0) return null

    if (clientY >= rect.top - EDGE_TOL && clientY <= rect.bottom + EDGE_TOL) {
      if (Math.abs(clientX - rect.right) <= EDGE_TOL) {
        return { type: 'col', tableEl, index: colIdx + Math.max(0, (cell.colSpan || 1) - 1), cell }
      }
      if (colIdx > 0 && Math.abs(clientX - rect.left) <= EDGE_TOL) {
        return { type: 'col', tableEl, index: colIdx - 1, cell: cells[colIdx - 1] }
      }
    }
    if (clientX >= rect.left - EDGE_TOL && clientX <= rect.right + EDGE_TOL) {
      if (Math.abs(clientY - rect.bottom) <= EDGE_TOL) {
        return { type: 'row', tableEl, index: rowIdx + Math.max(0, (cell.rowSpan || 1) - 1), tr }
      }
      if (rowIdx > 0 && Math.abs(clientY - rect.top) <= EDGE_TOL) {
        return { type: 'row', tableEl, index: rowIdx - 1, tr: rows[rowIdx - 1] }
      }
    }
    return null
  }

  const detectEdge = (event) => {
    const target = event.target
    if (!target || target.closest?.('.qm-editor-ui, .drag-preview')) return null
    const cell = target.closest?.('.milkdown-table-block td, .milkdown-table-block th')
    if (cell && host.contains(cell)) {
      return matchCellEdge(cell, cell.closest('table'), event.clientX, event.clientY)
    }
    // Crepe places `.line-handle` (and its circular `.add-button` svg) directly
    // on top of hovered cell borders inside `.milkdown-table-block`. Fall back
    // to matching the underlying table's cell border coordinates.
    const block = target.closest?.('.milkdown-table-block')
    if (!block || !host.contains(block) || target.closest?.('.cell-handle, .button-group')) return null
    const tableEl = findRealTableElement(block)
    if (!tableEl) return null
    const tRect = tableEl.getBoundingClientRect()
    if (
      event.clientX < tRect.left - EDGE_TOL ||
      event.clientX > tRect.right + EDGE_TOL ||
      event.clientY < tRect.top - EDGE_TOL ||
      event.clientY > tRect.bottom + EDGE_TOL
    ) {
      return null
    }
    for (const row of getAllRows(tableEl)) {
      const rr = row.getBoundingClientRect()
      if (event.clientY < rr.top - EDGE_TOL || event.clientY > rr.bottom + EDGE_TOL) continue
      for (const c of row.children) {
        if (c.tagName !== 'TD' && c.tagName !== 'TH') continue
        const hit = matchCellEdge(c, tableEl, event.clientX, event.clientY)
        if (hit) return hit
      }
    }
    return null
  }

  const onPointerMove = (e) => {
    if (dragging || (canEdit && !canEdit())) return
    const edge = detectEdge(e)
    hoveredEdge = edge
    if (edge?.type === 'col') host.style.cursor = 'col-resize'
    else if (edge?.type === 'row') host.style.cursor = 'row-resize'
    else if (host.style.cursor === 'col-resize' || host.style.cursor === 'row-resize') host.style.cursor = ''
  }

  const onPointerDown = (e) => {
    if (e.button !== 0 || (canEdit && !canEdit())) return
    const edge = detectEdge(e) || hoveredEdge
    if (!edge) return
    // Re-verify cursor is truly near that edge
    if (!detectEdge(e)) return
    const view = getView?.()
    if (!view) return
    const tablePos = findTablePosByDom(view, edge.tableEl)
    if (tablePos == null) return
    const info = getTableInfoAtDoc(view.state.doc, tablePos)
    if (!info) return

    const onAddBtn = Boolean(e.target?.closest?.('.line-handle .add-button'))
    if (!onAddBtn) {
      e.preventDefault()
      e.stopPropagation()
    }
    let moved = false
    const suppressNextClick = () => {
      const swallow = (ce) => {
        ce.preventDefault()
        ce.stopPropagation()
      }
      window.addEventListener('click', swallow, { capture: true, once: true })
      window.setTimeout(() => window.removeEventListener('click', swallow, true), 200)
    }

    const startX = e.clientX
    const startY = e.clientY
    const rows = getAllRows(edge.tableEl)
    const headerCells = rows[0] ? [...rows[0].children].filter((el) => el.tagName === 'TD' || el.tagName === 'TH') : []

    if (edge.type === 'col') {
      const startWidths = headerCells.map((c, idx) => info.meta?.cols?.[idx] || Math.max(48, Math.round(c.getBoundingClientRect().width)))
      let nextW = startWidths[edge.index] || 120
      const onMove = (me) => {
        if (!moved) {
          if (Math.abs(me.clientX - startX) < 3) return
          moved = true
          dragging = true
          toolbar.hidden = true
          addRowStrip.hidden = true
          addColStrip.hidden = true
          sizeBadge.hidden = false
        }
        nextW = Math.max(44, Math.min(1000, Math.round((startWidths[edge.index] || 120) + (me.clientX - startX))))
        const nextCols = [...startWidths]
        nextCols[edge.index] = nextW
        applyTableMetaToDom(edge.tableEl, { ...(info.meta || {}), cols: nextCols })
        sizeBadge.textContent = `${isZhLocale(getT) ? '列宽' : 'Col'} ${edge.index + 1}: ${nextW} px`
        sizeBadge.style.left = `${me.clientX + 12}px`
        sizeBadge.style.top = `${me.clientY - 26}px`
      }
      const onUp = () => {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        window.removeEventListener('pointercancel', onUp)
        const wasDragging = moved
        dragging = false
        host.style.cursor = ''
        sizeBadge.hidden = true
        if (wasDragging) {
          if (onAddBtn) suppressNextClick()
          if (nextW !== startWidths[edge.index]) {
            const nextCols = [...startWidths]
            nextCols[edge.index] = nextW
            writeTableMeta(view, tablePos, { ...(info.meta || {}), cols: nextCols }, onEdit)
          }
          scheduleRefresh()
        }
      }
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
      window.addEventListener('pointercancel', onUp)
    } else if (edge.type === 'row') {
      const startHeights = rows.map((tr, idx) => info.meta?.rows?.[idx] || Math.max(28, Math.round(tr.getBoundingClientRect().height)))
      let nextH = startHeights[edge.index] || 36
      const onMove = (me) => {
        if (!moved) {
          if (Math.abs(me.clientY - startY) < 3) return
          moved = true
          dragging = true
          toolbar.hidden = true
          addRowStrip.hidden = true
          addColStrip.hidden = true
          sizeBadge.hidden = false
        }
        nextH = Math.max(26, Math.min(500, Math.round((startHeights[edge.index] || 36) + (me.clientY - startY))))
        const nextRows = [...(info.meta?.rows || Array(rows.length).fill(null))]
        while (nextRows.length < rows.length) nextRows.push(null)
        nextRows[edge.index] = nextH
        applyTableMetaToDom(edge.tableEl, { ...(info.meta || {}), rows: nextRows })
        sizeBadge.textContent = `${isZhLocale(getT) ? '行高' : 'Row'} ${edge.index + 1}: ${nextH} px`
        sizeBadge.style.left = `${me.clientX + 12}px`
        sizeBadge.style.top = `${me.clientY - 26}px`
      }
      const onUp = () => {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        window.removeEventListener('pointercancel', onUp)
        const wasDragging = moved
        dragging = false
        host.style.cursor = ''
        sizeBadge.hidden = true
        if (wasDragging) {
          if (onAddBtn) suppressNextClick()
          if (nextH !== startHeights[edge.index]) {
            const nextRows = [...(info.meta?.rows || Array(rows.length).fill(null))]
            while (nextRows.length < rows.length) nextRows.push(null)
            nextRows[edge.index] = nextH
            writeTableMeta(view, tablePos, { ...(info.meta || {}), rows: nextRows }, onEdit)
          }
          scheduleRefresh()
        }
      }
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
      window.addEventListener('pointercancel', onUp)
    }
  }

  const isOverlayTarget = (target) => Boolean(
    target && (
      toolbar.contains(target) ||
      addRowStrip.contains(target) ||
      addColStrip.contains(target) ||
      colorPopover?.contains(target)
    )
  )

  const onOutsideClick = (e) => {
    if (colorPopover && !colorPopover.contains(e.target) && !toolbar.contains(e.target)) {
      closeColorPopover()
    }
    if (!host.contains(e.target) && !isOverlayTarget(e.target)) {
      scheduleRefresh()
    }
  }

  const onDocClickOrFocus = (e) => {
    if (isOverlayTarget(e.target)) return
    if (host.offsetParent === null || host.getClientRects().length === 0) {
      hideOverlays()
      return
    }
    if (!host.contains(e.target)) {
      scheduleRefresh()
    }
  }

  const observer = new MutationObserver(() => {
    if (!dragging) scheduleRefresh()
  })
  observer.observe(host, { childList: true, subtree: true })

  // Watch ancestor containers (tab pane / editor-area / split wrapper) so hiding
  // the active editor via Settings, Home, tab switch, or Source mode immediately
  // dismisses floating body-level table overlays even without selectionchange.
  const visibilityObserver = new MutationObserver(() => {
    if (dragging) return
    if (host.offsetParent === null || host.getClientRects().length === 0) {
      hideOverlays()
    } else {
      scheduleRefresh()
    }
  })
  const paneRoot = host.closest('.pane-center') || document.body
  for (let el = host; el && el !== document.documentElement; el = el.parentElement) {
    visibilityObserver.observe(el, { attributes: true, attributeFilter: ['style', 'class', 'hidden'] })
    if (el === paneRoot) break
  }

  const scrollEl = host.closest('.editor-scroll')
  host.addEventListener('pointermove', onPointerMove, true)
  host.addEventListener('pointerdown', onPointerDown, true)
  host.addEventListener('keyup', scheduleRefresh)
  host.addEventListener('click', scheduleRefresh)
  document.addEventListener('selectionchange', scheduleRefresh)
  document.addEventListener('mousedown', onOutsideClick, true)
  document.addEventListener('click', onDocClickOrFocus, true)
  document.addEventListener('focusin', onDocClickOrFocus, true)
  scrollEl?.addEventListener('scroll', scheduleRefresh, { passive: true })
  window.addEventListener('resize', scheduleRefresh, { passive: true })

  positionOverlays()
  const initTimer = window.setTimeout(positionOverlays, 150)

  cleanups.push(() => {
    window.clearTimeout(initTimer)
    if (refreshTimer) window.clearTimeout(refreshTimer)
    observer.disconnect()
    visibilityObserver.disconnect()
    host.style.cursor = ''
    host.removeEventListener('pointermove', onPointerMove, true)
    host.removeEventListener('pointerdown', onPointerDown, true)
    host.removeEventListener('keyup', scheduleRefresh)
    host.removeEventListener('click', scheduleRefresh)
    document.removeEventListener('selectionchange', scheduleRefresh)
    document.removeEventListener('mousedown', onOutsideClick, true)
    document.removeEventListener('click', onDocClickOrFocus, true)
    document.removeEventListener('focusin', onDocClickOrFocus, true)
    scrollEl?.removeEventListener('scroll', scheduleRefresh)
    window.removeEventListener('resize', scheduleRefresh)
    closeColorPopover()
    toolbar.remove()
    addRowStrip.remove()
    addColStrip.remove()
    sizeBadge.remove()
  })
}
