// Copy the release assets that GitHub Actions just built into the CNB
// repository's Release. GitHub remains the build source; CNB is the mirror
// used by users who cannot reach GitHub directly.
//
// Required environment:
//   GH_TOKEN     — GitHub token (the workflow's GITHUB_TOKEN is enough)
//   CNB_TOKEN    — CNB access token with repo-release:rw
// Optional:
//   CNB_REPO     — default boris007/QuillMD
//   GITHUB_REPOSITORY, GITHUB_REF_NAME — provided by Actions

import { createHash } from 'node:crypto'
import { verifyReleaseAssets } from './release-feeds.mjs'

const GH_TOKEN = process.env.GH_TOKEN || ''
const CNB_TOKEN = process.env.CNB_TOKEN || ''
const CNB_REPO = process.env.CNB_REPO || 'boris007/QuillMD'
const GITHUB_REPO = process.env.GITHUB_REPOSITORY || 'borisxxz/QuillMD'
const TAG = process.env.RELEASE_TAG || process.env.GITHUB_REF_NAME || String(process.env.GITHUB_REF || '').replace(/^refs\/tags\//, '')
const CNB_API = process.env.CNB_API || 'https://api.cnb.cool'

if (!GH_TOKEN) throw new Error('GH_TOKEN is required')
if (!CNB_TOKEN) throw new Error('CNB_TOKEN is required (configure it as a GitHub Actions secret)')
if (!TAG) throw new Error('release tag is missing')

const ghHeaders = {
  Authorization: `Bearer ${GH_TOKEN}`,
  Accept: 'application/vnd.github+json',
  'User-Agent': 'QuillMD-release-mirror',
}
const cnbHeaders = {
  Authorization: `Bearer ${CNB_TOKEN}`,
  Accept: 'application/vnd.cnb.api+json',
  'User-Agent': 'QuillMD-release-mirror',
}

async function json(url, init) {
  const response = await fetch(url, init)
  const text = await response.text()
  let data = null
  try { data = text ? JSON.parse(text) : null } catch { data = text }
  if (!response.ok) throw new Error(`${init?.method || 'GET'} ${url} -> ${response.status}: ${text.slice(0, 500)}`)
  return data
}

async function findGitHubReleaseByTag(tag) {
  for (let page = 1; page <= 20; page++) {
    const batch = await json(`https://api.github.com/repos/${GITHUB_REPO}/releases?per_page=100&page=${page}`, {
      headers: ghHeaders,
    })
    if (!Array.isArray(batch) || batch.length === 0) break
    const hit = batch.find((item) => item.tag_name === tag)
    if (hit) return hit
    if (batch.length < 100) break
  }
  return null
}

async function findCnbReleaseByTag(tag) {
  for (let page = 1; page <= 20; page++) {
    const batch = await json(`${CNB_API}/${CNB_REPO}/-/releases?page=${page}&page_size=100`, {
      headers: cnbHeaders,
    })
    if (!Array.isArray(batch) || batch.length === 0) break
    const hit = batch.find((item) => item.tag_name === tag)
    if (hit) return hit
    if (batch.length < 100) break
  }
  return null
}

async function main() {
  // The tag endpoint does not return draft releases, and the workflow runs
  // while the GitHub release is still draft. List releases (paginated) and pick
  // the tag; the Actions token can see drafts in its own repository.
  const release = await findGitHubReleaseByTag(TAG)
  if (!release) throw new Error(`GitHub release ${TAG} was not found (draft included)`)
  const assets = Array.isArray(release.assets) ? release.assets : []
  if (!assets.length) throw new Error(`GitHub release ${TAG} has no assets`)
  if (!release.draft || !/^v\d+\.\d+\.\d+$/.test(TAG)) throw new Error('Expected a new version draft')
  const version = TAG.slice(1)
  verifyReleaseAssets(version, assets)
  const only = String(process.env.CNB_SYNC_ASSETS || '')
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean)
  const selected = only.length ? assets.filter((asset) => only.includes(asset.name)) : assets
  if (!selected.length) throw new Error(`no selected release assets matched CNB_SYNC_ASSETS=${only.join(',')}`)

  let cnbRelease = await findCnbReleaseByTag(TAG)
  if (cnbRelease && !(cnbRelease.draft || cnbRelease.is_draft)) {
    // The mirror may have succeeded before a GitHub publication failure.
    // A retry may verify this version, never replace it.
    verifyReleaseAssets(version, assets, cnbRelease.assets || [])
    console.log(`CNB release ${TAG} is already published and matches every GitHub asset`)
    return
  }
  let createdAsDraft = false
  if (!cnbRelease) {
    // Create as draft first so mid-transfer failures never expose a partial public latest release.
    cnbRelease = await json(`${CNB_API}/${CNB_REPO}/-/releases`, {
      method: 'POST',
      headers: { ...cnbHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tag_name: TAG,
        name: release.name || `QuillMD ${TAG.replace(/^v/, '')}`,
        body: release.body || '',
        draft: true,
        prerelease: Boolean(release.prerelease),
        make_latest: 'false',
      }),
    })
    createdAsDraft = true
  }

  const releaseId = cnbRelease.id
  const existing = new Set((cnbRelease.assets || []).map((asset) => asset.name))
  // A broken asset can keep its name across a rebuild (the v0.0.3 NSIS fix).
  // CNB_FORCE_SYNC=1 re-uploads every selected GitHub asset instead of only new names.
  const force = process.env.CNB_FORCE_SYNC === '1'
  const missing = force ? selected : selected.filter((asset) => !existing.has(asset.name))
  console.log(`CNB release ${TAG}: ${existing.size}/${assets.length} assets present; transferring ${missing.length}${force ? ' (forced replacement)' : ''}`)
  console.log(`selected: ${selected.map((asset) => asset.name).join(', ')}`)

  for (const [index, asset] of missing.entries()) {
    const expectedSize = Number(asset.size) || 0
    console.log(`[${index + 1}/${missing.length}] ${asset.name} (${(expectedSize / 1024 / 1024).toFixed(1)} MB)`)
    // Draft-release browser URLs are untagged and require authenticated API
    // access. Use the asset API URL with an octet-stream Accept; GitHub
    // redirects to the signed object URL.
    const download = await fetch(asset.url, {
      headers: {
        Authorization: `Bearer ${GH_TOKEN}`,
        Accept: 'application/octet-stream',
        'User-Agent': 'QuillMD-release-mirror',
      },
    })
    if (!download.ok) throw new Error(`download ${asset.name} -> HTTP ${download.status}`)
    const bytes = Buffer.from(await download.arrayBuffer())
    if (expectedSize && bytes.length !== expectedSize) {
      throw new Error(`size mismatch for ${asset.name}: ${bytes.length} != ${expectedSize}`)
    }
    if ('sha256:' + createHash('sha256').update(bytes).digest('hex') !== asset.digest) {
      throw new Error(`GitHub download digest mismatch for ${asset.name}`)
    }

    const upload = await json(`${CNB_API}/${CNB_REPO}/-/releases/${releaseId}/asset-upload-url`, {
      method: 'POST',
      headers: { ...cnbHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        asset_name: asset.name,
        size: bytes.length,
        overwrite: force,
        ttl: 0,
      }),
    })
    const put = await fetch(upload.upload_url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: bytes,
    })
    if (!put.ok) throw new Error(`upload ${asset.name} -> HTTP ${put.status}`)
    const verify = await fetch(upload.verify_url, { method: 'POST', headers: cnbHeaders })
    if (!verify.ok) throw new Error(`verify ${asset.name} -> HTTP ${verify.status}`)
    console.log(`  OK ${asset.name}`)
  }

  // A targeted retry must still verify every platform before enabling auto-update.
  // The attachment service can take a few seconds to expose the final digest.
  let final
  for (const wait of [0, 2000, 5000, 10000, 20000]) {
    if (wait) await new Promise(resolve => setTimeout(resolve, wait))
    final = await json(`${CNB_API}/${CNB_REPO}/-/releases/${releaseId}`, { headers: cnbHeaders })
    if (final.assets?.length === assets.length && final.assets.every(item => item.hash_value)) break
  }
  const finalAssets = final.assets || []
  verifyReleaseAssets(version, assets, finalAssets)
  if (createdAsDraft || final.draft || final.is_draft) {
    await json(`${CNB_API}/${CNB_REPO}/-/releases/${releaseId}`, {
      method: 'PATCH',
      headers: { ...cnbHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        draft: false,
        prerelease: Boolean(release.prerelease),
        make_latest: 'true',
      }),
    })
    console.log(`Published CNB release ${TAG} after verifying all assets`)
  }
  console.log(`CNB mirror complete: ${finalAssets.length}/${assets.length} assets`)
}

main().catch((error) => {
  console.error(`CNB release mirror failed: ${error?.message || error}`)
  process.exit(1)
})
