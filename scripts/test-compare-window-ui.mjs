// Exercise the desktop tab menu and isolated reader using synthetic files only.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { launchBuiltElectron, stopBuiltElectron } from './lib/electron-test-app.mjs'
import { connectCdp, sleep } from './lib/cdp.mjs'
import { pressKey, typeTextLikeUser } from './lib/human-input.mjs'

const port = Number(process.env.CDP_PORT || 31100 + process.pid % 300)
const root = await fs.mkdtemp(join(tmpdir(), 'quill-compare-ui-'))
const profileDir = join(root, 'profile')
const doc = join(root, 'One.md')
const other = join(root, 'Two.md')
const body = '# Morning\n\nAnchor **alpha** and [Anchor](https://invalid.example).\n\n' +
  'A paragraph below the fold.\n\n'.repeat(60)
const reader = (p) => p.type === 'page' && p.url.endsWith('/compare.html')
const windows = async () => (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).filter(reader)
const until = async (test, name) => {
  for (let i = 0; i < 160; i++) {
    if (await test()) return
    await sleep(125)
  }
  throw new Error('Timed out: ' + name)
}
async function click(page, selector, button = 'left') {
  const point = await page.evaluate(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)})
    if (!element || element.disabled) return null
    const rect = element.getBoundingClientRect()
    const x = rect.left + rect.width / 2
    const y = rect.top + rect.height / 2
    return element.contains(document.elementFromPoint(x, y)) ? { x, y } : null
  })()`)
  assert.ok(point, 'unobscured control ' + selector)
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
    await page.send('Input.dispatchMouseEvent', { type, ...point, button, clickCount: 1 })
  }
}
let app
let child
try {
  await fs.mkdir(profileDir)
  await fs.writeFile(join(profileDir, 'offline-mode.json'), JSON.stringify({ offlineMode: true }))
  await fs.writeFile(doc, body)
  await fs.writeFile(other, '# Independent tab\n')
  app = await launchBuiltElectron({ profileDir, cleanProfile: false, port,
    appArgs: [doc, other, '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'] })
  await until(() => app.evaluate(`!!document.querySelector('.tab[title$="One.md"]') && !!document.querySelector('.tab[title$="Two.md"]')`), 'both files')
  await click(app, '.tab[title$="One.md"] .tab-title')
  const original = `[...document.querySelectorAll('.ProseMirror')].some(e=>e.offsetParent && e.textContent.includes('Anchor alpha'))`
  await until(() => app.evaluate(original), 'source editor')
  async function compare() {
    await click(app, '.tab.active .tab-title', 'right')
    const selector = '.tab-ctxmenu [data-command="file.compareWindow"]'
    await until(() => app.evaluate(`!!document.querySelector('${selector}')`), 'tab menu')
    await click(app, selector)
  }
  await compare()
  child = await connectCdp({ port, match: reader })
  const run = child.evaluate
  const visible = (selector) => run(`!!document.querySelector('${selector}')`)
  const revision = () => run(`Number(document.querySelector('main').dataset.revision)`)
  await until(() => visible('main[data-state=ready] #compare-content strong'), 'read-only snapshot')
  assert(await run(`!window.api && !window.require && typeof window.comparison.refresh === 'function'`))
  assert(!await visible('a, img, iframe, [contenteditable=true], textarea, #compare-content button'))
  assert(await run(`document.querySelector('#compare-content strong').textContent === 'alpha'`))
  assert.equal(await revision(), 1)
  await compare()
  await until(async () => await revision() === 2, 'repeat opens reuse the original window')
  assert.equal((await windows()).length, 1)
  for (const [width, height, deviceScaleFactor] of [[820, 710, 1], [390, 280, 2]]) {
    await child.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile: false })
    await until(() => run(`innerWidth === ${width} && innerHeight === ${height} && devicePixelRatio === ${deviceScaleFactor}`), 'resize')
    assert(await run(`document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight &&
      document.querySelector('#compare-content').scrollHeight > document.querySelector('#compare-content').clientHeight`))
    await click(child, '#compare-raw')
    await until(() => visible('#compare-content[data-mode=raw] pre'), 'source view')
    assert.equal(await run(`document.querySelector('#compare-content pre').textContent`), body)
    await run(`document.querySelector('#compare-content').focus()`)
    await pressKey(child.send, { key: 'a', code: 'KeyA', modifiers: 2 })
    // The rendered selection string trims the last line break. Check the
    // actual DOM range and a synthetic copy with no OS clipboard access.
    const copy = () => run(`(() => {
      const text = window.getSelection().getRangeAt(0).cloneContents().textContent
      const store = new DataTransfer()
      const event = new ClipboardEvent('copy', { clipboardData: store, bubbles: true, cancelable: true })
      document.querySelector('#compare-content').dispatchEvent(event)
      return { text, copied: store.getData('text/plain'), handled: event.defaultPrevented }
    })()`)
    assert.deepEqual(await copy(), { text: body, copied: body, handled: true })
    await run(`(() => {
      const text = document.querySelector('#compare-content pre').firstChild
      window.getSelection().setBaseAndExtent(text, 2, text, 9)
    })()`)
    assert.deepEqual(await copy(), { text: body.slice(2, 9), copied: body.slice(2, 9), handled: true })
    await click(child, '#compare-reading')
    await click(child, '#compare-zoom-in')
    await until(() => visible('#compare-content[data-mode=reading][data-zoom="110"]'), 'reader zoom')
    await click(child, '#compare-zoom-reset')
    await run(`document.querySelector('#compare-source').focus()`)
    await pressKey(child.send, { key: 'Tab' })
    assert(await run(`document.activeElement.id === 'compare-refresh'`))
    console.log('PASS geometry, pointer and Tab at', width, height, deviceScaleFactor)
  }
  await click(child, '#compare-find')
  await until(() => run(`document.activeElement.id === 'compare-query'`), 'search focus')
  await typeTextLikeUser(child.send, 'Anchor')
  await until(() => run(`document.querySelector('output').textContent === '1/2'`), 'search')
  await pressKey(child.send, { key: 'Enter' })
  assert(await run(`document.querySelector('output').textContent === '2/2'`))
  await pressKey(child.send, { key: 'Escape' })
  assert.equal(await visible('#compare-query'), false)
  await click(app, '.tab[title$="Two.md"] .tab-title')
  await until(() => app.evaluate(`document.querySelectorAll('.tab').length > 1 && !document.querySelector('.tab.active').textContent.includes('One')`), 'unrelated editor')
  await click(child, '#compare-refresh')
  await until(async () => await revision() > 2 && await visible('#compare-source:enabled'), 'refresh')
  assert(await run(`document.querySelector('#compare-content strong').textContent === 'alpha'`))
  await click(child, '#compare-source')
  await until(() => app.evaluate(`document.querySelector('.tab.active').textContent.includes('One') && ${original}`), 'focus original')
  await click(app, '.tab.active .tab-close')
  await until(() => visible('main[data-state=detached] #compare-refresh:disabled'), 'detached reader')
  assert(await visible('#compare-source:disabled'))
  assert(await run(`document.querySelector('#compare-content strong').textContent === 'alpha'`))
  await pressKey((method, params) => child.ws.readyState === 1 && child.send(method, params),
    { key: 'Escape' }).catch((error) => {
    if (child.ws.readyState === 1) throw error
  })
  await until(async () => (await windows()).length === 0, 'Escape closes reader')
  assert.equal(await fs.readFile(doc, 'utf8'), body)
  assert.equal(await fs.readFile(other, 'utf8'), '# Independent tab\n')
  console.log('PASS comparison window: same-tab reuse, scope, search, refresh, original tab, detachment and close')
} finally {
  child?.ws.close()
  await stopBuiltElectron(app)
  await fs.rm(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 })
}
