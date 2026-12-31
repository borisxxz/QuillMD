import fs from 'node:fs/promises'
import { constants } from 'node:fs'
import { isAbsolute, join, relative, sep } from 'node:path'
import { isRestrictedWatchRoot } from './workspace-watch-policy.js'

export const IGNORED_DIRS = new Set(['.git', 'node_modules', '.DS_Store', '.obsidian', '.horsemd', 'out', 'dist'])
const markdown = /\.(md|markdown|mdx)$/i
const hidden = (name, showHidden) => IGNORED_DIRS.has(name) || (!showHidden && name.startsWith('.'))
const depthLimit = 12
const maxDocumentBytes = 16 * 1024 * 1024
const validPath = (path) => typeof path === 'string' && isAbsolute(path) &&
  !/[\0\r\n]|(?:^|[\\/])\.{1,2}(?:[\\/]|$)|^[/\\]{2}/.test(path) && !path.slice(2).includes(':')
const validRoot = (root) => validPath(root) && !isRestrictedWatchRoot(root)

// Check every directory before descending. Dirents from a stale index alone
// cannot rule out a directory replaced by a symlink or Windows junction.
async function directory(root, dir, realRoot, io) {
  if (!(await io.lstat(dir)).isDirectory()) return null
  const real = await io.realpath(dir)
  if (!validPath(real)) return null
  if (realRoot && relative(realRoot, real) !== relative(root, dir)) return null
  return real
}

// The index may be stale or truncated. On a click, look for this one name
// only. No ancestor probes, vault markers, reads of note contents or writes.
export async function findWikiFiles(roots, name, options) {
  const ms = options.ms ?? 1500
  const until = Date.now() + ms
  const files = []
  let timer
  // A pending OS directory operation cannot always be aborted. Let the UI
  // return on time and stop the iterator as soon as that operation settles.
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve({ files: files.slice(), complete: false }), ms)
  })
  try {
    return await Promise.race([walkForName(roots, name, files, until, options), timeout])
  } finally {
    clearTimeout(timer)
  }
}

async function walkForName(roots, name, files, until, {
  allowed, showHidden = false, io = fs, maxDirs = 512, maxEntries = 20000, maxMatches = 128
}) {
  const partial = () => ({ files, complete: false })
  if (!Array.isArray(roots) || roots.length > 16 || typeof name !== 'string' ||
      !name || name.length > 1000 || /[\\/\0:\r\n]/.test(name) || /^\.{1,2}$/.test(name)) return partial()
  const wanted = name.normalize('NFC').toLowerCase()
  const queue = []
  let complete = true
  for (const root of new Set(roots)) {
    // Do not start a supplementary walk on shares or common mount points.
    if (!validRoot(root) || /^\/(Volumes|media|mnt)(\/|$)/.test(root) || !allowed(root)) {
      complete = false
      continue
    }
    queue.push({ root, dir: root, depth: 0 })
  }
  for (let i = 0; i < queue.length; i++) {
    const { root, dir, depth, realRoot } = queue[i]
    const stopped = () => !allowed(root) || Date.now() >= until
    if (i >= maxDirs || stopped()) return partial()
    try {
      const real = await directory(root, dir, realRoot, io)
      if (!real || stopped() || /^\/(Volumes|media|mnt)(\/|$)/.test(real)) {
        complete = false
        continue
      }
      // Stream even a single very wide directory within the entry budget.
      for await (const entry of await io.opendir(dir)) {
        if (--maxEntries < 0 || stopped()) return partial()
        if (hidden(entry.name, showHidden) || entry.isSymbolicLink()) continue
        if (entry.isDirectory()) {
          if (depth >= depthLimit || queue.length >= maxDirs) complete = false
          else queue.push({ root, dir: join(dir, entry.name), depth: depth + 1, realRoot: realRoot || real })
        } else if (entry.isFile() && markdown.test(entry.name) &&
          entry.name.replace(markdown, '').normalize('NFC').toLowerCase() === wanted) {
          if (files.length >= maxMatches) return partial()
          files.push({ path: join(dir, entry.name) })
        }
      }
    } catch {
      complete = false
    }
  }
  return { files, complete }
}

// Explicit navigation and the bounded backlink reader share the same path
// checks. Open the verified file once and check its identity before reading.
export async function readWikiDocument(root, path, showHidden, allowed, limit = maxDocumentBytes) {
  if (!validRoot(root) || !allowed(root) || !validPath(path) || !markdown.test(path)) return null
  const rel = relative(root, path)
  const parts = rel.split(sep)
  if (!rel || isAbsolute(rel) || parts.length > depthLimit + 1 ||
      parts.some((p) => p === '..' || hidden(p, showHidden))) return null
  const realRoot = await directory(root, root, null, fs)
  if (!realRoot) return null
  let dir = root
  for (const part of parts.slice(0, -1)) {
    dir = join(dir, part)
    if (!allowed(root) || !(await directory(root, dir, realRoot, fs))) return null
  }
  const file = join(root, rel)
  const before = await fs.lstat(file)
  if (!before.isFile() || relative(realRoot, await fs.realpath(file)) !== rel || !allowed(root)) return null
  const handle = await fs.open(file, constants.O_RDONLY | (constants.O_NOFOLLOW || 0))
  try {
    const stat = await handle.stat()
    if (!stat.isFile() || stat.nlink !== 1 || stat.dev !== before.dev ||
        stat.ino !== before.ino || !allowed(root)) return null
    if (stat.size > Math.min(limit, maxDocumentBytes)) return { error: 'too-large' }
    const buffer = Buffer.alloc(stat.size + 1)
    let offset = 0
    while (offset < buffer.length) {
      if (!allowed(root)) return null
      const { bytesRead } = await handle.read(buffer, offset, buffer.length - offset, offset)
      if (!bytesRead) break
      offset += bytesRead
    }
    if (offset !== stat.size || !allowed(root)) return null
    return { content: buffer.toString('utf8', 0, offset), mtimeMs: stat.mtimeMs }
  } finally {
    await handle.close()
  }
}

export async function readWikiSource(root, path, showHidden = false, allowed = () => true) {
  const doc = await readWikiDocument(root, path, showHidden, allowed, 512 * 1024)
  return doc?.content ?? null
}

export function registerWikiIpc(ipcMain, { isWorkspaceRoot, isMainFrame, getShowHidden }) {
  const access = (event, showHidden) => (root) =>
    isMainFrame(event) && isWorkspaceRoot(root) && showHidden === getShowHidden()
  let current = 0
  ipcMain.handle('fs:findWikiFiles', async (event, roots, name) => {
    if (!isMainFrame(event)) return { files: [], complete: false }
    const generation = ++current
    const showHidden = getShowHidden()
    const canRead = access(event, showHidden)
    const allowed = (root) => generation === current && canRead(root)
    const result = await findWikiFiles(roots, name, { allowed, showHidden })
    return Array.isArray(roots) && roots.length <= 16 && roots.every(allowed)
      ? result : { files: [], complete: false }
  })
  for (const [channel, read] of [['fs:readWikiSource', readWikiSource], ['fs:readWikiDocument', readWikiDocument]]) {
    ipcMain.handle(channel, async (event, root, path) => {
      const showHidden = getShowHidden()
      return read(root, path, showHidden, access(event, showHidden)).catch(() => null)
    })
  }
}
