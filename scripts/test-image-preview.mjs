// Synthetic resources, no Electron processes, user profiles or network.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import fs from 'node:fs/promises'
import { existsSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import vm from 'node:vm'
import { imageRequest, imageSnapshot, imageDraft, localImagePath } from '../src/main/image-preview-source.js'
import { writeImagePart, publishImageParts, cleanupImageFiles } from '../src/main/image-publication.js'

const root = await fs.mkdtemp(join(tmpdir(), 'quill-image-preview-'))
try {
  const dir = join(root, 'source')
  await fs.mkdir(dir)
  const doc = join(dir, 'doc.md')
  const photo = join(dir, '图 1.png')
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
  await fs.writeFile(doc, '# Hello')
  await fs.writeFile(photo, png)
  await fs.writeFile(join(dir, 'fake.png'), 'local text')
  await fs.writeFile(join(root, 'outside.png'), png)
  const fileUrl = pathToFileURL(photo).href
  assert.equal(localImagePath(fileUrl, doc), photo)
  assert.equal(localImagePath('图%201.png?stamp=42', doc), photo)
  for (const ref of ['../outside.png', '..%2foutside.png', 'photo.png:stream', 'http://example.invalid/a.png',
    '//host/a.png', 'file://host/pic.png', 'file:///not-here.jpg', 'evil.js', 'photo.svg', 'aux.png']) {
    assert.equal(localImagePath(ref, doc), null, ref)
  }
  assert.equal(localImagePath(fileUrl, ''), null)
  const images = [fileUrl, 'https://example.invalid/b.png', '../outside.png', 'fake.png']
    .map((src, i) => ({ src, placeholder: 'horsemd-pdf-resource-000' + (i + 1) }))
  const html = '<p>snapshot A</p>' + images.map(({ placeholder }) => `<img src="${placeholder}">`).join('')
  const source = { title: 'A', html, images }
  assert.throws(() => imageRequest({ source, sourcePath: 'bad.md', tabId: 1 }))
  assert.throws(() => imageRequest({ source, sourcePath: doc }))
  const job = imageRequest({ source, sourcePath: doc, tabId: 'source-A', tabNumber: 2 })
  const snapshot = await imageSnapshot(job, new AbortController().signal)
  assert.equal(snapshot.skipped, 3)
  assert(snapshot.html.includes(png.toString('base64')))
  assert.doesNotMatch(snapshot.html, /outside|https|file:|horsemd-pdf-resource|local text/)
  await fs.rm(photo)
  const draft = imageDraft(snapshot, { theme: 'night', scale: 3, contentWidth: 'full' })
  assert(draft.html.includes(png.toString('base64')))
  assert.match(draft.html, /img-src data:;/)
  assert.doesNotMatch(draft.html, /https?:/)
  assert.equal(draft.options.contentWidth, 'standard')
  assert.equal(draft.scale, 3)
  assert.notEqual(draft.token, imageDraft(snapshot, {}).token)
  assert.throws(() => imageDraft(snapshot, { scale: 20 }))
  console.log('PASS frozen snapshot, local-only image paths, signatures, CSP, scale and unique tokens')

  const parts = []
  const large = Buffer.alloc(1024 * 1024 * 2 + 9, 23)
  await writeImagePart(parts, join(root, 'one.part'), png)
  await writeImagePart(parts, join(root, 'two.part'), large)
  const files = [join(root, 'one.png'), join(root, 'two.png')]
  let committed = false
  const aborted = () => { throw new Error('canceled') }
  const cancelAt = (size) => ({
    throwIfAborted() {
      if (existsSync(files[1]) && statSync(files[1]).size >= size) aborted()
    }
  })
  for (const size of [1024 * 1024, large.length]) {
    await assert.rejects(publishImageParts(parts, files, cancelAt(size), () => { committed = true }), /canceled/)
    assert(!committed && !files.some((path) => existsSync(path)), 'cancel rolls back every owned slice')
  }
  // A third party changed an already written slice before a cancellation.
  await assert.rejects(publishImageParts(parts, files, {
    throwIfAborted() {
      if (!existsSync(files[1])) return
      writeFileSync(files[0], 'replacement')
      aborted()
    }
  }), /canceled/)
  assert.equal(await fs.readFile(files[0], 'utf8'), 'replacement')
  assert(!existsSync(files[1]))
  await assert.rejects(publishImageParts(parts, files), { code: 'EEXIST' })
  assert.equal(await fs.readFile(files[0], 'utf8'), 'replacement')
  const results = [join(root, 'ok-1.png'), join(root, 'ok-2.png')]
  await publishImageParts(parts, results, undefined, () => { committed = true })
  assert(committed)
  assert.deepEqual(await fs.readFile(results[0]), png)
  assert.deepEqual(await fs.readFile(results[1]), large)
  await cleanupImageFiles(parts)
  assert(parts.every((part) => !existsSync(part.path)))
  console.log('PASS final chunk cancellation, rollback, concurrent replacement, no overwrite and cleanup')

  // Execute only the tiny preload with a local event emitter, and verify that
  // callbacks receive payload only, can unsubscribe and cannot access IPC.
  const preload = await fs.readFile(new URL('../src/preload/image-preview.js', import.meta.url), 'utf8')
  const ipcRenderer = new EventEmitter()
  let bridge
  vm.runInNewContext(preload.replace(/^import .* from 'electron'$/m, ''), {
    ipcRenderer, contextBridge: { exposeInMainWorld: (name, value) => {
      assert.equal(name, 'imagePreview')
      bridge = value
    } }
  })
  for (const [subscribe, channel] of [['onConflict', 'image-preview:conflict'], ['onCommitted', 'image-preview:committed']]) {
    const received = []
    const dispose = bridge[subscribe]((...args) => received.push(args))
    assert.equal(typeof dispose, 'function')
    ipcRenderer.emit(channel, { sender: ipcRenderer }, 'safe')
    assert.equal(dispose(), undefined)
    assert.equal(ipcRenderer.listenerCount(channel), 0)
    ipcRenderer.emit(channel, { sender: ipcRenderer }, 'stale')
    assert.deepEqual(received, [['safe']])
  }
  assert.equal(bridge.invoke, undefined)
  console.log('PASS dedicated preload, event redaction, explicit unsubscribe and no stale callbacks')
} finally {
  await fs.rm(root, { recursive: true, force: true })
}
