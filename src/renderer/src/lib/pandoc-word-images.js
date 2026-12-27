import { dirOf, isRelativePath, resolveToFileUrl } from '../components/editor-images.js'
import { MAX_WORD_IMAGES, MAX_WORD_IMAGE_BYTES, wordImageLayout } from '../../../shared/word-layout.js'

// The export path must not open a file or fetch a URL from an HTML attribute.
// Snapshot only an image already displayed by this document's own node view.
function expectedSource(src, sourcePath) {
  if (/^data:image\/(?:png|jpeg|gif|webp);base64,/i.test(src)) return src
  const dir = dirOf(sourcePath)
  if (!dir || !isRelativePath(src) || dir.startsWith('//')) return null
  let path = src
  try { path = decodeURIComponent(src) } catch { /* Literal percent signs, as in resolveToFileUrl. */ }
  path = path.replace(/\\/g, '/')
  if (!isRelativePath(path) || path.split('/').includes('..')) return null
  return new URL(resolveToFileUrl(dir, src)).href
}

export async function collectWordImages(root, markdown, sourcePath) {
  if (!root) return []
  const images = new Map()
  const encoded = new Map()
  const nodes = root.querySelectorAll('.qm-img-node[data-value] > .qm-img-stage > img[data-qm-raw-src]')
  let remaining = MAX_WORD_IMAGE_BYTES
  // Also bound work for compressed or oversize inputs that consume little
  // or none of the output budget. Never re-encode a rejected duplicate.
  let pixels = 32 * 1024 * 1024
  const deadline = performance.now() + 3000
  for (const img of Array.from(nodes).slice(0, MAX_WORD_IMAGES)) {
    if (!remaining || performance.now() >= deadline) break
    const html = img.closest('.qm-img-node')?.dataset.value?.trim()
    if (!html || images.has(html) || !markdown.includes(html)) continue
    const layout = wordImageLayout(html)
    if (!layout) continue
    try {
      const expected = expectedSource(layout.src, sourcePath)
      if (!expected || img.src !== expected || img.srcset || img.dataset.qmRawSrc !== layout.src) continue
      if (encoded.has(expected)) {
        const png = encoded.get(expected)
        if (png && png.length <= remaining) {
          images.set(html, png)
          remaining -= png.length
        }
        continue
      }
      if (!pixels) continue
      // A file-tree export can run just after the editor mounts.
      if (!img.complete && performance.now() < deadline) {
        let timer
        try {
          await Promise.race([img.decode(), new Promise(resolve => {
            timer = setTimeout(resolve, deadline - performance.now())
          })])
        } finally {
          clearTimeout(timer)
        }
      }
      if (!img.complete || !img.naturalWidth || !img.naturalHeight || img.currentSrc !== expected ||
          performance.now() >= deadline) continue
      const scale = Math.min(1, 4096 / Math.max(img.naturalWidth, img.naturalHeight))
      const width = Math.max(1, Math.round(img.naturalWidth * scale))
      const height = Math.max(1, Math.round(img.naturalHeight * scale))
      if (width * height > pixels) continue
      pixels -= width * height
      encoded.set(expected, null)
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
      const png = canvas.toDataURL('image/png')
      canvas.width = canvas.height = 0
      if (png.length > remaining) continue
      encoded.set(expected, png)
      images.set(html, png)
      remaining -= png.length
    } catch {
      // An unavailable or tainted image is reported by the main process.
    }
  }
  return Array.from(images, ([html, png]) => ({ html, png }))
}
