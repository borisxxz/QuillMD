import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readHistory } from './ci/nsis-payload.mjs'

const hash = value => createHash('sha256').update(value).digest('hex')
const pin = text => hash(text.replace(/\r?\n/g, '\r\n'))
const script = 'check-legacy-windows.ps1'

// Always run on CI, including the Linux runner. The helper must agree with
// the manifests used by the NSIS builder, including after a CRLF checkout.
export function verifyLegacyInventoryPins(root) {
  const code = readFileSync(join(root, 'scripts', script), 'utf8')
  assert(code.startsWith('\uFEFF#Requires -Version 5.1'))
  const history = readHistory(join(root, 'build'))
  const rows = [...code.matchAll(/^  '(\d+\.\d+\.\d+)' = '([a-f0-9]{64})'\r?$/gm)]
  assert.equal(rows.length, history.length)
  for (const { version } of history) {
    const manifest = readFileSync(join(root, 'build/nsis-history', version + '.json'), 'utf8')
    assert.equal(rows.find(r => r[1] === version)?.[2], pin(manifest), version)
  }
  assert.doesNotMatch(code, /(?:Remove|Copy|Move|Rename|Set|New)-Item|Start-Process|Invoke-Expression|FileAccess\.Write|File\.Delete/i)
  assert.match(code, /info\.links != 1/)
  assert.match(code, /FindFirstStreamW/)
  console.log('Windows read-only check matches all', rows.length, 'released Setup inventories')
}

// The candidate script has no test switch. Give an isolated copy its own
// inventory of small text fixtures instead of reading a real installation.
function verifyWindowsFixture(root, scratch) {
  assert.equal(process.platform, 'win32')
  assert(scratch && lstatSync(scratch).isDirectory())
  const work = mkdtempSync(join(resolve(scratch), 'quill-check-'))
  const known = join(work, '旧版 QuillMD')
  const ps = join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe')
  const fixture = join(work, 'scripts', script)
  const manifest = join(work, 'build/nsis-history/0.0.6.json')
  const version = '0.0.6'
  const put = (file, value) => {
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, value)
  }
  const files = {}
  const original = readFileSync(join(root, 'build/nsis-history/0.0.6.json'), 'utf8')
  const code = readFileSync(join(root, 'scripts', script), 'utf8')
  for (const name of Object.keys(JSON.parse(original).files)) {
    put(join(known, name), name)
    files[name] = hash(name)
  }
  const synthetic = JSON.stringify({ version, files }) + '\n'
  put(manifest, synthetic)
  put(fixture, code.replace(pin(original), pin(synthetic)))

  let count = 0
  const check = (expected, dir = known, release = version, showNames = false) => {
    const params = ['-NoProfile', '-NonInteractive', '-File', fixture, '-InstallDir', dir, '-Version', release]
    if (showNames) params.push('-ShowNames')
    const p = spawnSync(ps, params, {
      cwd: work, windowsHide: true, timeout: 30_000, env: { ...process.env, TMP: work, TEMP: work }
    })
    count++
    assert.ifError(p.error)
    assert.equal(p.status, expected, 'unexpected result in fixture ' + count)
    assert.equal(p.stderr.length, 0)
    assert(!p.stdout.includes(work))
    if (!showNames) assert(!p.stdout.includes('private-sample'))
    return p.stdout
  }
  check(0)
  check(1, known, '0.0.6\u00ad')
  check(1, known, '../0.0.6')
  check(1, known + '\\..')
  check(1, known + '*')
  check(1, known + ':other')
  check(1, '\\\\example.invalid\\share')
  check(1, work)
  check(2, join(work, 'absent'))
  put(manifest, synthetic + ' ')
  check(1)
  put(manifest, '\uFEFF' + synthetic)
  check(1)
  put(manifest, ' '.repeat(65537))
  check(1)
  put(manifest, synthetic)
  const extra = join(known, 'resources/private-sample.json')
  put(extra, 'private-sample-body')
  check(2)
  const shown = check(2, known, version, true)
  assert(shown.includes('private-sample.json') && !shown.includes('private-sample-body'))
  assert.equal(readFileSync(extra, 'utf8'), 'private-sample-body')
  rmSync(extra)
  const exe = join(known, 'QuillMD.exe')
  rmSync(exe)
  check(2)
  put(exe, 'changed')
  check(2)
  put(exe, 'QuillMD.exe')
  check(0)
  writeFileSync(exe + ':private-sample', 'named stream')
  check(2)
  assert.equal(readFileSync(exe + ':private-sample', 'utf8'), 'named stream')
  assert.equal(readdirSync(known, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).length, Object.keys(files).length)
  for (const [name, expected] of Object.entries(files)) assert.equal(hash(readFileSync(join(known, name))), expected)
  console.log('PASS', count, 'Windows checks, all synthetic files retained')
}

if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = dirname(dirname(fileURLToPath(import.meta.url)))
  verifyLegacyInventoryPins(root)
  if (process.argv[2] === '--native') verifyWindowsFixture(root, process.argv[3])
}
