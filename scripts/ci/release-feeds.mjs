// Keep the three desktop feeds tied to the exact bytes being published.
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseUpdateYaml } from '../../src/main/update-core.js'

export function feedTargets(version) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Invalid release version')
  return {
    'latest.yml': [`QuillMD-Setup-${version}.exe`],
    'latest-mac.yml': ['arm64.zip', 'x64.zip', 'arm64.dmg', 'x64.dmg']
      .map(tail => `QuillMD-${version}-${tail}`),
    'latest-linux.yml': [`quillmd_${version}_amd64.deb`, `quillmd-${version}-x86_64.pkg.tar.xz`]
  }
}

export function verifyReleaseAssets(version, github, cnb) {
  const feeds = feedTargets(version)
  const packages = Object.values(feeds).flat()
  const expected = [
    ...Object.keys(feeds), ...packages, `QuillMD-${version}-win-x64-portable.zip`,
    ...packages.filter(file => /\.(zip|exe|dmg)$/.test(file)).map(file => file + '.blockmap')
  ]
  const check = (assets, origin) => {
    const byName = new Map(assets.map(asset => [asset.name, asset]))
    if (assets.length !== expected.length || !expected.every(name => byName.has(name))) {
      throw new Error(`${origin} release assets incomplete or unexpected for v${version}`)
    }
    return byName
  }
  const source = check(github, 'GitHub')
  const mirror = cnb && check(cnb, 'CNB')
  for (const name of expected) {
    const file = source.get(name)
    if (!Number.isSafeInteger(file.size) || file.size <= 0 || !/^sha256:[0-9a-f]{64}$/.test(file.digest)) {
      throw new Error(`GitHub missing digest or size for ${name}`)
    }
    if (mirror) {
      const copy = mirror.get(name)
      if (Number(copy.size) !== file.size || copy.hash_algo !== 'sha256' || 'sha256:' + copy.hash_value !== file.digest) {
        throw new Error(`CNB size or SHA-256 mismatch for ${name}`)
      }
    }
  }
}

export async function prepareFeed(dir, feed, version) {
  const required = feedTargets(version)[feed]
  if (!required) throw new Error('Unknown desktop feed')
  const text = await readFile(join(dir, feed), 'utf8')
  const metadata = parseUpdateYaml(text)
  const files = new Map(metadata.files.map(file => [file.url, file]))
  if (metadata.version !== version || files.size !== metadata.files.length ||
      [...files.keys()].some(name => !required.includes(name)) ||
      !files.has(metadata.path) || metadata.sha512 !== files.get(metadata.path).sha512) {
    throw new Error(`Unexpected updater metadata in ${feed}`)
  }
  for (const name of required) {
    const entry = files.get(name)
    // electron-builder skips pacman packages in its generic Linux feed.
    if (!entry && !name.endsWith('.pkg.tar.xz')) throw new Error(`${feed} missing ${name}`)
    const path = join(dir, name)
    const { size } = await stat(path)
    const hash = createHash('sha512')
    for await (const block of createReadStream(path)) hash.update(block)
    const sha512 = hash.digest('hex')
    if (!size || (entry && (entry.size !== size || entry.sha512 !== sha512))) {
      throw new Error(`SHA-512 or size mismatch for ${name}`)
    }
    if (!entry) files.set(name, { url: name, size, sha512 })
  }
  // Pre-0.0.4 clients treat the trailing summary hash as the last file hash.
  // Put all summary fields before files so those clients can update too.
  const lines = [
    `version: ${version}`, `path: ${metadata.path}`, `sha512: ${metadata.sha512}`
  ]
  const date = text.match(/^releaseDate: [^\r\n]+/m)
  if (date) lines.push(date[0])
  lines.push('files:')
  for (const file of files.values()) {
    lines.push(`  - url: ${file.url}`, `    sha512: ${file.sha512}`, `    size: ${file.size}`)
  }
  await writeFile(join(dir, feed), lines.join('\n') + '\n', 'utf8')
}
