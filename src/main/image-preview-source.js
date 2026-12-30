import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import { dirname, extname, isAbsolute, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildHtmlDocument } from './html-document.js'
import { IMAGE_SCALES, normalizeImageHtmlOptions } from '../shared/export/image-export-plan.js'

const MAX_SOURCE = 50 * 1024 * 1024
const MAX_ASSETS = 48 * 1024 * 1024
const MAX_FILE = 16 * 1024 * 1024
const MIME = new Map([
  ['.jpg', 'jpeg'], ['.jpeg', 'jpeg'], ['.png', 'png'], ['.webp', 'webp'],
  ['.gif', 'gif'], ['.bmp', 'bmp'], ['.avif', 'avif']
])
const signatures = {
  png: /^\x89PNG\r\n\x1a\n/, jpeg: /^\xff\xd8\xff/, gif: /^GIF8[79]a/,
  bmp: /^BM/, webp: /^RIFF....WEBP/s, avif: /^....ftypavi[fs]/s
}

export function validSourcePath(file) {
  return typeof file === 'string' && isAbsolute(file) && !/^[/\\]{2}/.test(file) &&
    !file.includes('\0') && /\.(?:md|markdown|mdx|txt)$/i.test(file)
}

// The editor supplies resolved URLs. A saved document may additionally use
// relative images below its own directory, never remote shares or a link.
export function localImagePath(src, sourcePath) {
  if (!validSourcePath(sourcePath) || typeof src !== 'string' || !src || src.length > 8192) return null
  try {
    let path = src
    if (/^file:/i.test(path)) {
      const url = new URL(path)
      if (url.hostname) return null
      path = fileURLToPath(url)
    } else if (!isAbsolute(path)) {
      path = decodeURIComponent(path.split(/[?#]/, 1)[0])
      if (/[:\\]/.test(path)) return null
    }
    if (/^[/\\]{2}/.test(path) || path.includes('\0')) return null
    const base = dirname(sourcePath)
    const file = resolve(base, path)
    const rel = relative(base, file)
    if (!rel || isAbsolute(rel) || !MIME.has(extname(file).toLowerCase()) ||
        rel.split(sep).some((p) => p === '..' || /:|\.asar$|[. ]$|^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(p))) return null
    return file
  } catch {
    return null
  }
}

async function loadImage(src, doc, remaining) {
  const path = localImagePath(src, doc)
  if (!path || remaining <= 0) return null
  const base = dirname(doc)
  const rel = relative(base, path)
  let dir = base
  for (const segment of rel.split(sep).slice(0, -1)) {
    dir = join(dir, segment)
    if (!(await fs.lstat(dir)).isDirectory()) return null
  }
  const info = await fs.lstat(path)
  if (!info.isFile() || info.nlink !== 1 || !info.size || info.size > Math.min(MAX_FILE, remaining)) return null
  const root = await fs.realpath(base)
  if (relative(root, await fs.realpath(path)) !== rel) return null
  const handle = await fs.open(path, 'r')
  try {
    const current = await handle.stat()
    if (info.dev !== current.dev || info.ino !== current.ino || info.size !== current.size) return null
    const bytes = Buffer.alloc(info.size)
    if ((await handle.read(bytes)).bytesRead !== info.size) return null
    const format = MIME.get(extname(path).toLowerCase())
    if (!signatures[format].test(bytes.toString('latin1', 0, 12))) return null
    return { size: bytes.length, uri: `data:image/${format};base64,${bytes.toString('base64')}` }
  } finally {
    await handle.close()
  }
}

export function imageRequest(payload) {
  const { source, tabId, sourcePath, lang } = payload || {}
  if (!source || typeof source.html !== 'string' || !source.html.trim() ||
      Buffer.byteLength(source.html) > MAX_SOURCE || !['string', 'number'].includes(typeof tabId) ||
      !String(tabId) || String(tabId).length > 200 || (sourcePath && !validSourcePath(sourcePath)) ||
      (source.images && (!Array.isArray(source.images) || source.images.length > 2000))) {
    throw new Error('Invalid image source')
  }
  const title = String(source.title || 'Untitled').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 160).trim() || 'Untitled'
  const tabNumber = Number.isSafeInteger(payload.tabNumber) && payload.tabNumber > 0 ? payload.tabNumber : 1
  return { source: { ...source, title }, tabId, tabNumber, sourcePath: sourcePath || '', lang: lang === 'zh' ? 'zh' : 'en' }
}

// Resolve once. Tuning typography, switching tabs and editing the original
// file cannot switch the bytes associated with an already open preview.
export async function imageSnapshot(request, signal) {
  const { source, sourcePath } = request
  const images = new Map()
  for (const item of source.images || []) {
    if (/^horsemd-pdf-resource-\d{4,6}$/.test(item?.placeholder)) images.set(item.placeholder, item.src)
  }
  let cursor = 0
  let skipped = 0
  let remaining = MAX_ASSETS
  const chunks = []
  for (const hit of source.html.matchAll(/<img\b[^>]*?\ssrc="(horsemd-pdf-resource-\d{4,6})"/gi)) {
    signal.throwIfAborted()
    const start = hit.index + hit[0].length - hit[1].length - 1
    const src = images.get(hit[1])
    images.delete(hit[1])
    const image = src && await loadImage(src, sourcePath, remaining).catch(() => null)
    if (image) remaining -= image.size
    else skipped++
    chunks.push(source.html.slice(cursor, start), image?.uri || 'data:,')
    cursor = start + hit[1].length
  }
  signal.throwIfAborted()
  chunks.push(source.html.slice(cursor))
  return { title: source.title, headings: source.headings, html: chunks.join(''), skipped }
}

// Only main owns the HTML being saved. A stale preview token (including after
// an option change) or a forged scale must never select an export.
export function imageDraft(snapshot, options) {
  const page = normalizeImageHtmlOptions(options || {})
  const scale = options?.scale ?? 2
  if (!IMAGE_SCALES.includes(scale)) throw new Error('Invalid PNG scale')
  const html = buildHtmlDocument(snapshot, page, { offline: true })
  return { html, options: page, scale, token: randomUUID() }
}
