import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseUpdateYaml, pickUpdateAsset } from '../src/main/update-core.js'
import { prepareFeed, verifyReleaseAssets } from './ci/release-feeds.mjs'

const version = '1.2.3'
const dir = await mkdtemp(join(tmpdir(), 'quillmd-feeds-'))
const sha = value => createHash('sha512').update(value).digest('hex')
const win = ['QuillMD-Setup-1.2.3.exe']
const mac = ['QuillMD-1.2.3-arm64.zip', 'QuillMD-1.2.3-x64.zip', 'QuillMD-1.2.3-arm64.dmg', 'QuillMD-1.2.3-x64.dmg']
const linux = ['quillmd_1.2.3_amd64.deb', 'quillmd-1.2.3-x86_64.pkg.tar.xz']
const feeds = [['latest.yml', win], ['latest-mac.yml', mac], ['latest-linux.yml', linux]]
try {
  for (const [feed, names] of feeds) {
    const file = join(dir, feed)
    const lines = ['version: 1.2.3', 'files:']
    for (const name of names) {
      await writeFile(join(dir, name), name)
      if (!name.endsWith('.pkg.tar.xz')) lines.push(
        `  - url: ${name}`, `    sha512: ${sha(name)}`, `    size: ${name.length}`
      )
    }
    lines.push('path: ' + names[0], 'sha512: ' + sha(names[0]))
    const input = lines.join('\r\n') + '\r\n'
    const previous = parseUpdateYaml(input)
    if (names === mac) assert.equal(previous.files.at(-1).sha512, sha(mac[3]))
    await writeFile(file, input)
    await prepareFeed(dir, feed, version)
    const out = await readFile(file, 'utf8')
    assert.ok(out.indexOf('sha512:') < out.indexOf('files:'))
    const checked = parseUpdateYaml(out)
    assert.deepEqual(checked.files, names.map(url => ({ url, sha512: sha(url), size: url.length })))
    if (names === linux) {
      const assets = checked.files.map(f => ({ ...f, name: f.url }))
      const picked = pickUpdateAsset({ assets, version, platform: 'linux', arch: 'x64', linuxPackage: 'pacman' })
      assert.equal(picked.asset.sha512, sha(linux[1]))
    }
    await writeFile(join(dir, names[0]), 'x'.repeat(names[0].length))
    await assert.rejects(prepareFeed(dir, feed, version), /SHA-512 or size mismatch/)
  }
} finally {
  await rm(dir, { recursive: true, force: true })
}

const all = [
  ...feeds.map(([name]) => name), ...mac, ...linux, ...win,
  ...[...mac, ...win].map(name => name + '.blockmap'), 'QuillMD-1.2.3-win-x64-portable.zip'
]
const github = all.map(name => ({
  name, size: name.length, digest: 'sha256:' + createHash('sha256').update(name).digest('hex')
}))
const cnb = github.map(f => ({
  name: f.name, size: f.size, hash_algo: 'sha256', hash_value: f.digest.slice(7)
}))
verifyReleaseAssets(version, github, cnb)
assert.throws(() => verifyReleaseAssets(version, github.slice(1)), /incomplete/)
assert.throws(() => verifyReleaseAssets(version, github, [...cnb.slice(1), cnb[1]]), /incomplete/)
cnb[0].hash_value = '0'.repeat(64)
assert.throws(() => verifyReleaseAssets(version, github, cnb), /SHA-256 mismatch/)
console.log('PASS three update feeds, per-file hashes, Arch selection, and full mirror checks')
