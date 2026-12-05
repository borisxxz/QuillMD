// Word-style top visual ruler (cm / mm ticks) with draggable left margin,
// right margin, and global first-line indent sliders. Double-click resets.

import { useRef, useState } from 'react'

const PAPER_WIDTH_MM = { A4: 210, Letter: 216, B5: 176 }
const PAPER_WIDTH_PX = { A4: 794, Letter: 816, B5: 665 }

export default function EditorRuler({ visible, settings, onUpdateSettings, lang }) {
  const zh = lang === 'zh'
  const trackRef = useRef(null)
  const [dragTip, setDragTip] = useState('')

  if (!visible) return null

  const sizeKey = settings.pageSize || 'A4'
  const totalMm = PAPER_WIDTH_MM[sizeKey] || 210
  const trackPx = settings.pageView ? PAPER_WIDTH_PX[sizeKey] || 794 : 760
  const pxPerMm = trackPx / totalMm

  const marginLeft = Math.max(8, Math.min(60, Number(settings.pageMarginLeftMm ?? 22)))
  const marginRight = Math.max(8, Math.min(60, Number(settings.pageMarginRightMm ?? 22)))
  const indentEm = Math.max(0, Math.min(4, Number(settings.firstLineIndentEm ?? 0)))
  const indentPx = indentEm * (Number(settings.fontSize) || 16)

  const startDrag = (kind, e) => {
    e.preventDefault()
    e.stopPropagation()
    const track = trackRef.current
    if (!track) return
    const rect = track.getBoundingClientRect()
    const scaleMm = totalMm / Math.max(100, rect.width)

    const onMove = (ev) => {
      const relX = ev.clientX - rect.left
      if (kind === 'left') {
        const mm = Math.max(8, Math.min(Math.min(60, totalMm - marginRight - 60), Math.round(relX * scaleMm)))
        setDragTip(`${zh ? '左边距' : 'Left'}: ${mm} mm`)
        onUpdateSettings?.({ pageMarginLeftMm: mm })
      } else if (kind === 'right') {
        const mm = Math.max(8, Math.min(Math.min(60, totalMm - marginLeft - 60), Math.round((rect.width - relX) * scaleMm)))
        setDragTip(`${zh ? '右边距' : 'Right'}: ${mm} mm`)
        onUpdateSettings?.({ pageMarginRightMm: mm })
      } else if (kind === 'indent') {
        const leftPx = (marginLeft / totalMm) * rect.width
        const fs = Number(settings.fontSize) || 16
        const em = Math.max(0, Math.min(4, Math.round(((relX - leftPx) / fs) * 2) / 2))
        setDragTip(`${zh ? '首行缩进' : 'Indent'}: ${em} em`)
        onUpdateSettings?.({ firstLineIndentEm: em })
      }
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      setDragTip('')
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  const cmCount = Math.floor(totalMm / 10)
  const leftPct = (marginLeft / totalMm) * 100
  const rightPct = (marginRight / totalMm) * 100
  const indentOffsetPx = marginLeft * pxPerMm + indentPx

  return (
    <div
      className="qm-ruler-bar"
      title={zh ? '拖拽滑块调整左右页边距与首行缩进；双击重置' : 'Drag handles to adjust margins & first-line indent; double-click to reset'}
      onDoubleClick={() => onUpdateSettings?.({ pageMarginLeftMm: 22, pageMarginRightMm: 22, firstLineIndentEm: 0 })}
    >
      <div className="qm-ruler-track" ref={trackRef} style={{ maxWidth: `${trackPx}px` }}>
        <div className="qm-ruler-shade left" style={{ width: `${leftPct}%` }} />
        <div className="qm-ruler-shade right" style={{ width: `${rightPct}%` }} />

        <div className="qm-ruler-ticks" aria-hidden="true">
          {Array.from({ length: cmCount + 1 }, (_, cm) => {
            const pct = ((cm * 10) / totalMm) * 100
            return (
              <span key={cm} className="qm-ruler-cm" style={{ left: `${pct}%` }}>
                {cm > 0 && cm < cmCount ? <i>{cm}</i> : null}
              </span>
            )
          })}
          {Array.from({ length: cmCount }, (_, cm) => {
            const pct = (((cm * 10) + 5) / totalMm) * 100
            return <span key={`h-${cm}`} className="qm-ruler-half" style={{ left: `${pct}%` }} />
          })}
        </div>

        {/* Left margin bottom triangle */}
        <button
          type="button"
          className="qm-ruler-handle qm-ruler-margin-l"
          style={{ left: `${leftPct}%` }}
          title={zh ? `左边距：${marginLeft} mm` : `Left margin: ${marginLeft} mm`}
          onPointerDown={(e) => startDrag('left', e)}
        />
        {/* First-line indent top triangle */}
        <button
          type="button"
          className="qm-ruler-handle qm-ruler-indent"
          style={{ left: `min(calc(100% - ${rightPct}% - 12px), ${indentOffsetPx}px)` }}
          title={zh ? `全局首行缩进：${indentEm} em` : `First-line indent: ${indentEm} em`}
          onPointerDown={(e) => startDrag('indent', e)}
        />
        {/* Right margin bottom triangle */}
        <button
          type="button"
          className="qm-ruler-handle qm-ruler-margin-r"
          style={{ right: `${rightPct}%` }}
          title={zh ? `右边距：${marginRight} mm` : `Right margin: ${marginRight} mm`}
          onPointerDown={(e) => startDrag('right', e)}
        />

        {dragTip && <div className="qm-ruler-tip">{dragTip}</div>}
      </div>
    </div>
  )
}
