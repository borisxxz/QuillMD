import fs from 'node:fs/promises'
import { isAbsolute, relative, resolve, sep } from 'node:path'

export const invalidTheme = () => Object.assign(new Error('Invalid local theme'), { code: 'THEME_INVALID' })
export const tooLarge = () => Object.assign(new Error('Theme exceeds size limits'), { code: 'THEME_LIMIT' })

// Theme references are URL-style relative paths. Decode before validating,
// including Windows device names, alternate data streams and UNC paths.
export function themeTarget(root, base, ref) {
  const file = decodeURIComponent(ref.split(/[?#]/, 1)[0])
  if (!file || isAbsolute(file) || /[:\\\u0000-\u001f]/.test(file)) throw invalidTheme()
  const full = resolve(base, file)
  const rel = relative(root, full)
  if (!rel || isAbsolute(rel) || rel.split(sep).some((part) =>
    part.startsWith('.') || /[ .]$|\.asar$|^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(part)
  )) throw invalidTheme()
  return full
}

export async function checkedDirectory(dir) {
  const info = await fs.lstat(dir)
  if (!info.isDirectory() || info.isSymbolicLink()) throw invalidTheme()
  return dir
}

// Never follow a nested symlink/junction, including in a manually added theme.
// Only regular, bounded files can become CSS or embedded data.
export async function readThemeFile(root, full, limit) {
  const rel = relative(root, full)
  if (!rel || isAbsolute(rel) || rel.split(sep).includes('..')) throw invalidTheme()
  const parts = rel.split(sep)
  let dir = await checkedDirectory(root)
  for (const part of parts.slice(0, -1)) dir = await checkedDirectory(resolve(dir, part))
  const info = await fs.lstat(full)
  if (!info.isFile() || info.nlink !== 1) throw invalidTheme()
  if (info.size > limit) throw tooLarge()
  if (relative(await fs.realpath(root), await fs.realpath(full)) !== rel) throw invalidTheme()
  const fd = await fs.open(full, 'r')
  try {
    const current = await fd.stat()
    if (current.dev !== info.dev || current.ino !== info.ino || current.size !== info.size) throw invalidTheme()
    const bytes = Buffer.alloc(info.size)
    const { bytesRead } = await fd.read(bytes)
    if (bytesRead !== bytes.length) throw invalidTheme()
    return bytes
  } finally {
    await fd.close()
  }
}
