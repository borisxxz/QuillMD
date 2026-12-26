import fs from 'node:fs/promises'
import { basename, dirname, extname, isAbsolute, join, resolve } from 'node:path'

async function statIfPresent(path, stat) {
  try {
    return await stat(path, { bigint: true })
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
    return null
  }
}

const sameFile = (a, b) => a && b && a.ino === b.ino && a.dev === b.dev

// Pandoc infers the writer from the extension. A save dialog filter is only a
// hint on some platforms. Never let that inference turn an export into a save.
export async function validPandocTarget(source, output, extension) {
  if (!isAbsolute(output) || extname(output).toLowerCase() !== '.' + extension) return false
  const hasSource = typeof source === 'string' && isAbsolute(source)
  if (hasSource && resolve(source) === resolve(output)) return false
  const existing = await statIfPresent(output, fs.lstat)
  if (!existing) return true
  if (!existing.isFile()) return false
  return !hasSource || !sameFile(existing, await statIfPresent(source, fs.stat))
}

// The previous export or an unrelated project may own the default directory.
// Reserve exclusively even on a repeat export, so old .tex references stay valid.
export async function reserveLatexFigures(output) {
  const folder = join(dirname(output), basename(output, extname(output)) + '-figures')
  try {
    await fs.mkdir(folder)
    return folder
  } catch (error) {
    if (error?.code !== 'EEXIST') throw error
    return fs.mkdtemp(folder + '-')
  }
}

// A failed converter can leave partially written output. Give it a private
// sibling and install only the completed file, preserving the original suffix.
export async function writePandocOutput(output, convert) {
  const stage = await fs.mkdtemp(join(dirname(output), '.quillmd-export-'))
  const temporary = join(stage, basename(output))
  try {
    const result = await convert(temporary)
    if (!result.timedOut && result.code === 0) await fs.rename(temporary, output)
    return result
  } finally {
    await fs.rm(stage, { recursive: true, force: true }).catch(() => {})
  }
}
