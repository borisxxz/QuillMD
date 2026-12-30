// Synthetic local bytes only. Never invokes Electron, an installer or a network client.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  macBundleSupportsSystem, parseUpdateYaml, pickUpdateAsset, updateChecksum, verifiedUpdateMatches
} from '../src/main/update-core.js'
import { feedTargets, prepareFeed, verifyReleaseAssets } from './ci/release-feeds.mjs'

const version = '9.8.7'
const feed = 'latest-mac.yml'
const modern = { minimumMacOSVersion: '13.0.1' }
const mixed = { ...modern, includeLegacyMac: true }
const digest = (body, algo = 'sha512') => createHash(algo).update(body).digest('hex')
const assetsOf = manifest => manifest.files.map(f => ({ ...f, name: f.url }))
const pick = (manifest, options = {}) => pickUpdateAsset({
  version, platform: 'darwin', arch: 'arm64', macWritable: true, macOSVersion: '13.0.1',
  kernelVersion: '22.1.0', manifest, assets: assetsOf(manifest), ...options
})
const names = ['arm64.zip', 'x64.zip', 'arm64.dmg', 'x64.dmg'].map(tail => 'QuillMD-9.8.7-' + tail)
const next = names.map(name => name.replace('9.8.7-', '9.8.7-mac13plus-'))
assert.deepEqual(feedTargets(version)[feed], names)
assert.deepEqual(feedTargets(version, modern)[feed], next)
assert.deepEqual(feedTargets(version, mixed)[feed], [...names, ...next])
assert.throws(() => feedTargets(version, { includeLegacyMac: true }))
assert.throws(() => feedTargets(version, { minimumMacOSVersion: '12.9' }))
const input = (files, bytes = name => name) => [
  'version: ' + version,
  'files:',
  ...files.flatMap(name => [
    '  - url: ' + name, '    sha512: ' + digest(bytes(name)), '    size: ' + bytes(name).length
  ]),
  'path: ' + files[0],
  'sha512: ' + digest(bytes(files[0])),
  "releaseDate: '2026-11-30T00:00:00.000Z'",
  ''
].join('\n')

