// Adapted from HorseMD 3e797a544bc32d32083139957f35464deb1e3fee (MIT),
// src/renderer/src/components/editor-markmap.js. Keep state on each mounted
// preview, never in the Markdown document or a shared last-active tab.
import { drawMarkmap, renderMarkmapForExport } from '../lib/markmap.js'

const maps = new WeakMap()

// Crepe owns this placeholder. Its toolbar scan supplies the full CodeMirror
// model once mounted, including the lines outside the current viewport.
export const markmapPreview = text => String(text || '').trim()
  ? '<div class="hm-markmap-host" contenteditable="false"></div>'
  : null

async function paint(host, state, focusId) {
  if (!host.isConnected || maps.get(host) !== state) return
  try {
    const drawn = await drawMarkmap(state.text, { folded: state.touched ? state.folded : null })
    if (!host.isConnected || maps.get(host) !== state) return
    if (!drawn) {
      showError(host, state.t('markmap.empty'))
      return
    }
    // Only our own SVG primitives are parsed, never the Markdown or raw HTML.
    const svg = new DOMParser().parseFromString(drawn.svg, 'image/svg+xml').documentElement
    if (svg.localName !== 'svg') throw new Error('Invalid diagram')
    svg.setAttribute('role', 'group')
    svg.setAttribute('aria-label', state.t('markmap.view'))
    svg.setAttribute('tabindex', '0')
    let focus
    for (const group of svg.querySelectorAll('g[transform][data-node-id]')) {
      const id = group.dataset.nodeId
      if (!drawn.branches.has(id)) continue
      group.classList.add('hm-markmap-branch')
      group.setAttribute('role', 'button')
      group.setAttribute('tabindex', '0')
      group.setAttribute('aria-label', group.textContent.trim() || state.t('markmap.branch'))
      group.setAttribute('aria-expanded', String(!drawn.folded.has(id)))
      if (id === focusId) focus = group
    }
    state.folded = drawn.folded
    host.replaceChildren(svg)
    focus?.focus({ preventScroll: true })
  } catch {
    if (maps.get(host) === state) showError(host, state.t('markmap.failed'))
  }
}

function showError(host, message) {
  const notice = host.ownerDocument.createElement('div')
  notice.className = 'hm-svg-code-error'
  notice.setAttribute('role', 'status')
  notice.textContent = message
  host.replaceChildren(notice)
}

export function refreshMarkmap(block, text, typing, t) {
  const host = block.querySelector('.preview .hm-markmap-host')
  if (!host || text == null) return
  const previous = maps.get(host)
  if (previous?.text === text) return
  clearTimeout(previous?.timer)
  const state = { text, t, folded: previous?.folded, touched: previous?.touched }
  maps.set(host, state)
  if (typing) state.timer = setTimeout(() => paint(host, state), 150)
  else void paint(host, state)
}

// Handle before the editor's generic "click an SVG to enlarge" handler.
// Fold controls work with the keyboard, and Enter on the map opens it in full.
export function interactMarkmap(event, setZoom) {
  const svg = event.target.closest?.('.preview svg.hm-markmap')
  if (!svg) return false
  const host = svg.closest('.hm-markmap-host')
  const state = maps.get(host)
  const key = event.type === 'keydown'
  if (!state || event.defaultPrevented || (key ? !['Enter', ' '].includes(event.key) : event.button !== 0)) return true
  event.preventDefault()
  event.stopPropagation()
  if (event.type === 'mousedown' || event.repeat) return true
  const branch = event.target.closest('.hm-markmap-branch')
  if (branch && state.folded) {
    const id = branch.dataset.nodeId
    const folded = new Set(state.folded)
    if (!folded.delete(id)) folded.add(id)
    const next = { ...state, folded, touched: true }
    maps.set(host, next)
    void paint(host, next, key ? id : null)
  } else if (key || event.detail === 2) {
    void renderMarkmapForExport(state.text).then(markup => {
      if (markup && maps.get(host) === state && svg.isConnected && svg.getClientRects().length) {
        setZoom({ type: 'img', src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(markup) })
      }
    })
  }
  return true
}
