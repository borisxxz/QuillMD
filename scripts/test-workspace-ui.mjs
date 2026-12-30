import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launchBuiltElectron, stopBuiltElectron } from './lib/electron-test-app.mjs'
import { sleep } from './lib/cdp.mjs'

const root = await mkdtemp(join(tmpdir(), 'quill-workspace-'))
const file = join(root, 'A long research document with spaces and a date.md')
const text = '# QuillMD test document\n'
let app
const waitFor = async (expr) => {
  for (let i = 0; i < 150; i++) {
    if (await app.evaluate(`Boolean(${expr})`)) return
    await sleep(100)
  }
  throw new Error('Timed out waiting for ' + expr)
}
const enter = async () => {
  for (const type of ['keyDown', 'keyUp']) {
    await app.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, text: type === 'keyDown' ? '\r' : '' })
  }
}
const openHome = async () => {
  await waitFor(`document.querySelector('.activity-home')`)
  await app.evaluate(`document.querySelector('.activity-home').click()`)
  await waitFor(`document.querySelector('.recent-open')`)
}
try {
  await writeFile(file, text)
  app = await launchBuiltElectron({ profileDir: join(root, 'profile'), port: 28200 + process.pid % 100, appArgs: [file] })
  await waitFor(`[...document.querySelectorAll('.ProseMirror')].some(n => n.offsetParent && n.textContent.includes('QuillMD test document'))`)
  await openHome()
  assert.equal(await app.evaluate(`document.querySelectorAll('.welcome-actions button').length`), 3)
  await app.evaluate(`document.querySelector('.recent-open').focus()`)
  if (process.env.QUILL_TEST_SCREENSHOT) {
    const shot = await app.send('Page.captureScreenshot', { format: 'png' })
    await writeFile(process.env.QUILL_TEST_SCREENSHOT, Buffer.from(shot.result.data, 'base64'))
  }
  await enter()
  await waitFor(`!document.querySelector('.welcome') && [...document.querySelectorAll('.ProseMirror')].some(n => n.offsetParent)`)
  await openHome()
  const metrics = await app.evaluate(`(() => {
    const pane = document.querySelector('.welcome')
    Object.assign(pane.style, { width: '320px', flex: 'none' })
    return [pane.scrollWidth, pane.clientWidth, getComputedStyle(pane.querySelector('.recent-time')).display]
  })()`)
  assert.ok(metrics[0] <= metrics[1] + 1, `narrow layout overflow: ${metrics}`)
  assert.equal(metrics[2], 'none')
  await app.evaluate(`document.querySelector('.recent-remove').focus()`)
  await enter()
  await waitFor(`document.querySelector('.welcome-empty')`)
  assert.equal(await readFile(file, 'utf8'), text)
  console.log('PASS workspace actions, narrow layout, keyboard open and remove, file untouched')
} finally {
  if (app) await stopBuiltElectron(app, { removeProfile: true })
  await rm(root, { recursive: true, force: true })
}
