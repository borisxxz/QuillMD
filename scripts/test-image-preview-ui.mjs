// Real desktop menu and isolated child; synthetic documents, no native picker.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { launchBuiltElectron, stopBuiltElectron } from './lib/electron-test-app.mjs'
import { chooseContextExportFormat } from './lib/context-menu.mjs'
import { connectCdp, sleep } from './lib/cdp.mjs'
import { pressKey } from './lib/human-input.mjs'

const port = Number(process.env.CDP_PORT || 30700 + process.pid % 300)
const root = await fs.mkdtemp(join(tmpdir(), 'quill-preview-ui-'))
const profileDir = join(root, 'profile')
const doc = join(root, 'Alpha.md')
const body = '# Alpha\n\nFixed snapshot A\n\n' + 'A paragraph below the fold.\n\n'.repeat(60)
const isPreview = (p) => p.type === 'page' && p.url.endsWith('/image-preview.html')
const windows = async () => (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).filter(isPreview)
const until = async (test, name) => {
  for (let i = 0; i < 160; i++) {
    if (await test()) return
    await sleep(150)
  }
  throw new Error('Timed out: ' + name)
}
let main
let preview
try {
  await fs.mkdir(profileDir)
  await fs.writeFile(join(profileDir, 'offline-mode.json'), JSON.stringify({ offlineMode: true }))
  await fs.writeFile(doc, body)
  main = await launchBuiltElectron({ profileDir, cleanProfile: false, port,
    appArgs: [doc, '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'] })
  await until(() => main.evaluate(`[...document.querySelectorAll('.ProseMirror')].some(e=>e.offsetParent && e.textContent.includes('Fixed snapshot A'))`), 'document')
  const point = await main.evaluate(`(() => {
    const node = [...document.querySelectorAll('.tab')].find(e => e.offsetParent && e.textContent.includes('Alpha'))
    const box = node.getBoundingClientRect()
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
  })()`)
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
    await main.send('Input.dispatchMouseEvent', { type, ...point, button: 'right', clickCount: 1 })
  }
  await chooseContextExportFormat(main.evaluate, '.png')
  preview = await connectCdp({ port, match: isPreview })
  const run = preview.evaluate
  const ready = () => run(`document.querySelector('main')?.dataset.state === 'ready' && document.querySelector('#image-preview')?.srcdoc.includes('Fixed snapshot A')`)
  await until(ready, 'PNG preview')
  assert(await run(`!window.api && !window.require && document.querySelector('#image-preview').getAttribute('sandbox') === ''`))
  assert.equal((await run(`window.imagePreview.save('stale-token')`)).code, 'expired')
  for (const [width, height, deviceScaleFactor] of [[1107, 755, 1], [627, 445, 2]]) {
    await preview.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile: false })
    const geometry = () => run(`(() => {
      const rect = (id) => document.querySelector('#image-' + id).getBoundingClientRect()
      const button = (id) => {
        const { left, top, width, height } = rect(id)
        return document.elementFromPoint(left + width / 2, top + height / 2)?.id
      }
      const r = rect('save')
      return {
        x:r.left + r.width / 2, y:r.top + r.height / 2,
        viewport:[innerWidth,innerHeight,devicePixelRatio],
        scroll:[document.documentElement.scrollWidth,document.documentElement.scrollHeight,scrollX,scrollY],
        controlsAtCenter:[button('cancel'),button('save')],
        save:r.toJSON(),cancel:rect('cancel').toJSON(),frame:rect('preview').toJSON(),
        holder:rect('frame').toJSON(),footer:document.querySelector('footer').getBoundingClientRect().toJSON(),
        fits:document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight,
        controls:button('cancel') === 'image-cancel' && button('save') === 'image-save' && rect('preview').bottom <= r.top
      }
    })()`)
    const initial = await geometry()
    let hit = initial
    // Switching the emulated DPR also resizes the native renderer. Wait for
    // its ResizeObserver and the iframe to agree with the new CSS viewport.
    const settled = () => hit.viewport[0] === width && hit.viewport[1] === height &&
      hit.viewport[2] === deviceScaleFactor && hit.fits && hit.controls &&
      Math.abs(hit.holder.width - hit.frame.width) < 1 && Math.abs(hit.holder.height - hit.frame.height) < 1
    for (let i = 0; i < 40 && !settled(); i++) {
      await sleep(100)
      hit = await geometry()
    }
    console.log(JSON.stringify({ width, initial, hit }))
    assert(settled(), 'preview or footer geometry at ' + width)
    // Consume the test click in capture phase, before any native save dialog.
    await run(`document.querySelector('#image-save').addEventListener('click',e=>{
      e.stopImmediatePropagation()
      window.hitImageSave = e.isTrusted
    },{once:true,capture:true})`)
    for (const type of ['mouseMoved','mousePressed','mouseReleased']) {
      await preview.send('Input.dispatchMouseEvent', { type, x:hit.x, y:hit.y, button:'left', clickCount:1 })
    }
    assert(await run('window.hitImageSave === true'))
    await run(`window.hitImageSave = false; document.querySelector('#image-theme').focus()`)
    await pressKey(preview.send, { key: 'Tab' })
    assert(await run(`document.activeElement?.id === 'image-width'`))
  }
  await preview.send('Emulation.clearDeviceMetricsOverride')
  await run(`(() => {
    const control=document.querySelector('#image-width')
    control.value='compact'
    control.dispatchEvent(new Event('input', { bubbles:true }))
  })()`)
  await until(() => run(`document.querySelector('#image-dimensions').textContent.includes('1488 px')`), 'compact at 2x')
  // Same name, different unsaved tab. Do not switch the current preview.
  const result = await main.evaluate(`window.api.openImagePreview({
    tabId:'another', tabNumber:2, source:{title:'Alpha', html:'<p>snapshot B</p>'}
  })`)
  assert(result.existing)
  await until(() => run(`!document.querySelector('#image-conflict').hidden`), 'conflict')
  assert.equal((await windows()).length, 1)
  assert(await run(`document.querySelector('#image-save').disabled && !document.querySelector('#image-preview').srcdoc.includes('snapshot B')`))
  await run(`document.querySelector('#image-keep').click()`)
  await until(() => run(`!document.querySelector('#image-save').disabled`), 'acknowledgment')
  // The native Escape handler may close the CDP target before key-up.
  await pressKey((method, params) => preview.ws.readyState === 1 && preview.send(method, params),
    { key: 'Escape' }).catch((error) => {
    if (preview.ws.readyState === 1) throw error
  })
  await until(async () => (await windows()).length === 0, 'Escape closes child')
  assert.equal(await fs.readFile(doc, 'utf8'), body)
  console.log('PASS PNG window: menu, isolation, stale token, layout, same-name conflict, Escape and original file')
} finally {
  preview?.ws.close()
  await stopBuiltElectron(main)
  await fs.rm(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 })
}
