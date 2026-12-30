// Word-style image layout, 8-handle free/locked-aspect resize, presets,
// visual framing (radius/border/shadow), caption editing, and one-click reset
// back to pure Markdown `![alt](src "caption")`.

import { NodeSelection } from '@milkdown/prose/state'
import {
  IMAGE_WIDTH_PRESETS,
  computeResizedImageBox,
  dimensionToPxNumber,
  isPlainDefaultImageLayout,
  normalizeDimension,
  parseImageHtml,
  serializeImageHtml
} from '../../../shared/image-layout.js'
import { isRelativePath, resolveToFileUrl } from './editor-images.js'

// Image CSS compensates page zoom. Convert client rectangles and drag
// deltas back to the unscaled dimensions stored in Markdown / HTML.
const documentScale = () => Number(document.documentElement.style.getPropertyValue('--hm-ui-zoom')) || 1

const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
const RADIUS_CYCLE = [0, 8, 16, 999]

function resolveDisplaySrc(src, docDir) {
  if (!src) return ''
  if (docDir && isRelativePath(src)) return resolveToFileUrl(docDir, src)
  return src
}

function labels(getT) {
  const isZh = (getT?.('settings.language') || '') === '语言' || (getT?.('tb.bold') || '').includes('粗')
  return isZh
    ? {
        left: '左对齐',
        center: '居中',
        right: '右对齐',
        floatLeft: '左环绕',
        floatRight: '右环绕',
        original: '原始',
        width: '宽(px)',
        height: '高(px)',
        lockOn: '纵横比已锁定（拖拽按 Shift 临时解锁）',
        lockOff: '自由缩放（已解锁纵横比）',
        radius: '圆角',
        border: '边框',
        shadow: '阴影',
        caption: '题注',
        captionPrompt: '输入图片说明（留空移除）：',
        reset: '重置为纯 Markdown'
      }
    : {
        left: 'Align left',
        center: 'Center',
        right: 'Align right',
        floatLeft: 'Wrap left',
        floatRight: 'Wrap right',
        original: 'Auto',
        width: 'W (px)',
        height: 'H (px)',
        lockOn: 'Aspect ratio locked (hold Shift while dragging to unlock)',
        lockOff: 'Free aspect ratio (unlocked)',
        radius: 'Corner radius',
        border: 'Border',
        shadow: 'Shadow',
        caption: 'Caption',
        captionPrompt: 'Image caption (leave blank to clear):',
        reset: 'Reset to plain Markdown'
      }
}

function btn(html, title, onClick, active = false, extraClass = '') {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = `qm-img-btn${active ? ' is-active' : ''}${extraClass ? ' ' + extraClass : ''}`
  b.title = title
  b.setAttribute('aria-label', title)
  b.innerHTML = html
  b.addEventListener('mousedown', (e) => {
    e.preventDefault()
    e.stopPropagation()
  })
  b.addEventListener('click', (e) => {
    e.preventDefault()
    e.stopPropagation()
    onClick(e)
  })
  return b
}

function sep() {
  const d = document.createElement('span')
  d.className = 'qm-img-sep'
  return d
}

