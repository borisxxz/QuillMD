import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { archiveEntries, inventory, readHistory, renderInventory } from './ci/nsis-payload.mjs'
import { patchInstaller, templates } from './ci/nsis-template.mjs'
import { verifyLegacyInventoryPins } from './test-legacy-windows.mjs'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
verifyLegacyInventoryPins(root)
const nsis = join(dirname(createRequire(import.meta.url).resolve('app-builder-lib/package.json')), 'templates/nsis')
const read = name => readFileSync(name, 'utf8').replaceAll('\r\n', '\n')
const source = name => read(join(root, name))
const multi = read(join(nsis, 'multiUser.nsh'))
const branches = multi.match(/\$\{StdUtils\.GetParameter\} \$R0 "D" ""\n\s+\$\{If\} \$R0 != ""\n\s+StrCpy \$INSTDIR \$R0\n\s+\$\{endif\}/g)
assert.equal(branches?.length, 2)
const path = source('build/installer-path.nsh')
assert.match(path, /StdUtils\.GetAllParameters/)
assert.match(path, /!insertmacro _StdU_GetParameter/)
assert.doesNotMatch(path, /System::Call|(?:Delete|RMDir|Rename) /i)
assert.match(source('src/main/updater.js'), /\['--updated', '\/S', '--force-run'\]/)
assert.match(source('scripts/ci/patch-nsis-multiuser.mjs'), /SHGetKnownFolderPath/)

const installer = source('build/installer.nsh')
const guard = source('build/installer-guard.nsh')
assert.doesNotMatch(installer + guard, /^\s*(?:Delete\s+.*[?*]|RMDir\s+\/r|Rename\s+|Exec(?:Wait)?\s+)/im)
assert.match(guard, /!ifmacrodef customFiles_x64\s+!error/)
assert.match(installer, /!ifndef QUILL_SAFE_INSTALL\s+!error/)
assert.match(installer, /!insertmacro quillVerifyWrites\s+!insertmacro quillRemoveObsolete/)
assert.match(guard, /!ifndef QUILL_SAFE_INIT\s+!error/)
assert.match(guard, /SetErrorLevel 1638\s+Quit/)
assert.match(guard, /quillCheckOther HKCU/)
assert.match(guard, /quillRemoveFile relative digest[\s\S]*?SHA2-256[\s\S]*?StrCmp \$2 "\$\{digest\}" 0 \+2\s+Delete "\$0"/)
const pkg = JSON.parse(source('package.json'))
assert.equal(pkg.build.nsis.include, 'build/installer.nsh')
assert.equal(pkg.build.nsis.uninstallerIcon, 'build/icon.ico')
assert.ok(pkg.build.win.fileAssociations.every(item => item.icon === 'build/icon.ico'))
for (const name of Object.keys(templates)) {
  const patched = patchInstaller(name, read(join(nsis, name)))
  assert.equal(patchInstaller(name, patched.replaceAll('\n', '\r\n')), patched)
  assert.throws(() => patchInstaller(name, ''), /unexpected/)
  if (name === 'include/installUtil.nsh') {
    assert.equal((patched.match(/!ifmacrondef quillVerifyTarget\nFunction /g) || []).length, 4)
    assert.ok(patched.includes('!macro setIsTryToKeepShortcuts'))
  }
  if (name === 'installSection.nsh') {
    const order = ['!insertmacro quillVerifyTarget', '!insertmacro CHECK_APP_RUNNING',
      '!insertmacro quillVerifyTarget', '!define QUILL_SAFE_INSTALL\n!else',
      '!insertmacro uninstallOldVersion SHELL_CONTEXT',
      '!insertmacro uninstallOldVersion HKEY_CURRENT_USER', '!endif\n\nSetOutPath $INSTDIR',
      '!insertmacro installApplicationFiles']
    let pos = 0
    for (const anchor of order) {
      const next = patched.indexOf(anchor, pos)
      assert.ok(next >= pos, anchor)
      pos = next + anchor.length
    }
    assert.throws(() => patchInstaller(name, patched + '\n!insertmacro uninstallOldVersion SHELL_CONTEXT'))
  }
}

const history = readHistory(join(root, 'build'))
const current = history.find(item => item.version === '0.0.6').files
assert.equal(Object.keys(current).length, 80)
const digest = current['QuillMD.exe']
const archive = 'Path = reports/sample = copy.txt\nSize = 2\nAttributes = A\nCRC = 12345678'
const [entry] = archiveEntries(archive)
assert.equal(entry.Path, 'reports/sample = copy.txt')
assert.throws(() => archiveEntries(archive + '\nPath = other'))
for (const name of [entry.Path, 'C:/other', '../user.txt', '.\\name', 'q*.txt', 'resources/NUL.json',
  'a$0', 'a"b', 'resources/', 'resources /a', 'quillmd.exe', 'QUILLMD.EXE/child', 'q\nx']) {
  assert.throws(() => inventory({ ...current, [name]: digest }), undefined, name)
}
assert.throws(() => inventory({ ...current, invalid: 'untrusted' }))
const { ['Uninstall QuillMD.exe']: self, ...payload } = current
assert.equal(self.length, 64)
const removal = renderInventory(payload)
assert.equal(removal.match(/!insertmacro quillRemoveFile /g).length, 79)
assert.doesNotMatch(removal, /Uninstall QuillMD|\*/)
assert.match(removal, /\\resources\\elevate\.exe"/)
assert.ok(removal.indexOf('quillRemoveEmpty "\\resources\\icons"') < removal.indexOf('quillRemoveEmpty "\\resources"'))
const generated = renderInventory(current, history)
for (const manifest of history) {
  assert.match(generated, new RegExp('StrCmp \\$quillVersion "' + manifest.version + '"'))
  for (const digest of Object.values(manifest.files)) assert.ok(generated.includes(digest))
}
const old = { version: '0.0.1', files: { ...current, 'resources/chunks/old.cjs': digest } }
const updated = renderInventory(current, [old])
assert.match(updated, /quillRemoveObsolete[\s\S]*quillRemoveFile "\\resources\\chunks\\old.cjs"/)
assert.doesNotMatch(updated.split('!macro quillRemoveObsolete')[1], /QuillMD\.exe/)
assert.match(updated, /!define QUILL_MAX_ROOT 179/)
assert.equal(updated.split('!macro quillVerifyWrites')[1].split('!macroend')[0].match(/quillMatchFile/g).length, 80)
assert.match(updated, /quillWriteFailed:[\s\S]*?SetErrorLevel 1603\s+Quit/)
assert.throws(() => renderInventory(current, [{ ...old, files: payload }]))
assert.throws(() => renderInventory(current, [{ ...old, version: 'bad' }]))
console.log(`NSIS template, path and payload contracts OK (${history.length} release inventories)`)

if (process.argv[2] === '--native') {
  const { probe } = await import('./nsis-install-probe.mjs')
  await probe({ root, nsis, branches, args: process.argv.slice(3) })
}
