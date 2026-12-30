// In-app update (#164), pure part — no Electron, locked by
// scripts/test-update-core.mjs.
//
// Which asset of a GitHub release this install should download, and what to
// do with it:
//   install  — replaced in place on restart (Windows: the NSIS installer run
//              silently; macOS: the .app from the zip swapped in by a script —
//              Squirrel.Mac needs a signed app, QuillMD is unsigned)
//   open     — downloaded and opened for the user (a macOS app that cannot be
//              replaced in place: not writable, or run from a disk image)
//   reveal   — downloaded and shown in the folder (Linux packages need the
//              administrator password to install)

const VERSION = String.raw`\d+\.\d+\.\d+`
const MAC_FIELDS = ['minimumMacOSVersion', 'minimumSystemVersion', 'arch']

/**
 * Minimal parser for electron-builder's `latest*.yml`. The files only contain
 * a `version`, a `files` array (`url`, `sha512`, `size`), and summary keys;
 * no dependency is needed for that shape.
 */
export function parseUpdateYaml(text) {
  const out = { version: '', files: [] }
  let file = null
  for (const line of String(text || '').split(/\r?\n/)) {
    const item = line.match(/^\s+-\s+url:\s*(.+?)\s*$/)
    if (item) {
      file = { url: item[1] }
      out.files.push(file)
      continue
    }
    // Summary keys belong to the manifest, never to the last platform file.
    if (/^\S/.test(line)) file = null
    const pair = line.match(/^\s*([A-Za-z0-9_-]+):\s*(.*?)\s*$/)
    if (!pair) continue
    const [, key, value] = pair
    if (MAC_FIELDS.includes(key)) {
      // Never drop an empty or repeated constraint. Null fails closed at
      // selection time, while absent fields keep the legacy feed contract.
      const owner = file || out
      owner[key] = Object.hasOwn(owner, key) ? null : value.replace(/^(["'])(.*)\1$/, '$2')
    } else if (/^(?:min(?:imum)?(?:mac|os|system)|arch)/i.test(key)) {
      // A misspelled requirement must not silently become an unconstrained
      // legacy package. Unrelated builder fields remain forward-compatible.
      const owner = file || out
      owner.minimumMacOSVersion = null
    } else if (file && ['sha512', 'size'].includes(key)) {
      file[key] = key === 'size' ? Number(value) || 0 : value
    } else if (!file && ['version', 'path', 'sha512', 'size'].includes(key)) {
      out[key] = key === 'size' ? Number(value) || 0 : value
    }
  }
  return out
}

export function compareVersions(a, b) {
  const pa = String(a || '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0)
  const pb = String(b || '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0)
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const d = (pa[i] || 0) - (pb[i] || 0)
    if (d) return d > 0 ? 1 : -1
  }
  return 0
}

// "hash  name" lines (sha256sum output), name → lower-case hex.
export function parseChecksums(text) {
  const sums = new Map()
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = line.trim().match(/^([0-9a-fA-F]{64})\s+\*?(.+)$/)
    if (m) sums.set(m[2].trim(), m[1].toLowerCase())
  }
  return sums
}

// /Applications/QuillMD.app/Contents/MacOS/QuillMD → /Applications/QuillMD.app
export function macBundlePath(execPath) {
  const m = String(execPath || '').match(/^(.*?\.app)\/Contents\/MacOS\/[^/]+$/)
  return m ? m[1] : null
}

// A bundle macOS runs from a randomized read-only copy (Gatekeeper path
// translocation) or from a mounted disk image cannot be replaced in place.
export function macBundleReplaceable(bundle) {
  if (!bundle) return false
  return !/\/AppTranslocation\//.test(bundle) && !/^\/Volumes\//.test(bundle)
}

// macOS product versions (13.0) and Darwin kernel versions (22.0) are
// separate domains. Never infer either one from the other.
export function meetsMacMinimum(current, minimum) {
  const valid = value => typeof value === 'string' && /^[1-9]\d{1,2}(?:\.(?:0|[1-9]\d{0,3})){0,2}$/.test(value)
  return valid(current) && valid(minimum) && compareVersions(current, minimum) >= 0
}

export function macUpdateName(version, arch, extension, modern) {
  return `QuillMD-${version}-${modern ? 'mac13plus-' : ''}${arch}.${extension}`
}

function pickMacAsset({ assets, version, arch, macWritable, macOSVersion, kernelVersion, manifest = {} }) {
  if (!['arm64', 'x64'].includes(arch)) return null
  const compatible = item =>
    (item.arch === undefined || item.arch === arch) &&
    (item.minimumMacOSVersion === undefined || meetsMacMinimum(macOSVersion, item.minimumMacOSVersion)) &&
    (item.minimumSystemVersion === undefined || meetsMacMinimum(kernelVersion, item.minimumSystemVersion))
  if (!compatible(manifest)) return null
  for (const modern of [true, false]) {
    for (const extension of macWritable ? ['zip', 'dmg'] : ['dmg']) {
      const name = macUpdateName(version, arch, extension, modern)
      const matches = assets.filter(asset => asset?.name === name)
      if (matches.length !== 1 || !compatible(matches[0])) continue
      const [asset] = matches
      // A new name protects old clients. New clients additionally require
      // an explicit minimum, even when the filename advertises mac13plus.
      if (modern && !meetsMacMinimum(asset.minimumMacOSVersion ?? manifest.minimumMacOSVersion, '13')) continue
      return { asset, mode: extension === 'zip' ? 'install' : 'open' }
    }
  }
  return null
}

// platform / arch: process.platform / process.arch. linuxPackage: 'deb' |
// 'pacman' | null (how this copy was installed). macWritable: whether the
// .app (and its folder) can be replaced.
export function pickUpdateAsset({ assets = [], version, platform, arch, linuxPackage = null, macWritable = false,
  macOSVersion, kernelVersion, manifest }) {
  const v = String(version || '').replace(/^v/i, '').replace(/\./g, '\\.')
  const find = (re) => assets.find((asset) => re.test(asset?.name || ''))
  if (!new RegExp(`^${VERSION}$`).test(String(version || '').replace(/^v/i, ''))) return null
  if (platform === 'win32') {
    const asset = find(new RegExp(`^QuillMD-Setup-${v}\\.exe$`))
    return asset ? { asset, mode: 'install' } : null
  }
  if (platform === 'darwin') {
    return pickMacAsset({ assets, version: String(version).replace(/^v/i, ''), arch, macWritable, macOSVersion, kernelVersion, manifest })
  }
  if (platform === 'linux' && arch === 'x64') {
    if (linuxPackage === 'deb') {
      const asset = find(new RegExp(`^quillmd_${v}_amd64\\.deb$`))
      return asset ? { asset, mode: 'reveal' } : null
    }
    if (linuxPackage === 'pacman') {
      const asset = find(new RegExp(`^quillmd-${v}-x86_64\\.pkg\\.tar\\.xz$`))
      return asset ? { asset, mode: 'reveal' } : null
    }
  }
  return null
}

// CFBundleShortVersionString of an Info.plist (XML, as electron-builder writes it).
export function plistVersion(xml) {
  const m = String(xml || '').match(/<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/)
  return m ? m[1].trim() : null
}

// electron-builder emits an XML Info.plist. A declared requirement must
// also hold after the verified ZIP is unpacked, before a swap is offered.
export function macBundleSupportsSystem(xml, macOSVersion, arch) {
  const global = String(xml).split(/<key>\s*LSMinimumSystemVersion\s*<\/key>/)
  if (global.length > 2) return false
  if (global.length === 2 && !meetsMacMinimum(macOSVersion, global[1].match(/^\s*<string>([^<]+)<\/string>/)?.[1])) return false
  const perArch = String(xml).split(/<key>\s*LSMinimumSystemVersionByArchitecture\s*<\/key>/)
  if (perArch.length === 1) return true
  const dictionary = perArch[1].match(/^\s*<dict>([\s\S]*?)<\/dict>/)
  if (perArch.length !== 2 || !dictionary || !['arm64', 'x64'].includes(arch)) return false
  const versions = new Map()
  let body = dictionary[1].trim()
  while (body) {
    const pair = body.match(/^<key>(arm64|x86_64)<\/key>\s*<string>([^<]+)<\/string>/)
    if (!pair || versions.has(pair[1]) || !meetsMacMinimum(pair[2], pair[2])) return false
    versions.set(pair[1], pair[2])
    body = body.slice(pair[0].length).trimStart()
  }
  return meetsMacMinimum(macOSVersion, versions.get(arch === 'x64' ? 'x86_64' : arch))
}

// Download sources for a release asset: GitHub itself, then public GitHub
// download mirrors. From mainland China github.com often runs at ~10–50 KB/s
// (a 130 MB installer: hours) while a mirror gives ~0.3–0.9 MB/s (measured
// 2026-10-26 on the Windows test PC). Mirrors only carry bytes: the SHA-256
// always comes from GitHub (the API's asset digest, else SHA256SUMS.txt
// fetched from github.com), so a bad mirror can waste a download, never
// install something else. Public mirrors come and go — several are tried.
export const DEFAULT_MIRRORS = ['https://ghfast.top/', 'https://gh-proxy.com/']
const GITHUB_DOWNLOAD = /^https:\/\/github\.com\/[^/]+\/[^/]+\/releases\/download\//

export function downloadSources(url, mirrors = DEFAULT_MIRRORS, { anyUrl = false } = {}) {
  const sources = [{ url, via: 'direct' }]
  if (anyUrl || GITHUB_DOWNLOAD.test(url)) {
    for (const prefix of mirrors) sources.push({ url: prefix + url, via: hostOf(prefix) })
  }
  return sources
}

export function hostOf(url) {
  try { return new URL(url).host } catch { return String(url || '') }
}

// probes: [{ source, speed (bytes/s), ok }]. Fastest first; GitHub itself
// wins when it is at least DIRECT_SHARE of the best (one hop fewer, no third
// party). Sources whose probe failed stay at the end, as a last resort.
export const DIRECT_SHARE = 0.7
export function rankSources(probes) {
  const ok = probes.filter((p) => p.ok && p.speed > 0).sort((a, b) => b.speed - a.speed)
  const failed = probes.filter((p) => !(p.ok && p.speed > 0))
  const direct = ok.find((p) => p.source.via === 'direct')
  if (direct && ok.length && direct !== ok[0] && direct.speed >= ok[0].speed * DIRECT_SHARE) {
    ok.splice(ok.indexOf(direct), 1)
    ok.unshift(direct)
  }
  return [...ok, ...failed].map((p) => p.source)
}

// "sha256:<hex>" (GitHub's asset digest) → hex, else null.
export function digestSha256(digest) {
  const m = String(digest || '').match(/^sha256:([0-9a-fA-F]{64})$/)
  return m ? m[1].toLowerCase() : null
}

// electron-builder's `latest*.yml` carries SHA-512 as base64, while digests
// computed here are hex — compare only after normalizing. Accepts either
// encoding and returns lowercase hex; '' when the value is not a valid
// SHA-512 in either encoding (callers must treat that as "no checksum",
// never as a value to compare against).
export function normalizeSha512(value) {
  const raw = String(value || '').trim().replace(/^["']|["']$/g, '')
  if (/^[0-9a-fA-F]{128}$/.test(raw)) return raw.toLowerCase()
  try {
    const bytes = Buffer.from(raw, 'base64')
    if (bytes.length === 64) return bytes.toString('hex')
  } catch { /* not base64 */ }
  return ''
}

export function updateChecksum(asset) {
  const sha512 = normalizeSha512(asset?.sha512)
  if (sha512) return { algo: 'sha512', value: sha512 }
  const sha256 = digestSha256('sha256:' + asset?.sha256)
  return sha256 ? { algo: 'sha256', value: sha256 } : null
}

// A successful refresh may change the bytes without changing the version
// or filename. A cached job is valid only for the exact verified target.
export function verifiedUpdateMatches(job, version, picked) {
  if (!job || !picked || job.version !== version || job.mode !== picked.mode || job.name !== picked.asset.name) return false
  const checksum = updateChecksum(picked.asset)
  return !!checksum && checksum.algo === job.algo && checksum.value === job.value
}