function buildImageToolbar({ layout, imgEl, onChange, onReset, getT }) {
  const L = labels(getT)
  const bar = document.createElement('div')
  bar.className = 'qm-img-toolbar qm-editor-ui'
  bar.contentEditable = 'false'
  bar.addEventListener('mousedown', (e) => {
    if (e.target.tagName !== 'INPUT') e.preventDefault()
    e.stopPropagation()
  })
  bar.addEventListener('click', (e) => e.stopPropagation())

  // Alignment & text wrap
  const alignDefs = [
    ['left', L.left, '<svg viewBox="0 0 16 16"><path d="M2 3h12M2 7h8M2 11h10M2 14h6"/></svg>'],
    ['center', L.center, '<svg viewBox="0 0 16 16"><path d="M2 3h12M4 7h8M3 11h10M5 14h6"/></svg>'],
    ['right', L.right, '<svg viewBox="0 0 16 16"><path d="M2 3h12M6 7h8M4 11h10M8 14h6"/></svg>'],
    ['float-left', L.floatLeft, '<svg viewBox="0 0 16 16"><rect x="2" y="3" width="6" height="6" rx="1"/><path d="M10 4h4M10 7h4M2 12h12"/></svg>'],
    ['float-right', L.floatRight, '<svg viewBox="0 0 16 16"><rect x="8" y="3" width="6" height="6" rx="1"/><path d="M2 4h4M2 7h4M2 12h12"/></svg>']
  ]
  for (const [id, title, svg] of alignDefs) {
    bar.appendChild(btn(svg, title, () => onChange({ ...layout, align: id }), layout.align === id))
  }
  bar.appendChild(sep())

  // Width percentage presets + Auto
  for (const p of IMAGE_WIDTH_PRESETS) {
    bar.appendChild(
      btn(
        `<span>${p.label}</span>`,
        p.label,
        () => onChange({ ...layout, width: p.value, height: '', aspectLocked: true }),
        layout.width === p.value,
        'qm-img-btn-text'
      )
    )
  }
  bar.appendChild(
    btn(
      `<span>${L.original}</span>`,
      L.original,
      () => onChange({ ...layout, width: '', height: '', aspectLocked: true }),
      !layout.width && !layout.height,
      'qm-img-btn-text'
    )
  )
  bar.appendChild(sep())

  // Numeric W x H inputs + aspect lock toggle
  const curW = dimensionToPxNumber(layout.width) || Math.round(imgEl?.getBoundingClientRect().width * documentScale() || imgEl?.naturalWidth || 0)
  const curH = dimensionToPxNumber(layout.height) || Math.round(imgEl?.getBoundingClientRect().height * documentScale() || imgEl?.naturalHeight || 0)
  const naturalRatio =
    imgEl?.naturalWidth > 0 && imgEl?.naturalHeight > 0
      ? imgEl.naturalWidth / imgEl.naturalHeight
      : curW > 0 && curH > 0
        ? curW / curH
        : 1

  const wInput = document.createElement('input')
  wInput.type = 'number'
  wInput.min = '24'
  wInput.max = '4096'
  wInput.className = 'qm-img-dim-input'
  wInput.title = L.width
  wInput.placeholder = 'W'
  wInput.value = curW ? String(curW) : ''

  const times = document.createElement('span')
  times.className = 'qm-img-dim-x'
  times.textContent = '×'

  const hInput = document.createElement('input')
  hInput.type = 'number'
  hInput.min = '24'
  hInput.max = '4096'
  hInput.className = 'qm-img-dim-input'
  hInput.title = L.height
  hInput.placeholder = 'H'
  hInput.value = curH ? String(curH) : ''

  let dimCommitted = false
  const commitDim = (source) => {
    if (dimCommitted) return
    const wVal = normalizeDimension(wInput.value, { allowPercent: false })
    const hVal = normalizeDimension(hInput.value, { allowPercent: false })
    if (layout.aspectLocked) {
      if (source === 'h' && hVal) {
        dimCommitted = true
        const pxH = dimensionToPxNumber(hVal)
        const pxW = Math.max(24, Math.round(pxH * naturalRatio))
        onChange({ ...layout, width: `${pxW}px`, height: '', aspectLocked: true })
      } else if (wVal) {
        dimCommitted = true
        onChange({ ...layout, width: wVal, height: '', aspectLocked: true })
      }
    } else {
      dimCommitted = true
      onChange({
        ...layout,
        width: wVal || layout.width || (curW ? `${curW}px` : ''),
        height: hVal || layout.height || (curH ? `${curH}px` : ''),
        aspectLocked: false
      })
    }
  }
  wInput.addEventListener('keydown', (e) => {
    e.stopPropagation()
    if (e.key === 'Enter') { e.preventDefault(); commitDim('w') }
  })
  hInput.addEventListener('keydown', (e) => {
    e.stopPropagation()
    if (e.key === 'Enter') { e.preventDefault(); commitDim('h') }
  })
  wInput.addEventListener('change', () => commitDim('w'))
  hInput.addEventListener('change', () => commitDim('h'))

  const lockSvg = layout.aspectLocked
    ? '<svg viewBox="0 0 16 16"><rect x="3.5" y="7" width="9" height="6.5" rx="1.2"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/></svg>'
    : '<svg viewBox="0 0 16 16"><rect x="3.5" y="7" width="9" height="6.5" rx="1.2"/><path d="M5.5 7V5a2.5 2.5 0 0 1 4.8-1"/></svg>'

  bar.appendChild(wInput)
  bar.appendChild(times)
  bar.appendChild(hInput)
  bar.appendChild(
    btn(
      lockSvg,
      layout.aspectLocked ? L.lockOn : L.lockOff,
      () => {
        const nextLocked = !layout.aspectLocked
        if (nextLocked) {
          onChange({ ...layout, aspectLocked: true, height: '' })
        } else {
          const rect = imgEl?.getBoundingClientRect()
          const rw = dimensionToPxNumber(layout.width) || Math.round(rect?.width * documentScale() || 300)
          const rh = Math.round(rect?.height * documentScale() || rw / naturalRatio)
          onChange({ ...layout, aspectLocked: false, width: `${rw}px`, height: `${rh}px` })
        }
      },
      layout.aspectLocked
    )
  )
  bar.appendChild(sep())

  // Frame styles: radius / border / shadow / caption
  const curRadiusIdx = RADIUS_CYCLE.indexOf(layout.radius || 0)
  const nextRadius = RADIUS_CYCLE[(curRadiusIdx + 1) % RADIUS_CYCLE.length]
  bar.appendChild(
    btn(
      '<svg viewBox="0 0 16 16"><path d="M3 13V7a4 4 0 0 1 4-4h6"/></svg>',
      `${L.radius}: ${layout.radius >= 999 ? '50%' : `${layout.radius || 0}px`}`,
      () => onChange({ ...layout, radius: nextRadius }),
      (layout.radius || 0) > 0
    )
  )
  bar.appendChild(
    btn(
      '<svg viewBox="0 0 16 16"><rect x="2.5" y="2.5" width="11" height="11" rx="1.5"/></svg>',
      L.border,
      () => onChange({ ...layout, border: !layout.border }),
      layout.border
    )
  )
  bar.appendChild(
    btn(
      '<svg viewBox="0 0 16 16"><rect x="2" y="2" width="9" height="9" rx="1.5"/><path d="M6 13.5h7a1 1 0 0 0 1-1v-7"/></svg>',
      L.shadow,
      () => onChange({ ...layout, shadow: !layout.shadow }),
      layout.shadow
    )
  )

  // Inline caption editor toggle (mounted on document.body with fixed coords so
  // .qm-img-toolbar horizontal scrolling never clips the popover vertically).
  let capPopover = null
  const closeCapPopover = () => {
    capPopover?.remove()
    capPopover = null
    bar._capPopover = null
  }
  bar._cleanup = closeCapPopover
  bar.appendChild(
    btn(
      '<svg viewBox="0 0 16 16"><rect x="2" y="2.5" width="12" height="7.5" rx="1"/><path d="M4 13h8"/></svg>',
      L.caption,
      (ev) => {
        if (capPopover) {
          closeCapPopover()
          return
        }
        const anchorRect = (ev?.currentTarget || bar).getBoundingClientRect()
        capPopover = document.createElement('div')
        capPopover.className = 'qm-img-caption-pop qm-editor-ui'
        const inp = document.createElement('input')
        inp.type = 'text'
        inp.value = layout.caption || ''
        inp.placeholder = L.captionPrompt
        inp.addEventListener('keydown', (kev) => {
          kev.stopPropagation()
          if (kev.key === 'Enter') {
            kev.preventDefault()
            const val = inp.value.trim()
            closeCapPopover()
            onChange({ ...layout, caption: val })
          } else if (kev.key === 'Escape') {
            closeCapPopover()
          }
        })
        const ok = document.createElement('button')
        ok.type = 'button'
        ok.textContent = '✓'
        ok.addEventListener('click', (cev) => {
          cev.preventDefault()
          cev.stopPropagation()
          const val = inp.value.trim()
          closeCapPopover()
          onChange({ ...layout, caption: val })
        })
        capPopover.append(inp, ok)
        document.body.appendChild(capPopover)
        bar._capPopover = capPopover
        const popW = capPopover.offsetWidth || 260
        const popH = capPopover.offsetHeight || 38
        const left = Math.max(8, Math.min(anchorRect.right - popW, window.innerWidth - popW - 10))
        const top = anchorRect.bottom + 6 + popH > window.innerHeight
          ? Math.max(8, anchorRect.top - popH - 6)
          : anchorRect.bottom + 6
        capPopover.style.left = `${left}px`
        capPopover.style.top = `${top}px`
        setTimeout(() => inp.focus(), 0)
      },
      Boolean(layout.caption)
    )
  )

  if (onReset) {
    bar.appendChild(sep())
    bar.appendChild(
      btn(
        '<svg viewBox="0 0 16 16"><path d="M3.5 8a4.5 4.5 0 1 0 1.3-3.2L3 6.5M3 3v3.5h3.5"/></svg>',
        L.reset,
        onReset
      )
    )
  }

  return bar
}

