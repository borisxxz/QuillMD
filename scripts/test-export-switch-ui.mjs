// CDP clicks bypass the operating system's drag regions. Check both the
// renderer response and the overlapping drag/no-drag rectangles (#220).
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launchBuiltElectron, stopBuiltElectron } from './lib/electron-test-app.mjs'
import { chooseContextExportFormat } from './lib/context-menu.mjs'
import { sleep } from './lib/cdp.mjs'

const root = await mkdtemp(join(tmpdir(), 'quill-export-switch-'))
const profileDir = join(root, 'profile')
const file = join(root, 'sample.md')
const text = '# Sample\n\n## Second\n\nSynthetic export.\n'
let app
const js = code => app.evaluate(code)
const waitFor = async (code, name) => {
  for (let i = 0; i < 150; i++) {
    if (await js(`Boolean(${code})`)) return
    await sleep(80)
  }
  const state = await js(`({
    tabs: document.querySelectorAll('.tab').length,
    editors: [...document.querySelectorAll('.ProseMirror')].map(e => [!!e.offsetParent, e.textContent.length]),
    busy: document.querySelector('.hm-pdf-studio')?.getAttribute('aria-busy')
  })`)
  throw new Error('Timed out: ' + name + ' ' + JSON.stringify(state))
}

// Executed inside the synthetic page. A layer painted above a draggable
// rectangle still needs an explicit no-drag exclusion in document order.
function point(node, inset) {
  const target = node.closest('button') || node
  if (target.closest('.hm-pdf-settings')) target.scrollIntoView({ block: 'center', behavior: 'instant' })
  const rect = node.getBoundingClientRect()
  const x = rect.left + (inset ?? rect.width / 2)
  const y = rect.top + rect.height / 2
  const hit = document.elementFromPoint(x, y)
  const regions = []
  for (const el of document.querySelectorAll('*')) {
    const region = getComputedStyle(el).webkitAppRegion
    if (region !== 'drag' && region !== 'no-drag') continue
    const r = el.getBoundingClientRect()
    if (x >= r.left && x < r.right && y >= r.top && y < r.bottom) {
      regions.push({ region, className: el.className })
    }
  }
  return { x, y, hit: !!hit && target.contains(hit), regions }
}
const blocked = []
const check = async (label, code, inset) => {
  const { x, y, hit, regions } = await js(`(${point})(${code}, ${inset})`)
  assert(hit, label + ' is obscured')
  if (regions.at(-1)?.region === 'drag') blocked.push({ label, x, y, regions })
  return { x, y }
}
const click = async (coordinates, button = 'left') => {
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
    await app.send('Input.dispatchMouseEvent', { type, ...coordinates, button, clickCount: 1 })
  }
}
try {
  await mkdir(profileDir)
  await writeFile(join(profileDir, 'offline-mode.json'), JSON.stringify({ offlineMode: true }))
  await writeFile(file, text)
  app = await launchBuiltElectron({ profileDir, cleanProfile: false, port: 29000 + process.pid % 300,
    appArgs: [file, '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'] })
  assert.equal(await js('window.api.getOfflineMode()'), true)
  await waitFor("[...document.querySelectorAll('.ProseMirror')].some(e => e.offsetParent && e.textContent.includes('Synthetic export'))", 'sample')
  const drag = selector => js(`getComputedStyle(document.querySelector('${selector}')).webkitAppRegion`)
  assert.equal(await drag('.activity-bar'), 'drag')
  assert.equal(await drag('.activity-item'), 'no-drag')
  for (const format of ['PDF', 'HTML']) {
    await click(await check('active tab', "document.querySelector('.tab.active')"), 'right')
    await waitFor("document.querySelector('.tab-ctxmenu')", 'tab menu')
    await check('tab menu', "document.querySelector('.tab-ctxmenu button')")
    await chooseContextExportFormat(js, format)
    const switches = "document.querySelectorAll('.hm-pdf-switch')"
    await waitFor(switches + '.length > 0', format)
    assert.equal(await drag('.hm-pdf-studio-header'), 'drag')
    let count = 0
    for (; count < await js(switches + '.length'); count++) {
      const toggle = `${switches}[${count}]`
      const state = `${toggle}.getAttribute('aria-checked')`
      // Leave each switch enabled to exercise its newly revealed children too.
      for (const part of ['.hm-pdf-switch-track', 'b', 'em']) {
        const label = format + ' switch ' + count + ' ' + part
        const before = await js(state)
        assert.match(before, /^(true|false)$/)
        await click(await check(label, `${toggle}.querySelector('${part}')`))
        await waitFor(state + ' === "' + (before === 'false') + '"', label)
      }
      if (await js(state) !== 'true') {
        await click(await check('enable ' + count, toggle))
        await waitFor(state + ' === "true"', 'nested controls')
      }
    }
    assert(count > 0)
    if (format === 'PDF') {
      await check('pagination selector', "document.querySelector('.hm-pdf-settings section:nth-of-type(2) select')", 6)
      const range = "document.querySelector('.hm-pdf-settings section:last-child input')"
      await click(await check('page ranges', range, 6))
      assert.equal(await js(`document.activeElement === ${range}`), true)
    }
    await click(await check('close', "document.querySelector('.hm-pdf-close')"))
    await waitFor("!document.querySelector('.hm-pdf-studio')", 'close ' + format)
    assert.equal(await drag('.activity-bar'), 'drag')
    console.log(format, count, 'switches answered on track, label and state')
  }
  assert.equal(await readFile(file, 'utf8'), text)
  assert.deepEqual(blocked, [], 'export controls must not overlap active drag regions')
  console.log('PASS offline export switches, page controls, draggable headers and original document')
} finally {
  if (app) await stopBuiltElectron(app)
  await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 })
}
