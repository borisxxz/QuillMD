import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import fs from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { registerFileSystemIpc } from '../src/main/filesystem.js'
import { registerWatcherIpc } from '../src/main/watchers.js'
import { findWikiFiles, readWikiDocument } from '../src/main/wiki-workspace.js'
import { lookupWiki } from '../src/renderer/src/lib/wiki-workspace.js'
import { findBacklinks } from '../src/renderer/src/lib/wiki-backlinks.js'

const file = (path) => ({ path })
const roots = ['/vault', '/other']
const from = '/vault/projects/source.md'
const notes = [
  '/vault/projects/nested/会议.md', '/vault/projects/nested/会议.mdx',
  '/vault/events/会议.md', '/other/会议.md', '/removed/秘密.md', '/vault2/错.md',
  '/vault/a/tie.md', '/vault/b/tie.md'
].map(file)
const search = (target, options = {}) => lookupWiki({ target, from, roots, files: notes, tabs: [], ...options })
const paths = async (...args) => (await search(...args)).paths
assert.deepEqual(await paths('会议'), ['/vault/projects/nested/会议.md', '/vault/projects/nested/会议.mdx'])
assert.deepEqual(await paths('会议.mdx'), ['/vault/projects/nested/会议.mdx'])
assert.deepEqual(await paths('会议.md'), ['/vault/projects/nested/会议.md'])
assert.deepEqual(await paths('events/会议'), ['/vault/events/会议.md'])
assert.deepEqual(await paths('../events/会议'), ['/vault/events/会议.md'])
assert.deepEqual(await paths('./会议'), [])
assert.deepEqual(await paths('tie'), ['/vault/a/tie.md', '/vault/b/tie.md'])
assert.deepEqual(await paths('tie', { files: notes.slice().reverse() }), ['/vault/a/tie.md', '/vault/b/tie.md'])
const many = await search('tie', { files: Array.from({ length: 150 }, (_, i) => file('/vault/' + i + '/tie.md')) })
assert.equal(many.paths.length, 128)
assert.equal(many.partial, true)
assert.deepEqual(await paths('秘密'), [])
assert.deepEqual(await paths('错'), [])
assert.deepEqual(await paths('秘密', { tabs: [file('/removed/秘密.md')] }), ['/removed/秘密.md'])
assert.deepEqual(await paths('会议.md', {
  files: [file('/vault/projects/deep/one/two/three/会议.md'), file('/other/会议.md')]
}), ['/vault/projects/deep/one/two/three/会议.md'])
assert.deepEqual(await paths('ét', {
  roots: ['C:/研究'], from: 'C:\\研究\\首页.md',
  tabs: [file('C:\\研究\\e\u0301t.md')], files: [file('C:/研究/e\u0301t.md')]
}), ['C:\\研究\\e\u0301t.md'])
assert.deepEqual(await paths('../events/会议', { roots: ['/vault', '/vault/projects'] }), [])
let calls = 0
const find = async (requested, name) => {
  calls++
  assert.deepEqual(requested, ['/vault'])
  assert.equal(name, '会议')
  return { files: [file('/vault/projects/会议.md')], complete: true }
}
for (const bad of ['../../other/会议', '/other/会议', 'C:\\会议', '\\\\share\\会议', 'http://a', 'file:会议',
  '../..', 'x\0a', 'x'.repeat(1001)]) assert.deepEqual(await paths(bad, { find }), [])
assert.deepEqual(await paths('会议.md', { find }), ['/vault/projects/nested/会议.md'])
assert.equal(calls, 0)
assert.deepEqual(await paths('会议', { files: [file('/other/会议.md')], find }), ['/vault/projects/会议.md'])
assert.equal(calls, 1)
assert.deepEqual(await search('none', { find: async () => { throw new Error('denied') } }), { paths: [], partial: true })
assert.deepEqual(await search('none', { find: async () => ({
  files: [file('/vault/none.md'), file('/removed/none.md')], complete: false
}) }), { paths: ['/vault/none.md'], partial: true })
const incoming = await findBacklinks({
  target: '/vault/a/tie.md', tabs: [{ path: from, id: 1, content: '[[tie]] and [[a/tie]]' }],
  files: [file('/vault/b/tie.md')], roots, live: new Map(), cancelled: () => false,
  read: async () => ''
})
assert.deepEqual(incoming.rows, [{ path: from, count: 1, line: 1 }])
console.log('PASS scoped wiki links, stale roots, explicit paths, extensions, ties and backlink agreement')