// Keep floating image toolbar clamped within the visible editor pane horizontally
// and flip below the image if there isn't enough room above it (e.g. narrow floated images).
function positionImageToolbar(bar, anchorEl) {
  if (!bar || !anchorEl) return
  const scrollEl = anchorEl.closest?.('.editor-scroll') || document.querySelector('.editor-scroll')
  const bounds = scrollEl && scrollEl.getBoundingClientRect().width > 0
    ? scrollEl.getBoundingClientRect()
    : { left: 0, right: window.innerWidth, top: 0, bottom: window.innerHeight }
  const anchorRect = anchorEl.getBoundingClientRect()
  const tbW = bar.offsetWidth || 580
  const tbH = bar.offsetHeight || 34
  const minLeft = Math.max(8, bounds.left + 8)
  const maxLeft = Math.max(minLeft, Math.min(bounds.right, window.innerWidth) - tbW - 10)
  const desiredLeft = anchorRect.left + anchorRect.width / 2 - tbW / 2
  const clampedLeft = Math.max(minLeft, Math.min(desiredLeft, maxLeft))
  const shiftX = clampedLeft - anchorRect.left
  bar.style.left = `${shiftX}px`
  bar.style.transform = 'none'
  const minTop = Math.max(8, bounds.top + 4)
  const maxBottom = Math.min(bounds.bottom, window.innerHeight) - 4
  if (anchorRect.top - tbH - 10 >= minTop) {
    bar.style.top = 'auto'
    bar.style.bottom = 'calc(100% + 10px)'
  } else if (anchorRect.bottom + 10 + tbH <= maxBottom) {
    bar.style.bottom = 'auto'
    bar.style.top = 'calc(100% + 10px)'
  } else {
    // Very tall image filling the viewport: pin inside its top visible edge.
    bar.style.bottom = 'auto'
    bar.style.top = `${Math.max(8, minTop - anchorRect.top + 8)}px`
  }
}

