import fs from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { compileTheme, localImportRefs, MAX_COMPILED } from './theme-css.js'
import { checkedDirectory, invalidTheme, readThemeFile, themeTarget, tooLarge } from './theme-files.js'

const MANAGED = '.quillmd-imports'
const ENTRY = /^([\p{L}\p{M}\p{N} _().-]{1,80})--[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}\.css$/u
const LIMIT = 300

async function directory(path) {
  await fs.mkdir(path, { recursive: true })
  return checkedDirectory(path)
}

function importedEntry(filename) {
  const name = ENTRY.exec(filename)?.[1]
  return name && { file: `${MANAGED}/${filename}`, name, dir: '', imported: true }
}

async function legacyEntries(root) {
  const files = []
  const imports = new Set()
  let remaining = 8 * 1024 * 1024
  let visited = 0
  async function scan(dir, depth) {
    if (depth > 4 || ++visited > LIMIT) return
    const entries = await fs.readdir(dir, { withFileTypes: true })
    for (const item of entries) {
      if (files.length >= LIMIT) break
      if (item.name.startsWith('.') || item.name === 'node_modules' || item.isSymbolicLink()) continue
      try {
        const full = themeTarget(root, dir, encodeURIComponent(item.name))
        if (item.isDirectory()) {
          await scan(await checkedDirectory(full), depth + 1)
          continue
        }
        if (!item.isFile() || !/\.css$/i.test(item.name) || /\.user\.css$/i.test(item.name)) continue
        const file = relative(root, full).split(sep).join('/')
        files.push({ file, name: item.name.slice(0, -4), dir: file.slice(0, Math.max(0, file.lastIndexOf('/'))) })
        const bytes = await readThemeFile(root, full, Math.min(remaining, 512 * 1024))
        remaining -= bytes.length
        for (const ref of localImportRefs(bytes.toString('utf8'))) {
          try {
            imports.add(relative(root, themeTarget(root, dir, ref)).split(sep).join('/').toLowerCase())
          } catch { /* foreign references never contribute to the local list */ }
        }
      } catch { /* an inaccessible theme must not hide others */ }
    }
  }
  await scan(root, 0)
  // Typora lists top-level CSS. A downloaded folder can contain several
  // entry points, but not its helper CSS, fonts or same-name resource folders.
  const present = new Set(files.map(({ file }) => file.toLowerCase()))
  return files.filter(({ file, dir }) => {
    if (!dir) return true
    const key = file.toLowerCase()
    const parts = key.split('/')
    return !imports.has(key) && !parts.slice(1).some((_, i) => present.has(parts.slice(0, i + 1).join('/') + '.css'))
  })
}

export function themeStore(root) {
  const managed = join(root, MANAGED)
  async function list() {
    await directory(root)
    const files = await legacyEntries(root)
    try {
      await checkedDirectory(managed)
      for (const item of await fs.readdir(managed, { withFileTypes: true })) {
        const entry = item.isFile() && importedEntry(item.name)
        if (entry) files.push(entry)
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
    return files.sort((a, b) => a.name.localeCompare(b.name) || a.file.localeCompare(b.file))
  }

  async function read(file) {
    if (typeof file !== 'string' || !/\.css$/i.test(file)) throw invalidTheme()
    await checkedDirectory(root)
    const entry = importedEntry(basename(file))
    if (entry && file === entry.file) {
      const result = await compileTheme(join(managed, basename(file)), managed, { inlineOnly: true })
      return result.css
    }
    const full = themeTarget(root, root, encodeURIComponent(file))
    if (relative(root, full).split(sep).join('/') !== file) throw invalidTheme()
    return (await compileTheme(full, root)).css
  }

  async function add(source) {
    if (typeof source !== 'string' || !/\.css$/i.test(source) || /\.user\.css$/i.test(source) ||
        /^[/\\]{2}/.test(source) || resolve(source) !== source) throw invalidTheme()
    const { css, skipped } = await compileTheme(source, dirname(source))
    const entries = await list()
    if (entries.filter((item) => item.imported).length >= LIMIT) throw tooLarge()
    const used = new Set(entries.map((item) => item.name.toLowerCase()))
    const stem = basename(source).slice(0, -4).replace(/[^\p{L}\p{M}\p{N} _().-]/gu, '').replace(/^[. ]+/, '').trim().slice(0, 68) || 'Theme'
    let name = stem
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${stem} (${n})`
    const filename = `${name}--${randomUUID()}.css`
    const entry = importedEntry(filename)
    if (!entry) throw invalidTheme()
    const path = join(await directory(managed), filename)
    const fd = await fs.open(path, 'wx', 0o600)
    try {
      await fd.writeFile(css, 'utf8')
    } catch (error) {
      await fd.close()
      await fs.unlink(path).catch(() => {})
      throw error
    }
    await fd.close()
    return { entry, skipped }
  }

  async function remove(file, confirm) {
    const entry = typeof file === 'string' && importedEntry(basename(file))
    if (!entry || entry.file !== file) throw invalidTheme()
    await checkedDirectory(root)
    await checkedDirectory(managed)
    const path = join(managed, basename(file))
    const info = await fs.lstat(path)
    if (!info.isFile() || info.size > MAX_COMPILED || info.nlink !== 1) throw invalidTheme()
    if (await confirm(entry.name) !== true) return false
    await checkedDirectory(root)
    await checkedDirectory(managed)
    const current = await fs.lstat(path)
    if (!current.isFile() || current.ino !== info.ino || current.dev !== info.dev) throw invalidTheme()
    await fs.unlink(path)
    return true
  }

  return { list, read, add, remove, reveal: () => directory(root) }
}