const scratch = await fs.mkdtemp(join(tmpdir(), 'quill-wiki-scope-'))
try {
  const a = join(scratch, '笔记')
  const b = join(scratch, '日程')
  const unlisted = join(scratch, '未加入')
  const put = async (folder, name = '会议.md') => {
    await fs.mkdir(folder, { recursive: true })
    const path = join(folder, name)
    await fs.writeFile(path, '正文')
    return path
  }
  const target = await put(join(a, '研究'))
  const other = await put(b, '会议.markdown')
  const outside = await put(unlisted)
  const secret = await put(join(a, '.hidden'))
  const ignored = await put(join(a, '.obsidian'))
  await put(join(a, 'node_modules'))
  await put(a, '会议.txt')
  const handlers = new Map()
  const ipc = { handle: (key, fn) => handlers.set(key, fn) }
  const trusted = {}
  const isMainFrame = (event) => event === trusted
  const watcherFactory = { watch: () => Object.assign(new EventEmitter(), { close() {} }) }
  const isWorkspaceRoot = registerWatcherIpc(ipc, { isMainFrame, watcherFactory, sendToRenderer() {} })
  registerFileSystemIpc(ipc, { isWorkspaceRoot, isMainFrame })
  const invoke = (key, ...args) => handlers.get(key)(trusted, ...args)
  const read = (...args) => invoke('fs:readWikiDocument', ...args)
  const lookup = (...args) => invoke('fs:findWikiFiles', ...args)
  assert.equal(await handlers.get('watch:start')({}, unlisted), false)
  assert.equal(await read(a, target), null)
  assert.equal(await invoke('watch:start', a), true)
  assert.equal(await invoke('watch:start', b, 'cloud'), true)
  assert.equal(await read(b, other), null)
  assert.equal(await handlers.get('fs:readWikiDocument')({}, a, target), null)
  assert.deepEqual(await handlers.get('fs:findWikiFiles')({}, [a], '会议'), { files: [], complete: false })
  assert.deepEqual(await lookup([a], '会议'), { files: [file(target)], complete: true })
  assert.equal(await invoke('watch:start', b), true)
  assert.deepEqual((await lookup([a, b], '会议')).files.map((v) => v.path).sort(), [target, other].sort())
  assert.deepEqual((await lookup([unlisted], '会议')).files, [])
  assert.equal((await read(a, target)).content, '正文')
  assert.equal(await invoke('fs:readWikiSource', a, target), '正文')
  assert.equal(await read(a, outside), null)
  assert.equal(await read(a, secret), null)
  assert.equal(await read(a, join(a, '会议.txt')), null)
  await invoke('settings:setShowHidden', true)
  assert.equal((await read(a, secret)).content, '正文')
  assert.equal(await read(a, ignored), null)
  const pending = read(b, other)
  await invoke('watch:stop', b)
  assert.equal(await pending, null, 'revoked while reading')
  assert.equal(await read(b, other), null, 'cloud alone cannot read')
  assert.equal(await invoke('fs:readWikiSource', b, other), null)
  const large = await put(a, 'large.md')
  await fs.truncate(large, 16 * 1024 * 1024 + 1)
  assert.deepEqual(await read(a, large), { error: 'too-large' })
  assert.equal(await invoke('fs:readWikiSource', a, large), null)
  assert.equal(await readWikiDocument(a, target, false, () => false), null)
  console.log('PASS main-frame IPC, hidden and ignored directories, size cap and mid-read workspace removal')

  const opened = []
  const io = {
    ...fs,
    async opendir(dir) {
      opened.push(dir)
      return fs.opendir(dir)
    }
  }
  const walk = (options = {}) => findWikiFiles([a], '会议', { allowed: isWorkspaceRoot, io, ...options })
  for (const limits of [{ maxDirs: 1 }, { maxEntries: 1 }, { maxMatches: 0 }, { ms: 0 }]) {
    assert.equal((await walk(limits)).complete, false)
  }
  assert.equal(opened.every((dir) => !relative(a, dir).startsWith('..')), true)
  assert.deepEqual((await walk({ allowed: () => false })).files, [])
  assert.deepEqual(await walk({ io: { ...io, opendir: async () => { throw new Error('EACCES') } } }),
    { files: [], complete: false })
  let release
  const blocked = new Promise((resolve) => { release = resolve })
  const timedOut = await walk({ ms: 15, io: { ...io, lstat: () => blocked } })
  assert.deepEqual(timedOut, { files: [], complete: false })
  release({ isDirectory: () => false })
  // Simulate a directory alias without creating a link or junction on disk.
  const alias = { ...io, realpath: (dir) => fs.realpath(dir === join(a, '研究') ? unlisted : dir) }
  assert.deepEqual(await walk({ io: alias }), { files: [], complete: false })
  const deep = join(a, ...Array(13).fill('dir'))
  const deepNote = await put(deep)
  assert.equal(await read(a, deepNote), null)
  assert.equal((await walk()).complete, false)
  assert.equal(opened.includes(deep), false)
  console.log('PASS bounded name-only walk, inaccessible directories, simulated aliases and depth cutoff')
} finally {
  await fs.rm(scratch, { recursive: true, force: true })
}