// Keep only one active selected managed image across the editor.
let activeDeselect = null
function setActiveImage(deselectFn) {
  if (activeDeselect && activeDeselect !== deselectFn) activeDeselect()
  activeDeselect = deselectFn
}

export function renderManagedImageNodeView(value, view, getPos, options = {}) {
  const layout = parseImageHtml(value)
  if (!layout) return null
  const { getDocDir, onEdit, canEdit, getT } = options
  const docDir = getDocDir?.() || null

  let alone = true
  try {
    const pos = typeof getPos === 'function' ? getPos() : null
    if (Number.isFinite(pos)) alone = view.state.doc.resolve(pos).parent.childCount === 1
  } catch { /* fallback block */ }

  const dom = document.createElement(alone ? 'div' : 'span')
  dom.className = `qm-img-node hm-html-${alone ? 'block' : 'inline'} qm-img-align-${layout.align}`
  dom.setAttribute('data-type', 'html')
  dom.setAttribute('data-value', value)
  dom.setAttribute('data-qm-align', layout.align)
  dom.contentEditable = 'false'

  // Apply wrap/align inline styles onto exportable wrapper so PDF/HTML clones match 1:1.
  if (layout.align === 'float-left') {
    dom.style.float = 'left'
    dom.style.margin = '0.35em 1.25em 0.6em 0'
    dom.style.maxWidth = '65%'
  } else if (layout.align === 'float-right') {
    dom.style.float = 'right'
    dom.style.margin = '0.35em 0 0.6em 1.25em'
    dom.style.maxWidth = '65%'
  } else if (alone) {
    dom.style.textAlign = layout.align
  }

  const stage = document.createElement(alone ? 'figure' : 'span')
  stage.className = 'qm-img-stage'
  if (alone) {
    stage.style.margin = '0'
    stage.style.display = 'inline-block'
    stage.style.position = 'relative'
    stage.style.maxWidth = '100%'
  }

  const img = document.createElement('img')
  img.src = resolveDisplaySrc(layout.src, docDir)
  img.setAttribute('data-qm-raw-src', layout.src)
  if (layout.alt) img.alt = layout.alt
  img.draggable = false
  if (layout.width) img.style.width = layout.width
  if (layout.height && !layout.aspectLocked) {
    img.style.height = layout.height
    img.style.objectFit = 'fill'
  } else if (layout.width) {
    img.style.height = 'auto'
  }
  img.style.maxWidth = '100%'
  img.style.display = 'block'
  if (layout.radius > 0) img.style.borderRadius = layout.radius >= 999 ? '50%' : `${layout.radius}px`
  if (layout.border) img.style.border = '1px solid rgba(128, 128, 128, 0.45)'
  if (layout.shadow) img.style.boxShadow = '0 10px 28px rgba(0, 0, 0, 0.18)'

  stage.appendChild(img)

  if (alone && layout.caption) {
    const cap = document.createElement('figcaption')
    cap.className = 'qm-img-caption'
    cap.textContent = layout.caption
    stage.appendChild(cap)
  }

  const badge = document.createElement('span')
  badge.className = 'qm-img-size-badge qm-editor-ui'
  badge.hidden = true
  stage.appendChild(badge)

  let toolbarEl = null
  let selected = false

  const commitLayout = (nextLayout, reset = false) => {
    if (canEdit && !canEdit()) return
    const pos = typeof getPos === 'function' ? getPos() : null
    if (!Number.isFinite(pos)) return
    const { state } = view
    const htmlType = state.schema.nodes.html
    if (!htmlType) return
    onEdit?.()
    if (alone && (reset || isPlainDefaultImageLayout(nextLayout)) && state.schema.nodes['image-block']) {
      const $pos = state.doc.resolve(pos)
      if ($pos.parent.type.name === 'paragraph' && $pos.parent.childCount === 1) {
        const paraPos = $pos.before($pos.depth)
        const imgBlock = state.schema.nodes['image-block'].create({
          src: nextLayout.src,
          alt: nextLayout.alt || '',
          caption: nextLayout.caption || '',
          ratio: 1
        })
        view.dispatch(state.tr.replaceWith(paraPos, paraPos + $pos.parent.nodeSize, imgBlock))
        return
      }
    }
    const nextHtml = serializeImageHtml(nextLayout)
    if (nextHtml === value) return
    view.dispatch(state.tr.setNodeMarkup(pos, htmlType, { value: nextHtml }))
  }

  const resetToMarkdown = () => {
    commitLayout({
      src: layout.src,
      alt: layout.alt,
      caption: layout.caption,
      width: '',
      height: '',
      aspectLocked: true,
      align: 'left',
      radius: 0,
      border: false,
      shadow: false
    }, true)
  }

  // 8 resize handles (corners + edges)
  for (const h of HANDLES) {
    const el = document.createElement('span')
    el.className = `qm-img-handle qm-img-handle-${h} qm-editor-ui`
    el.dataset.handle = h
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || (canEdit && !canEdit())) return
      e.preventDefault()
      e.stopPropagation()
      const rect = img.getBoundingClientRect()
      const scale = documentScale()
      const startW = rect.width * scale || img.naturalWidth || 240
      const startH = rect.height * scale || img.naturalHeight || 160
      const naturalRatio =
        img.naturalWidth > 0 && img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : startW / startH
      const startX = e.clientX
      const startY = e.clientY
      const containerW = Math.max(200, view.dom.clientWidth * scale - 24)
      let latest = { width: Math.round(startW), height: Math.round(startH) }
      let lastLocked = layout.aspectLocked

      el.setPointerCapture?.(e.pointerId)
      dom.classList.add('is-resizing')
      badge.hidden = false

      const onMove = (ev) => {
        const locked = ev.shiftKey ? !layout.aspectLocked : layout.aspectLocked
        lastLocked = locked
        latest = computeResizedImageBox({
          handle: h,
          startWidth: startW,
          startHeight: startH,
          dx: (ev.clientX - startX) * scale,
          dy: (ev.clientY - startY) * scale,
          aspectLocked: locked,
          naturalRatio,
          maxWidth: Math.max(containerW, 1400)
        })
        img.style.width = `${latest.width}px`
        if (locked) {
          img.style.height = 'auto'
          img.style.objectFit = ''
        } else {
          img.style.height = `${latest.height}px`
          img.style.objectFit = 'fill'
        }
        const ratioStr = (latest.width / Math.max(1, latest.height)).toFixed(2)
        badge.textContent = `${latest.width} × ${latest.height} px · ${ratioStr}:1${locked ? '' : ' (自由)'}`
      }

      const onUp = () => {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        window.removeEventListener('pointercancel', onUp)
        dom.classList.remove('is-resizing')
        badge.hidden = true
        if (Math.abs(latest.width - startW) < 2 && Math.abs(latest.height - startH) < 2) return
        commitLayout({
          ...layout,
          width: `${latest.width}px`,
          height: lastLocked ? '' : `${latest.height}px`,
          aspectLocked: lastLocked
        })
      }

      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
      window.addEventListener('pointercancel', onUp)
    })
    stage.appendChild(el)
  }

  const deselect = () => {
    if (!selected) return
    selected = false
    dom.classList.remove('is-selected')
    toolbarEl?._cleanup?.()
    toolbarEl?.remove()
    toolbarEl = null
    if (activeDeselect === deselect) activeDeselect = null
  }

  const select = () => {
    if (canEdit && !canEdit()) return
    if (selected) return
    setActiveImage(deselect)
    selected = true
    dom.classList.add('is-selected')
    toolbarEl?._cleanup?.()
    toolbarEl?.remove()
    toolbarEl = buildImageToolbar({
      layout,
      imgEl: img,
      onChange: (next) => {
        deselect()
        commitLayout(next)
      },
      onReset: alone ? () => { deselect(); resetToMarkdown() } : null,
      getT
    })
    stage.appendChild(toolbarEl)
    positionImageToolbar(toolbarEl, stage)
  }

  img.addEventListener('click', (e) => {
    if (e.detail >= 2) return // preserve double-click lightbox
    e.stopPropagation()
    select()
  })

  const onDocMouseDown = (e) => {
    if (!selected) return
    if (dom.contains(e.target) || toolbarEl?._capPopover?.contains(e.target)) return
    deselect()
  }
  document.addEventListener('mousedown', onDocMouseDown, true)

  dom.appendChild(stage)

  return {
    dom,
    ignoreMutation: () => true,
    stopEvent: (event) => {
      if (event.type === 'dblclick') return false
      return Boolean(event.target?.closest?.('.qm-editor-ui'))
    },
    destroy: () => {
      toolbarEl?._cleanup?.()
      document.removeEventListener('mousedown', onDocMouseDown, true)
      if (activeDeselect === deselect) activeDeselect = null
    }
  }
}

