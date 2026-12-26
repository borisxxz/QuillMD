import { readFile } from 'node:fs/promises'
import { prepareFeed } from './release-feeds.mjs'

const { version } = JSON.parse(await readFile('package.json', 'utf8'))
const [platform, directory = 'dist'] = process.argv.slice(2)
const feed = { win: 'latest.yml', mac: 'latest-mac.yml', linux: 'latest-linux.yml' }[platform]
if (process.env.GITHUB_REF_TYPE === 'tag' && process.env.GITHUB_REF_NAME !== 'v' + version) {
  throw new Error('Tag and package version differ')
}
await prepareFeed(directory, feed, version)
console.log('Validated', feed, version)
