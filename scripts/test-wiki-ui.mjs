import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launchBuiltElectron, stopBuiltElectron } from './lib/electron-test-app.mjs'
import { sleep } from './lib/cdp.mjs'

const root = await mkdtemp(join(tmpdir(), 'quill-workspace-'))
const file = join(root, 'A long research document with spaces and a date.md')
const text = '# QuillMD test document\n\n[[Notes|Go]] and `[[ignored]]` and ![[embed]]\n'
let app
const waitFor = async (expr) => {
  for (let i = 0; i < 150; i++) {
    if (await app.evaluate(`Boolean(${expr})`)) return
    await sleep(100)
  }
  throw new Error('Timed out waiting for ' + expr)
}
const notes = join(root, 'Notes.md')
try {
  await writeFile(file, text)
  await writeFile(notes, '# Target document')
  app = await launchBuiltElectron({ profileDir: join(root, 'profile'), port: 28500 + process.pid % 100, appArgs: [notes, file] })
  await waitFor(`[...document.querySelectorAll('.hm-wiki-text')].some(n => n.offsetParent)`)
  const links = await app.evaluate(`[...document.querySelectorAll('.hm-wiki-text')].map(n => n.textContent)`)
  assert.deepEqual(links, ['[[Notes|Go]]'])
  const point = await app.evaluate(`(() => { const r = document.querySelector('.hm-wiki-text').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()`)
  for (const type of ['mousePressed', 'mouseReleased']) {
    await app.send('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1, modifiers: process.platform === 'darwin' ? 4 : 2 })
  }
  await waitFor(`[...document.querySelectorAll('.ProseMirror')].some(n => n.offsetParent && n.textContent.includes('Target document'))`)
  assert.equal(await readFile(file, 'utf8'), text)
  console.log('PASS wiki navigation, code and embeds skipped, file untouched')
} finally {
  if (app) await stopBuiltElectron(app, { removeProfile: true })
  await rm(root, { recursive: true, force: true })
}
