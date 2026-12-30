import { useEffect, useRef } from 'react'
import {
  applyFontSize, applyHeadingSpacing, applyLineHeight, applyPageWidth,
  applyParagraphSpacing, applySourceFontOffset
} from '../settings.js'

const numeric = {
  fontSize: applyFontSize,
  sourceFontOffset: applySourceFontOffset,
  lineHeight: applyLineHeight,
  paragraphSpacing: applyParagraphSpacing,
  headingSpacing: applyHeadingSpacing,
  pageWidth: applyPageWidth
}
const fonts = { fontWrite: 'write', fontWriteLatin: 'latin', fontMono: 'mono' }

// Exposed only by the settings window's preload. Preview values never update
// a preference, touch Markdown or enter the user's undo history.
export function previewPreference(key, value) {
  window.api?.previewPreference?.(key === 'reset' ? { key } : { key, value })
}

export function usePreferencePreview({ settings, setHoverFont, secondary = false }) {
  const latest = useRef(settings)
  latest.current = settings
  useEffect(() => {
    const reset = () => {
      for (const [key, apply] of Object.entries(numeric)) apply(latest.current[key])
      setHoverFont({})
    }
    if (secondary) {
      const clear = () => {
        reset()
        previewPreference('reset')
      }
      window.addEventListener('blur', clear)
      return () => {
        window.removeEventListener('blur', clear)
        previewPreference('reset')
      }
    }
    return window.api?.onPreferencePreview?.(({ key, value }) => {
      if (key === 'reset') reset()
      else if (Object.hasOwn(numeric, key) && Number.isFinite(value)) numeric[key](value)
      else if (Object.hasOwn(fonts, key) && (typeof value === 'string' || value === null)) {
        setHoverFont((current) => ({ ...current, [fonts[key]]: value }))
      }
    })
  }, [secondary, setHoverFont])
}