/**
 * Attach identical floating layout toolbar & drag-resize controls to standard
 * Markdown `image-block` nodes (`![alt](src)`). Pure Markdown stays untouched
 * until the user actually resizes or changes alignment/frame styling, at which
 * point the node atomically upgrades to standard single-line HTML `<p><img/></p>`.
 */
export function mountPlainImageLayoutControls({ host, getView, onEdit, canEdit, getT, cleanups }) {
  let overlay = null
  let activeImg = null
  let activeBlockPos = null

  let activeBar = null

  const dismiss = () => {
    activeBar?._cleanup?.()
    activeBar = null
    overlay?.remove()
    overlay = null
    activeImg?.classList.remove('qm-plain-img-selected')
    activeImg = null
    activeBlockPos = null
  }

  const findImageBlockPos = (view, imgEl) => {
    const blockEl = imgEl.closest('.milkdown-image-block')
    if (!blockEl) return null
    try {
      const pos = view.posAtDOM(blockEl, 0)
      const direct = view.state.doc.nodeAt(pos)
      if (direct?.type.name === 'image-block') return { pos, node: direct }
      const before = pos > 0 ? view.state.doc.nodeAt(pos - 1) : null
      if (before?.type.name === 'image-block') return { pos: pos - 1, node: before }
      const $p = view.state.doc.resolve(pos)
      for (let d = $p.depth; d >= 0; d--) {
        if ($p.node(d).type.name === 'image-block') return { pos: $p.before(d), node: $p.node(d) }
      }
    } catch { /* fallback scan */ }
    return null
  }

  const upgradeToManagedHtml = (view, found, nextLayout) => {
    if (!found || (canEdit && !canEdit())) return
    const { state } = view
    const htmlType = state.schema.nodes.html
    const paraType = state.schema.nodes.paragraph
    if (!htmlType || !paraType) return
    const curNode = state.doc.nodeAt(found.pos)
    if (!curNode || curNode.type.name !== 'image-block') return
    if (isPlainDefaultImageLayout({ ...nextLayout, caption: '' })) {
      // Clearing an existing Markdown title keeps the original alt text.
      const { alt, caption } = curNode.attrs
      if (nextLayout.caption === (caption === alt ? '' : caption)) return
      if (!nextLayout.caption) {
        onEdit?.()
        view.dispatch(state.tr.setNodeMarkup(found.pos, null, { ...curNode.attrs, caption: alt }))
        return
      }
    }
    onEdit?.()
    const htmlStr = serializeImageHtml(nextLayout)
    const para = paraType.create(null, htmlType.create({ value: htmlStr }))
    const tr = state.tr.replaceWith(found.pos, found.pos + curNode.nodeSize, para)
    try {
      tr.setSelection(NodeSelection.create(tr.doc, found.pos + 1))
    } catch { /* optional selection */ }
    view.dispatch(tr)
  }

  const positionOverlay = () => {
    if (!overlay || !activeImg || !activeImg.isConnected) {
      dismiss()
      return
    }
    const r = activeImg.getBoundingClientRect()
    const sr = host.closest('.editor-scroll')?.getBoundingClientRect()
    if (sr && sr.width > 0 && sr.height > 0) {
      if (r.bottom <= sr.top || r.top >= sr.bottom || r.right <= sr.left || r.left >= sr.right) {
        overlay.style.visibility = 'hidden'
        return
      }
      overlay.style.visibility = ''
      const top = Math.max(r.top, sr.top)
      const bottom = Math.min(r.bottom, sr.bottom)
      const left = Math.max(r.left, sr.left)
      const right = Math.min(r.right, sr.right)
      overlay.style.left = `${left}px`
      overlay.style.top = `${top}px`
      overlay.style.width = `${Math.max(0, right - left)}px`
      overlay.style.height = `${Math.max(0, bottom - top)}px`
      if (activeBar) positionImageToolbar(activeBar, overlay)
      return
    }
    overlay.style.left = `${r.left}px`
    overlay.style.top = `${r.top}px`
    overlay.style.width = `${r.width}px`
    overlay.style.height = `${r.height}px`
    if (activeBar) positionImageToolbar(activeBar, activeImg)
  }

  const onClick = (e) => {
    if (e.detail >= 2 || (canEdit && !canEdit())) return
    const img = e.target?.closest?.('.milkdown-image-block img')
    if (!img || !host.contains(img)) return
    const view = getView?.()
    if (!view) return
    const found = findImageBlockPos(view, img)
    if (!found) return

    dismiss()
    setActiveImage(dismiss)
    activeImg = img
    activeBlockPos = found
    img.classList.add('qm-plain-img-selected')

    const rawAlt = String(found.node.attrs.alt || '')
    const rawCap = String(found.node.attrs.caption || '')
    const baseLayout = {
      src: String(found.node.attrs.src || ''),
      alt: rawAlt,
      caption: rawCap && rawCap !== rawAlt ? rawCap : '',
      width: '',
      height: '',
      aspectLocked: true,
      align: 'left',
      radius: 0,
      border: false,
      shadow: false
    }

    overlay = document.createElement('div')
    overlay.className = 'qm-plain-img-overlay qm-editor-ui'

    const badge = document.createElement('span')
    badge.className = 'qm-img-size-badge qm-editor-ui'
    badge.hidden = true
    overlay.appendChild(badge)

    for (const h of HANDLES) {
      const handle = document.createElement('span')
      handle.className = `qm-img-handle qm-img-handle-${h} qm-editor-ui`
      handle.addEventListener('pointerdown', (ev) => {
        if (ev.button !== 0) return
        ev.preventDefault()
        ev.stopPropagation()
        const rect = img.getBoundingClientRect()
        const scale = documentScale()
        const startW = rect.width * scale || img.naturalWidth || 240
        const startH = rect.height * scale || img.naturalHeight || 160
        const naturalRatio =
          img.naturalWidth > 0 && img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : startW / startH
        const startX = ev.clientX
        const startY = ev.clientY
        const maxW = Math.max(view.dom.clientWidth * scale - 24, 1400)
        let latest = { width: Math.round(startW), height: Math.round(startH) }
        let lastLocked = true
        badge.hidden = false

        const onMove = (me) => {
          lastLocked = !me.shiftKey
          latest = computeResizedImageBox({
            handle: h,
            startWidth: startW,
            startHeight: startH,
            dx: (me.clientX - startX) * scale,
            dy: (me.clientY - startY) * scale,
            aspectLocked: lastLocked,
            naturalRatio,
            maxWidth: maxW
          })
          overlay.style.width = `${latest.width / scale}px`
          overlay.style.height = `${latest.height / scale}px`
          const ratioStr = (latest.width / Math.max(1, latest.height)).toFixed(2)
          badge.textContent = `${latest.width} × ${latest.height} px · ${ratioStr}:1${lastLocked ? '' : ' (自由)'}`
        }
        const onUp = () => {
          window.removeEventListener('pointermove', onMove)
          window.removeEventListener('pointerup', onUp)
          window.removeEventListener('pointercancel', onUp)
          badge.hidden = true
          const f = activeBlockPos
          dismiss()
          if (Math.abs(latest.width - startW) < 2 && Math.abs(latest.height - startH) < 2) return
          upgradeToManagedHtml(view, f, {
            ...baseLayout,
            width: `${latest.width}px`,
            height: lastLocked ? '' : `${latest.height}px`,
            aspectLocked: lastLocked
          })
        }
        window.addEventListener('pointermove', onMove)
        window.addEventListener('pointerup', onUp)
        window.addEventListener('pointercancel', onUp)
      })
      overlay.appendChild(handle)
    }

    const bar = buildImageToolbar({
      layout: baseLayout,
      imgEl: img,
      onChange: (next) => {
        const f = activeBlockPos
        dismiss()
        upgradeToManagedHtml(view, f, next)
      },
      onReset: null,
      getT
    })
    activeBar = bar
    overlay.appendChild(bar)
    document.body.appendChild(overlay)
    positionOverlay()
  }

  const onOutside = (e) => {
    if (!overlay) return
    if (overlay.contains(e.target) || activeBar?._capPopover?.contains(e.target) || e.target === activeImg) return
    dismiss()
  }
  const visibilityObserver = new MutationObserver(() => {
    if (overlay && (host.offsetParent === null || host.getClientRects().length === 0)) {
      dismiss()
    }
  })
  const paneRoot = host.closest('.pane-center') || document.body
  for (let el = host; el && el !== document.documentElement; el = el.parentElement) {
    visibilityObserver.observe(el, { attributes: true, attributeFilter: ['style', 'class', 'hidden'] })
    if (el === paneRoot) break
  }
  const scrollEl = host.closest('.editor-scroll')

  host.addEventListener('click', onClick, true)
  document.addEventListener('mousedown', onOutside, true)
  document.addEventListener('focusin', onOutside, true)
  scrollEl?.addEventListener('scroll', positionOverlay, { passive: true })
  window.addEventListener('resize', positionOverlay, { passive: true })

  cleanups.push(() => {
    dismiss()
    visibilityObserver.disconnect()
    host.removeEventListener('click', onClick, true)
    document.removeEventListener('mousedown', onOutside, true)
    document.removeEventListener('focusin', onOutside, true)
    scrollEl?.removeEventListener('scroll', positionOverlay)
    window.removeEventListener('resize', positionOverlay)
  })
}