const root = await mkdtemp(join(tmpdir(), 'quill-feed-compat-'))
try {
  const file = join(root, feed)
  const normalize = async (text, options) => {
    await writeFile(file, text)
    await prepareFeed(root, feed, version, options)
    return readFile(file, 'utf8')
  }
  for (const name of [...names, ...next]) await writeFile(join(root, name), name)
  for (const opts of [undefined, modern, mixed]) {
    const files = feedTargets(version, opts)[feed]
    const text = await normalize(input(files), opts)
    assert.equal(await normalize(text, opts), text)
    assert.ok(text.indexOf('sha512:') < text.indexOf('files:'))
    assert.ok(text.indexOf('path:') < text.indexOf('files:'))
    assert.ok(text.indexOf('releaseDate:') < text.indexOf('files:'))
    const metadata = parseUpdateYaml(text)
    assert.deepEqual(metadata.files.map(f => f.sha512), files.map(name => digest(name)))
    assert.deepEqual(metadata.files.map(f => f.size), files.map(name => name.length))
    for (const arch of ['arm64', 'x64']) {
      for (const macWritable of [true, false]) {
        const suffix = arch + (macWritable ? '.zip' : '.dmg')
        const legacy = names.find(name => name.endsWith(suffix))
        const newer = next.find(name => name.endsWith(suffix))
        const target = pick(metadata, { arch, macWritable })
        assert.equal(target.asset.name, opts ? newer : legacy)
        assert.equal(target.mode, macWritable ? 'install' : 'open')
        assert.equal(target.asset.sha512, digest(target.asset.name))
        for (const macOSVersion of ['12.9', '13.0.0', '13beta', '', undefined, null]) {
          const fallback = pick(metadata, { arch, macWritable, macOSVersion })
          assert.equal(fallback?.asset.name, opts === modern ? undefined : legacy)
        }
      }
    }
    assert.equal(pick(metadata, { arch: 'ia32' }), null)
    assert.equal(pick(metadata, { arch: undefined }), null)
    assert.equal(pick(metadata, { version: '9.8.8' }), null)
  }

  const control = input(names)
  const modernInput = input(next)
  const combined = input([...names, ...next])
  for (const key of ['minimumMacOSVersion: 13', 'minimumSystemVersion: 22', 'minimumMacOSVersion:', 'minimumOSVersion: 13']) {
    await assert.rejects(normalize(key + '\n' + control), /macOS/)
    await assert.rejects(normalize(combined.replace('    size:', '    ' + key + '\n    size:'), mixed), /macOS/)
  }
  await assert.rejects(normalize(modernInput), /metadata/)
  await assert.rejects(normalize(control, modern), /metadata/)
  await assert.rejects(normalize(combined, modern), /metadata/)
  await assert.rejects(normalize(modernInput.replace('    size:', '    arch: x64\n    size:'), modern), /architecture/)
  await assert.rejects(normalize(modernInput.replace('    size:', '    minimumMacOSVersion: 13.0\n    size:'), modern), /minimum/)
  await assert.rejects(normalize(modernInput.replace(digest(next[1]), '0'.repeat(128)), modern), /SHA-512/)
  const both = await normalize("minimumSystemVersion: '22.1.0'\n" + modernInput, modern)
  const metadata = parseUpdateYaml(both)
  assert.equal(pick(metadata, { kernelVersion: '22.0.9' }), null)
  assert.equal(pick(metadata, { kernelVersion: undefined }), null)
  assert.equal(pick(metadata, { macOSVersion: '13.0', kernelVersion: '24.0' }), null)
  assert.equal(pick(metadata, { macOSVersion: '13.1', kernelVersion: '22.1' }).asset.name, next[0])
  await writeFile(join(root, names[0]), next[0])
  await assert.rejects(normalize(input([...names, ...next], n => n === names[0] ? next[0] : n), mixed), /legacy names/)
} finally {
  await rm(root, { recursive: true, force: true })
}

const single = fields => parseUpdateYaml(['version: 9.8.7', 'files:', '  - url: ' + next[0],
  ...fields.map(line => '    ' + line)].join('\n'))
assert.equal(pick(single([])), null)
assert.equal(pick({ ...single([]), minimumMacOSVersion: '13.0' }).asset.name, next[0])
for (const value of ['13beta', '13.0.0.1', '013', '-', '12', '13.0.', '13e0', '']) {
  assert.equal(pick(single(['minimumMacOSVersion: ' + value])), null)
}
for (const field of ['minimumMacOSVersion: 13.1', 'minimumSystemVersion: 22.1.1',
  'minimumSystemVersion: abc', 'arch: x64', 'arch: universal', 'minimumOSVersion: 13.1']) {
  assert.equal(pick(single(['minimumMacOSVersion: "13"', field])), null)
}
const one = single(['minimumMacOSVersion: 13', 'arch: arm64', 'blockMapSize: 99'])
assert.equal(pick(one).asset.name, next[0])
assert.equal(pick(one, { macWritable: false }), null)
assert.equal(pick({ files: [...one.files, ...one.files] }), null)
assert.equal(pick({ files: [{ url: names[0], arch: 'x64' }] }), null)
assert.equal(pick({ files: [{ url: names[2] }] }).mode, 'open')
assert.equal(pick({ files: [{ url: next[2], minimumMacOSVersion: '13' }, { url: names[0] }] }).mode, 'open')
assert.equal(pick({ files: [{ url: names[0] }], minimumMacOSVersion: '14' }), null)
assert.equal(pick({ files: [{ url: names[0] }], minimumSystemVersion: '22.2' }), null)
assert.equal(pick({ files: [{ url: names[0] }, ...one.files] }, { macOSVersion: '12.5' }).asset.name, names[0])

