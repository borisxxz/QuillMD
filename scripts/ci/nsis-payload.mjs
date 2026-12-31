// Called by makensis after electron-builder has packed (and added elevate.exe
// to) the actual x64 payload. Do not infer ownership from an installed folder.
import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { crc32 } from 'node:zlib'
import sevenZip from '7zip-bin'

const uninstaller = 'Uninstall QuillMD.exe'
const hash = path => createHash('sha256').update(readFileSync(path)).digest('hex')

// Reviewed inventories of the released Setup EXEs. Ignore no missing file
// and do not silently adopt arbitrary JSON left in a build directory.
const reviewed = {
  '0.0.1': '2785fc7e67c71dcd5d3947690a5ae32714c8b09350f8deeaf6a8cd1b16d334b8',
  '0.0.2': 'cef1744cd7a53d34fa45693f9ef8d54cbb2b9f538a75c6254b9ccf519a40a7e5',
  '0.0.3': 'd271c7ffdbf49073e00dc0f9e9dae05f9fd042f58b78fa029f5efb99f4fb9964',
  '0.0.4': '963e7d07ae586038afb1e0bbc633cd4dccded067fe89020ed73c772e9f328136',
  '0.0.5': '9a2aa01d4172034672ba4990e571180c248b1675a2484ad7cea6fe970ed10610',
  '0.0.6': 'e13eedbe785605b96889572463b98b89449896316493b0db12501a0021fe9f53'
}

export function readHistory(resources) {
  const path = join(resources, 'nsis-history')
  if (readdirSync(path).filter(name => name.endsWith('.json')).length !== Object.keys(reviewed).length) {
    throw Error('unexpected QuillMD history inventory')
  }
  return Object.entries(reviewed).map(([version, expected]) => {
    const text = readFileSync(join(path, version + '.json'), 'utf8').replace(/\r?\n/g, '\r\n')
    const item = JSON.parse(text)
    if (version !== item.version || createHash('sha256').update(text).digest('hex') !== expected) {
      throw Error('unverified QuillMD inventory ' + version)
    }
    return item
  })
}

export function archiveEntries(listing) {
  return listing.trim().split(/\r?\n\r?\n/).map(block => {
    const entry = Object.create(null)
    for (const line of block.split(/\r?\n/)) {
      const sep = line.indexOf(' = ')
      const key = line.slice(0, sep)
      if (sep < 1 || key in entry) throw Error('invalid 7za listing')
      entry[key] = line.slice(sep + 3)
    }
    if (!entry.Path || !/^\d+$/.test(entry.Size) || !entry.Attributes ||
        (entry.Size !== '0' && !/^[a-f0-9]{8}$/i.test(entry.CRC))) throw Error('invalid 7za member')
    return entry
  }).filter(entry => !entry.Attributes.startsWith('D'))
}

// 7za streams members in archive order. Check every boundary and CRC, without
// writing an extra copy of Electron to disk or putting it all in memory.
export async function archiveFiles(archive) {
  const listing = execFileSync(sevenZip.path7za, ['l', '-slt', '-ba', '-sccUTF-8', archive], { encoding: 'utf8' })
  const entries = archiveEntries(listing)
  const files = Object.create(null)
  const child = spawn(sevenZip.path7za, ['x', '-so', '-bd', archive], { stdio: ['ignore', 'pipe', 'inherit'] })
  const done = new Promise(resolve => child.once('close', resolve).once('error', () => resolve(-1)))
  let index = 0, offset = 0, crc = 0, digest = createHash('sha256')
  function finish() {
    const entry = entries[index++]
    const name = entry.Path.replaceAll('\\', '/')
    if (name in files || crc !== Number.parseInt(entry.CRC || '0', 16)) throw Error(`bad archive entry ${name}`)
    files[name] = digest.digest('hex')
    offset = crc = 0
    digest = createHash('sha256')
  }
  for await (const chunk of child.stdout) {
    let start = 0
    while (start < chunk.length) {
      const remaining = Number(entries[index]?.Size) - offset
      if (!Number.isSafeInteger(remaining) || remaining < 0) throw Error('invalid NSIS payload length')
      const bytes = chunk.subarray(start, start + remaining)
      crc = crc32(bytes, crc)
      digest.update(bytes)
      offset += bytes.length
      start += bytes.length
      if (remaining === bytes.length) finish()
    }
  }
  while (entries[index]?.Size === '0') finish()
  if (await done !== 0 || index !== entries.length) throw Error('incomplete NSIS payload')
  return files
}

