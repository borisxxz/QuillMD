import { parseImageHtml, serializeImageHtml } from './image-layout.js'

export const PAGE_BREAK_HTML = '<div class="qm-page-break" style="page-break-after: always; break-after: page;"></div>'
export const MAX_WORD_IMAGES = 200
export const MAX_WORD_IMAGE_BYTES = 16 * 1024 * 1024

// Only single-line blocks emitted by the image toolbar qualify. In particular
// never consume a second HTML block, a nested tag or arbitrary user attributes.
export function wordImageLayout(html) {
  if (typeof html !== 'string' || !html.includes('data-qm-align=') || /[\r\n]/.test(html)) return null
  const layout = parseImageHtml(html)
  return layout && serializeImageHtml(layout) === html ? layout : null
}