const plist = '<key>LSMinimumSystemVersion</key><string>13.0</string>'
const dict = body => '<key>LSMinimumSystemVersionByArchitecture</key><dict>' + body + '</dict>'
const arm = '<key>arm64</key><string>13.2</string>'
const intel = '<key>x86_64</key><string>13.0</string>'
assert.ok(macBundleSupportsSystem('<plist/>', undefined, 'x64'))
assert.ok(macBundleSupportsSystem(plist + dict(arm + intel), '13.1', 'x64'))
assert.ok(!macBundleSupportsSystem(plist + dict(arm + intel), '13.1', 'arm64'))
assert.ok(macBundleSupportsSystem(plist + dict(arm + intel), '13.2', 'arm64'))
for (const xml of [plist + plist, dict(intel), dict(arm + arm), dict(arm + 'bad'),
  dict(arm) + dict(arm), dict(arm.replace('13.2', '13.2a')), plist.replace('13.0', '14.0') + dict(arm)]) {
  assert.ok(!macBundleSupportsSystem(xml, '13.2', 'arm64'))
}
assert.ok(!macBundleSupportsSystem(plist, undefined, 'x64'))

// Re-check identity on a fresh manifest even if the tag and name did not
// change. Base64 and hex encode the same bytes, unlike a changed digest.
const checked = { name: next[0], sha512: digest('first package') }
const job = { version, name: checked.name, mode: 'install', ...updateChecksum(checked) }
const matches = (asset, mode = 'install', tag = version) =>
  verifiedUpdateMatches(job, tag, { asset, mode })
assert.ok(matches(checked))
assert.ok(matches({ ...checked, sha512: Buffer.from(checked.sha512, 'hex').toString('base64') }))
assert.ok(!matches({ ...checked, sha512: digest('replacement') }))
assert.ok(!matches({ ...checked, name: next[1] }))
assert.ok(!matches(checked, 'open'))
assert.ok(!matches(checked, 'install', '9.8.8'))
assert.ok(!matches({ name: checked.name }))
assert.ok(!matches({ name: checked.name, sha256: digest('first package', 'sha256') }))
assert.ok(!verifiedUpdateMatches({ ...job, algo: 'sha256' }, version, { asset: checked, mode: 'install' }))
assert.ok(!verifiedUpdateMatches(job, version, null))
assert.deepEqual(updateChecksum({ sha256: 'A'.repeat(64) }), { algo: 'sha256', value: 'a'.repeat(64) })
assert.equal(updateChecksum({ sha256: 'xyz' }), null)

// The explicit future mode still validates all other assets and blockmaps.
for (const options of [modern, mixed]) {
  const feeds = feedTargets(version, options)
  const items = Object.values(feeds).flat()
  const all = [...Object.keys(feeds), ...items, 'QuillMD-9.8.7-win-x64-portable.zip',
    ...items.filter(name => /\.(exe|zip|dmg)$/.test(name)).map(name => name + '.blockmap')]
  const github = all.map(name => ({ name, size: name.length, digest: 'sha256:' + digest(name, 'sha256') }))
  const cnb = github.map(f => ({ name: f.name, size: f.size, hash_algo: 'sha256', hash_value: f.digest.slice(7) }))
  verifyReleaseAssets(version, github, cnb, options)
  assert.throws(() => verifyReleaseAssets(version, github, cnb), /incomplete/)
  assert.throws(() => verifyReleaseAssets(version, github, cnb.slice(1), options), /incomplete/)
  cnb[1].hash_value = '0'.repeat(64)
  assert.throws(() => verifyReleaseAssets(version, github, cnb, options), /SHA-256/)
  if (options === mixed) {
    github.find(f => f.name === names[1]).digest = github.find(f => f.name === next[1]).digest
    assert.throws(() => verifyReleaseAssets(version, github, null, options), /legacy names/)
  }
}
console.log('PASS macOS feeds: separate product/kernel floors, architectures, legacy fallback, alias refusal, plist and release checks')
