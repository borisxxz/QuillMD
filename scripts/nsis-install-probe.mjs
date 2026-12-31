// Windows-only opt-in test. Compile the argument and read-only decision
// functions, never an installer, uninstaller or registry-accessing section.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import sevenZip from '7zip-bin'

export async function probe({ root, nsis, branches, args }) {
  assert.equal(process.platform, 'win32')
  assert.equal(args.length, 3, 'expected NSIS root, x86-unicode plugin directory and existing scratch directory')
  const [tool, plugin, scratch] = args.map(p => resolve(p))
  const work = mkdtempSync(join(scratch, 'quill-echo-'))
  const env = { ...process.env, TMP: work, TEMP: work }
  const put = (name, text) => {
    const path = join(work, name)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, text)
  }
  const sample = 'resources/app.asar.unpacked/out/main/chunks/workspace-watch-policy-synthetic.cjs'
  for (const file of ['QuillMD.exe', 'resources/app.asar', 'resources/elevate.exe', 'LICENSE.txt', sample]) {
    put('payload/' + file, 'synthetic ' + file)
  }
  const archive = join(work, 'input.7z')
  execFileSync(sevenZip.path7za, ['a', archive, '*'], { cwd: join(work, 'payload'), env })
  const icon = join(root, 'build/icon.ico')
  const known = join(work, 'Known Good')
  cpSync(join(work, 'payload'), known, { recursive: true })
  cpSync(icon, join(known, 'resources/icon.ico'))
  cpSync(icon, join(known, 'uninstallerIcon.ico'))
  put('Known Good/Uninstall QuillMD.exe', 'plain text placeholder')
  for (const kind of ['extra', 'changed']) cpSync(known, join(work, kind), { recursive: true })
  put('extra/resources/My notes.json', 'unrelated')
  put('changed/LICENSE.txt', 'personal data')
  mkdirSync(join(work, 'empty'))
  const records = []
  function compile(name, patched) {
    const hooks = patched ? `
!define APP_64 "${archive}"
!define PROJECT_DIR "${root}"
!define BUILD_RESOURCES_DIR "${root}\\build"
!define UNINSTALLER_ICON "${icon}"
!define UNINSTALLER_OUT_FILE "${known}\\Uninstall QuillMD.exe"
!define VERSION "0.0.6"
!include "${root}\\build\\installer.nsh"
Function .onInit
  !insertmacro preInit
FunctionEnd` : ''
    const decision = patched ? `
  \${StdUtils.GetParameter} $quillScope "case" "echo"
  \${If} $quillScope == "writes"
    !insertmacro quillVerifyWrites
  \${ElseIf} $quillScope != "echo"
    \${If} $quillScope != "fresh"
      StrCpy $quillOldDir "$INSTDIR"
      StrCpy $quillCommand '"$INSTDIR\\Uninstall QuillMD.exe" /currentuser'
      StrCpy $quillVersion "0.0.6"
      \${If} $quillScope == "conflict"
        StrCpy $quillConflict 1
      \${ElseIf} $quillScope == "other"
        StrCpy $quillOldDir "$EXEDIR\\other"
      \${ElseIf} $quillScope == "command"
        StrCpy $quillCommand "another executable"
      \${ElseIf} $quillScope == "version"
        StrCpy $quillVersion "0.0.5"
      \${EndIf}
      StrCpy $quillScope "currentuser"
    \${EndIf}
    Call quillInspectTarget
  \${EndIf}` : ''
    put(name + '.nsi', `\uFEFFUnicode true
Name "QuillMD read-only fixture"
RequestExecutionLevel user
SilentInstall silent
OutFile "${name}.exe"
!addplugindir /x86-unicode "${plugin}"
!include "${nsis}\\include\\StdUtils.nsh"
!include LogicLib.nsh
${hooks}
Section
  StrCpy $INSTDIR "per-user"
  ${branches[0]}
  StrCpy $R8 $INSTDIR
  StrCpy $INSTDIR "all-users"
  ${branches[1]}
  \${StdUtils.GetParameter} $R9 "package-file" "none"
  ${decision}
  FileOpen $9 "$EXEDIR\\result.txt" w
  FileWriteUTF16LE $9 "$R8|$INSTDIR|$R9"
  FileClose $9
SectionEnd\n`)
    execFileSync(join(tool, 'Bin/makensis.exe'), ['/V2', '/WX', name + '.nsi'], { cwd: work, env })
  }
  function check(arg, code, expected, name = 'after') {
    const child = spawnSync(join(work, name + '.exe'), [arg],
      { env, cwd: work, windowsHide: true, windowsVerbatimArguments: true, timeout: 10000 })
    const output = child.status === 0 ? readFileSync(join(work, 'result.txt'), 'utf16le') : undefined
    records.push({ name, arg, code: child.status, output })
    writeFileSync(join(work, 'results.json'), JSON.stringify(records, null, 2))
    assert.equal(child.status, code, arg)
    if (!code) assert.equal(output, expected, arg)
  }
  compile('before', false)
  compile('after', true)
  const spaced = 'Q:\\Synthetic Program Files\\QuillMD'
  check('/S /D=' + spaced, 0, 'Q:\\Synthetic|Q:\\Synthetic|none', 'before')
  check('--updated /S --force-run', 0, 'per-user|all-users|none')
  check('/S /package-file=sample', 0, 'per-user|all-users|sample')
  for (const target of [spaced, 'Q:\\Simple', 'Q:\\示例 目录\\QuillMD']) {
    for (const option of ['/D=' + target, '/d="' + target + '"', '"/D=' + target + '"', '/D=' + target + '\\']) {
      check('/S ' + option, 0, [target, target, 'none'].join('|'))
    }
  }
  for (const target of ['', 'relative', 'Q:\\', 'Q:\\a\\..\\b', 'Q:\\a\\b /S', 'Q:\\a /D=Q:\\other',
    'Q:\\temp --flag', 'Q:\\bad?dir', '"Q:\\open', 'Q:\\a\\NUL', 'Q:\\COM1.html', 'Q:\\LPT².txt',
    'Q:\\' + 'x'.repeat(256), 'Q:\\' + 'x'.repeat(5000)]) check('/S /D=' + target, 87)
  for (const [directory, mode, code] of [['missing', 'fresh', 0], ['empty', 'fresh', 0], ['Known Good', 'fresh', 1638],
    ['Known Good', 'known', 0], ['Known Good', 'version', 1638], ['Known Good', 'other', 1638],
    ['Known Good', 'command', 1638], ['Known Good', 'conflict', 1638], ['changed', 'known', 1638],
    ['extra', 'known', 1638], ['missing', 'known', 1638], ['Known Good', 'writes', 0],
    ['extra', 'writes', 0], ['changed', 'writes', 1603], ['missing', 'writes', 1603]]) {
    const target = join(work, directory)
    check('/S /case=' + mode + ' /D=' + target, code, [target, target, 'none'].join('|'))
  }
  check('/S /case=fresh /D=Q:\\' + 'x'.repeat(207), 1638)
  assert.equal(readFileSync(join(work, 'changed/LICENSE.txt'), 'utf8'), 'personal data')
  assert.equal(readFileSync(join(work, 'extra/resources/My notes.json'), 'utf8'), 'unrelated')
  console.log(`${records.length} NSIS read-only checks passed in ${work}`)
}
