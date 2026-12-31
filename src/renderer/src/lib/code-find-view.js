// Highlight offsets in CodeMirror itself so marks survive line virtualization.
// Adapted from HorseMD's editor-find.js. The surrounding editor still owns
// document changes, selection, history and scrolling.
import { StateEffect, StateField } from '@codemirror/state'
import { Decoration, EditorView } from '@codemirror/view'
import { paintFindHighlights, revealFoldedContent, scrollRangeIntoView } from '../find.js'

const setMarks = StateEffect.define()
const match = Decoration.mark({ class: 'hm-find-mark' })
const current = Decoration.mark({ class: 'hm-find-mark current' })
export const codeFindExtension = [
  StateField.define({
    create: () => Decoration.none,
    update(marks, tr) {
      for (const effect of tr.effects) if (effect.is(setMarks)) return effect.value
      return tr.docChanged ? Decoration.none : marks
    },
    provide: (field) => EditorView.decorations.from(field)
  }),
  EditorView.baseTheme({
    '.hm-find-mark': { backgroundColor: 'color-mix(in srgb, var(--accent) 30%, transparent)' },
    '.hm-find-mark.current': { backgroundColor: 'var(--accent)', color: '#fff' }
  })
]

function codeEditor(block) {
  const dom = block.dom.querySelector('.cm-editor')
  return dom && EditorView.findFromDOM(dom)
}

function paintBlock(block, hits, active) {
  const cm = codeEditor(block)
  if (!cm) return
  if (hits.length && (cm.composing || cm.state.doc.length !== block.node.content.size)) return
  const marks = hits.map((hit) => (hit === active ? current : match).range(hit.start, hit.end))
  cm.dispatch({ effects: setMarks.of(Decoration.set(marks)) })
}

const middle = (rect) => (rect.top + rect.bottom) / 2
function centerIfOutside(container, rect) {
  const page = container.getBoundingClientRect()
  if (rect.top >= page.top + 12 && rect.bottom <= page.bottom - 12) return false
  container.scrollTop += middle(rect) - middle(page)
  return true
}

// First use the model's estimated line position. After the viewport moves,
// CodeMirror can measure the actual line, including wrapping and folded blocks.
function revealCode(hit, scroller, live) {
  const { block, start } = hit
  revealFoldedContent(block.dom)
  let timer
  const stop = () => {
    clearTimeout(timer)
    scroller.removeEventListener('wheel', stop)
  }
  const settle = (remaining) => {
    if (!live() || !block.dom.isConnected) return stop()
    const cm = codeEditor(block)
    if (!cm || !cm.dom.offsetHeight) {
      centerIfOutside(scroller, block.dom.getBoundingClientRect())
      if (cm || !remaining) return stop()
    } else {
      if (start > cm.state.doc.length) return stop()
      const at = () => {
        const rect = cm.coordsAtPos(start)
        if (rect) return rect
        const line = cm.lineBlockAt(start)
        return { top: cm.documentTop + line.top, bottom: cm.documentTop + line.bottom }
      }
      const folded = block.dom.classList.contains('hm-code-folded') && block.dom.querySelector('.codemirror-host')
      if (folded) centerIfOutside(folded, at())
      const away = centerIfOutside(scroller, at())
      const spot = cm.coordsAtPos(start)
      const side = cm.scrollDOM.getBoundingClientRect()
      if (spot && (spot.left < side.left || spot.left > side.right - 24)) {
        cm.scrollDOM.scrollLeft += spot.left - (side.left + side.right) / 2
      }
      if (!remaining || (spot && !away)) return stop()
      cm.requestMeasure()
    }
    timer = setTimeout(() => settle(remaining - 1), 30)
  }
  scroller.addEventListener('wheel', stop, { passive: true })
  settle(20)
  return stop
}

export function createRichFindPainter(view, root, ranges) {
  const doc = view?.state.doc
  const live = () => !view?.isDestroyed && view?.state.doc === doc
  const prose = []
  const blocks = new Map()
  const observers = []
  let active
  let cancelReveal
  for (const hit of ranges) {
    if (hit.kind !== 'code') {
      prose.push(hit)
      continue
    }
    if (!blocks.has(hit.block)) blocks.set(hit.block, [])
    blocks.get(hit.block).push(hit)
  }
  // Milkdown mounts/unmounts CodeMirror as blocks enter/leave the viewport.
  // Watch only direct children, never the many line and mark mutations.
  for (const [block, hits] of blocks) {
    const observer = new MutationObserver(() => {
      if (live()) paintBlock(block, hits, active)
    })
    observer.observe(block.dom, { childList: true })
    observers.push(observer)
  }
  return {
    paint(index, reveal = true) {
      cancelReveal?.()
      const before = active
      active = ranges[index]
      paintFindHighlights(prose, prose.indexOf(active))
      for (const [block, hits] of blocks) {
        if (!before || block === active.block || block === before.block) paintBlock(block, hits, active)
      }
      const scroller = root.closest('.editor-scroll')
      if (!reveal || !scroller) return
      if (active.kind === 'code') cancelReveal = revealCode(active, scroller, live)
      else scrollRangeIntoView(active, scroller)
    },
    readyToReplace() {
      if (!live() || view?.composing) return false
      for (const block of blocks.keys()) {
        const cm = codeEditor(block)
        if (cm && (cm.composing || cm.state.doc.toString() !== block.node.textContent)) return false
      }
      return true
    },
    clear() {
      cancelReveal?.()
      for (const observer of observers) observer.disconnect()
      for (const block of blocks.keys()) if (block.dom.isConnected) paintBlock(block, [])
    }
  }
}