export function inventory(files) {
  const dirs = new Map([['', 0]])
  const names = new Set()
  const rows = Object.entries(files).sort()
  for (const [name, digest] of rows) {
    if (!/^[a-f0-9]{64}$/i.test(digest) || name.length > 240) throw Error(`invalid payload entry ${name}`)
    const parts = name.split('/')
    let parent = ''
    for (const [i, part] of parts.entries()) {
      if (!/^[A-Za-z0-9_@+.() -]+$/.test(part) || /[. ]$/.test(part) ||
          /^(con|nul|aux|prn|com\d|lpt\d)(?:\.|$)/i.test(part)) throw Error(`unsafe path ${name}`)
      const path = parent ? parent + '/' + part : part
      const directory = i < parts.length - 1
      if (directory && dirs.has(path)) { parent = path; continue }
      if (names.has(path.toLowerCase())) throw Error(`ambiguous path ${name}`)
      names.add(path.toLowerCase())
      dirs.set(parent, dirs.get(parent) + 1)
      if (directory) dirs.set(path, 0)
      parent = path
    }
  }
  for (const name of ['QuillMD.exe', 'resources/app.asar', 'resources/elevate.exe', 'resources/icon.ico', 'uninstallerIcon.ico']) {
    if (!Object.hasOwn(files, name)) throw Error(`missing package member ${name}`)
  }
  return { dirs: [...dirs], rows }
}

export function renderInventory(files, history = []) {
  const { dirs, rows } = inventory(files)
  const rel = path => path ? '\\' + path.replaceAll('/', '\\') : ''
  const lines = []
  if (!Object.hasOwn(files, uninstaller)) {
    lines.push('!macro quillRemovePayload')
    for (const [name, digest] of rows) lines.push(`  !insertmacro quillRemoveFile "${rel(name)}" "${digest}"`)
    // Parents come before their children in dirs, so empty the deepest first.
    for (const [dir] of dirs.reverse()) if (dir) lines.push(`  !insertmacro quillRemoveEmpty "${rel(dir)}"`)
  } else {
    const longest = Math.max(...Object.keys(files).map(name => name.length))
    lines.push('!define QUILL_MAX_ROOT ' + (258 - longest), '!macro quillCheckPayload')
    const cleanup = ['!macro quillRemoveObsolete']
    for (const [index, manifest] of [ { files }, ...history ].entries()) {
      if (!Object.hasOwn(manifest.files, uninstaller)) throw Error('missing historical uninstaller')
      const { dirs: folders, rows: entries } = inventory(manifest.files)
      const fail = 'quillMismatch' + index
      if (index) {
        if (!/^\d+\.\d+\.\d+$/.test(manifest.version)) throw Error('invalid historical version')
        lines.push(`  StrCmp $quillVersion "${manifest.version}" 0 ${fail}`)
      } else lines.push('  StrCmp $quillVersion "${VERSION}" 0 ' + fail)
      for (const [dir, count] of folders) lines.push(`  !insertmacro quillMatchDir "${rel(dir)}" ${count} ${fail}`)
      for (const [name, digest] of entries) lines.push(`  !insertmacro quillMatchFile "${rel(name)}" "${digest}" ${fail}`)
      lines.push('  StrCpy $quillProfile ' + index, '  Goto quillAllowed', fail + ':')
      if (index) {
        const current = new Set(rows.map(([name]) => name.toLowerCase()))
        const currentDirs = new Set(dirs.map(([name]) => name.toLowerCase()))
        cleanup.push('  StrCmp $quillProfile ' + index + ' 0 quillSkip' + index)
        for (const [name, digest] of entries) {
          if (currentDirs.has(name.toLowerCase())) throw Error('file to directory change')
          if (!current.has(name.toLowerCase())) cleanup.push('  !insertmacro quillRemoveFile "' + rel(name) + '" "' + digest + '"')
        }
        for (const [name] of folders.reverse()) {
          if (current.has(name.toLowerCase())) throw Error('directory to file change')
          if (!currentDirs.has(name.toLowerCase())) cleanup.push('  !insertmacro quillRemoveEmpty "' + rel(name) + '"')
        }
        cleanup.push('quillSkip' + index + ':')
      }
    }
    lines.push('!macroend', '!macro quillVerifyWrites')
    for (const [name, digest] of rows) {
      lines.push('  !insertmacro quillMatchFile "' + rel(name) + '" "' + digest + '" quillWriteFailed')
    }
    lines.push('  Goto quillWriteVerified', 'quillWriteFailed:',
      '  MessageBox MB_ICONSTOP|MB_OK "QuillMD could not verify all new files. The installation may be incomplete. Old-only files have been kept." /SD IDOK',
      '  SetErrorLevel 1603', '  Quit', 'quillWriteVerified:', '!macroend', ...cleanup)
  }
  return [...lines, '!macroend', ''].join('\n')
}

async function main([archive, resources, icon, out, exe]) {
  const files = await archiveFiles(archive)
  for (const name of [uninstaller, 'uninstallerIcon.ico', 'resources/icon.ico']) {
    if (name in files) throw Error(`conflicting NSIS member ${name}`)
  }
  files['resources/icon.ico'] = hash(join(resources, 'icon.ico'))
  files['uninstallerIcon.ico'] = hash(icon)
  if (exe) files[uninstaller] = hash(exe)
  writeFileSync(out, renderInventory(files, exe ? readHistory(resources) : []))
}

if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv.slice(2))
