// Run after npm run build. Isolated synthetic document and preferences.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launchBuiltElectron, stopBuiltElectron } from './lib/electron-test-app.mjs'
import { sleep } from './lib/cdp.mjs'
import { DEFAULT_SETTINGS } from '../src/renderer/src/settings.js'

const dir = await mkdtemp(join(tmpdir(), 'quill-ui-zoom-'))
const file = join(dir, 'layout.md')
const profileDir = join(dir, 'profile')
const markdown = '# Layout\n\nTest paragraph.\n\n![test](image.svg)\n'
const selector = '.settings-ui-zoom'
const pref = "JSON.parse(localStorage.getItem('horsemd.settings.v1') || '{}')"
const zoom = "Number(document.documentElement.style.getPropertyValue('--hm-ui-zoom'))"
const editor = "[...document.querySelectorAll('.ProseMirror')].find((el) => el.offsetParent)"
let app
let zoomChanged = false
let fontChanged = false
async function waitFor(expression, label) {
  const end = Date.now() + 25000
  do {
    const result = await app.evaluate(expression)
    if (result) return result
    await sleep(80)
  } while (Date.now() < end)
  throw new Error('Timed out waiting for ' + label)
}
async function checkDocument(scale, expectedFont = 16) {
  const metrics = await waitFor(`(() => {
    const doc = ${editor}
    const img = doc?.querySelector('img:not(.ProseMirror-separator)')
    const p = doc?.querySelector('p')
    if (!p || !img?.naturalWidth || ${zoom} !== ${scale}) return null
    return {
      font: parseFloat(getComputedStyle(p).fontSize) * ${zoom},
      image: img.getBoundingClientRect().width * ${zoom},
      width: innerWidth,
      saved: ${pref}.uiZoom,
      fontSetting: ${pref}.fontSize
    }
  })()`, 'document at ' + scale)
  // The shared store writes only changed fields. Require an explicit saved
  // value after each control's first edit, including reset and relaunch.
  assert.equal(!zoomChanged && metrics.saved === undefined ? DEFAULT_SETTINGS.uiZoom : metrics.saved, scale * 100)
  assert.equal(!fontChanged && metrics.fontSetting === undefined ? DEFAULT_SETTINGS.fontSize : metrics.fontSetting, expectedFont)
  assert.ok(Math.abs(metrics.font - expectedFont) < 0.25, JSON.stringify(metrics))
  assert.ok(Math.abs(metrics.image - 240) < 2, JSON.stringify(metrics))
  return metrics.width
}
async function pdfGeometry() {
  const bytes = await app.evaluate(`(async () => {
    const html = Array.from({ length: 64 }, (_, n) => '<p>Row ' + n + ' test text.</p>').join('')
    const result = await window.api.previewPDF({ html }, 'synthetic.pdf', {})
    if (!result.ok) throw new Error('PDF preview failed')
    try { return Array.from(result.data) }
    finally { await window.api.disposePDFPreview(result.token) }
  })()`)
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const pdf = await getDocument({ data: new Uint8Array(bytes), disableFontFace: true }).promise
  try {
    const pages = []
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i)
      const text = await page.getTextContent()
      pages.push(text.items.filter((item) => item.str.trim()).map(({ str, transform }) => [str, transform]))
    }
    assert.ok(pages.flat().some(([s]) => s.includes('Row')), 'synthetic PDF must include the fixture')
    return pages
  } finally {
    await pdf.destroy()
  }
}
async function checkSourceAndWheel() {
  const sourceToggle = "document.querySelector('.status-right > button.status-btn:not(.hm-reading-btn)')"
  const textarea = "[...document.querySelectorAll('textarea.source-editor')].find((el) => el.offsetParent)"
  await app.evaluate(`${sourceToggle}.click()`)
  await waitFor(`!!(${textarea})?.value.includes('Test paragraph.')`, 'source editor')
  const sourceSize = await app.evaluate(`parseFloat(getComputedStyle(${textarea}).fontSize) * ${zoom}`)
  assert.ok(Math.abs(sourceSize - 16) < 0.25, 'source mode document font size')
  await app.evaluate(`${sourceToggle}.click()`)
  await checkDocument(2)
  for (const [deltaY, expected] of [[-120, 17], [120, 16]]) {
    await app.evaluate(`(() => {
      const p = ${editor}.querySelector('p')
      const box = p.getBoundingClientRect()
      p.dispatchEvent(new KeyboardEvent('keydown', { key: 'Control', ctrlKey: true, bubbles: true }))
      p.dispatchEvent(new WheelEvent('wheel', {
        ctrlKey: true, bubbles: true, cancelable: true, deltaY: ${deltaY},
        clientX: box.left + 8, clientY: box.top + 8
      }))
      p.dispatchEvent(new KeyboardEvent('keyup', { key: 'Control', bubbles: true }))
    })()`)
    await waitFor(`${pref}.fontSize === ${expected}`, 'Ctrl+wheel at 200%')
    fontChanged = true
    await checkDocument(2, expected)
  }
}
async function checkNarrowWindow() {
  // At 200% the minimum 720×480 desktop window has 360×240 CSS pixels.
  // CDP reports the emulated screen in device-independent pixels.
  const resize = (width, height) => app.send('Emulation.setDeviceMetricsOverride', {
    width, height, deviceScaleFactor: 1, mobile: false
  })
  try {
    await resize(720, 480)
    await sleep(200)
    if (await app.evaluate('innerWidth === 720')) await resize(360, 240)
    await waitFor('innerWidth === 360 && innerHeight === 240', 'minimum CSS viewport')
    for (const [button, menu] of [['.hm-stats', '.hm-stats-pop'], ['.hm-layout', '.hm-layout-pop']]) {
      const trigger = button + ' > .status-btn'
      const action = `document.querySelector('${trigger}').click()`
      assert.ok(await app.evaluate(`(() => {
        const target = document.querySelector('${trigger}')
        target.focus()
        const r = target.getBoundingClientRect()
        return target === document.activeElement && r.width >= 20 && r.left >= 0 && r.right <= innerWidth
      })()`), 'status control should be visible and focusable: ' + button)
      await app.evaluate(action)
      await sleep(250)
      const box = await app.evaluate(`document.querySelector('${menu}').getBoundingClientRect().toJSON()`)
      assert.ok(box.left >= -1 && box.top >= -1 && box.right <= 361 && box.bottom <= 241, JSON.stringify(box))
      await app.evaluate(action)
    }
    console.log('Minimum desktop window at 200%: visible stats and layout controls, popovers in bounds')
  } finally {
    await app.send('Emulation.clearDeviceMetricsOverride')
  }
}
async function selectZoom(percent) {
  await app.evaluate(`(() => {
    const button = [...document.querySelectorAll('button')].find((b) =>
      b.offsetParent && (/^(设置|Settings)$/.test(b.title) || /^(设置|Settings)$/.test(b.textContent.trim())))
    if (!button) throw new Error('Settings button unavailable')
    button.click()
  })()`)
  await waitFor("!!document.querySelector('.settings-nav-item')", 'settings navigation')
  await app.evaluate(`[...document.querySelectorAll('.settings-nav-item')].find((el) =>
    /外观|Appearance/i.test(el.textContent))?.click()`)
  await waitFor(`!!document.querySelector('${selector}')`, 'interface zoom control')
  const options = await app.evaluate(`(() => {
    const el = document.querySelector('${selector}')
    el.focus()
    el.value = '${percent}'
    el.dispatchEvent(new Event('change', { bubbles: true }))
    return [...el.options].map((o) => Number(o.value))
  })()`)
  assert.deepEqual(options, [80, 90, 100, 110, 120, 130, 140, 150, 175, 200])
  await waitFor(`${pref}.uiZoom === ${percent} && ${zoom} === ${percent / 100}`, 'persisted zoom')
  zoomChanged = true
  await sleep(200)
  assert.ok(await app.evaluate(`(() => {
    const el = document.querySelector('${selector}')
    const box = el.getBoundingClientRect()
    return el.labels?.length && el === document.activeElement && box.left >= 0 && box.right <= innerWidth + 1
  })()`), 'the labelled zoom control should stay visible and focused')
  await app.evaluate(`[...document.querySelectorAll('.tab')].find((el) => el.textContent.includes('layout.md')).click()`)
}
try {
  await mkdir(profileDir)
  await writeFile(join(profileDir, 'offline-mode.json'), JSON.stringify({ offlineMode: true }))
  await writeFile(file, markdown)
  await writeFile(join(dir, 'image.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="120"><rect width="240" height="120" fill="blue"/></svg>')
  const launch = () => launchBuiltElectron({
    profileDir, cleanProfile: false,
    port: 28100 + process.pid % 400, appArgs: [file]
  })
  app = await launch()
  assert.equal(await app.evaluate('window.api.getOfflineMode()'), true)
  const originalWidth = await checkDocument(1)
  const originalPdf = await pdfGeometry()
  for (const percent of [80, 150, 200]) {
    await selectZoom(percent)
    const width = await checkDocument(percent / 100)
    assert.ok(Math.abs(width * percent / 100 - originalWidth) < 3, 'native page zoom at ' + percent)
  }
  assert.deepEqual(await pdfGeometry(), originalPdf, 'PDF page count, text and coordinates at 200%')
  await checkSourceAndWheel()
  await checkNarrowWindow()
  // Close through the normal window action so Chromium flushes the isolated
  // localStorage record. The helper alone force-terminates on Windows.
  await app.evaluate('setTimeout(() => window.api.windowClose(), 100); true')
  for (let n = 0; n < 50 && app.child.exitCode === null; n++) await sleep(100)
  await stopBuiltElectron(app)
  app = await launch()
  assert.equal(await app.evaluate('window.api.uiZoomAtStart'), 200)
  await checkDocument(2)
  await selectZoom(100)
  assert.equal(await checkDocument(1), originalWidth)
  assert.equal(await readFile(file, 'utf8'), markdown)
  console.log('UI zoom passed: 80/100/150/200, stable font, image and PDF geometry, settings focus, source, Ctrl+wheel, restart, reset, unchanged file')
} finally {
  if (app) await stopBuiltElectron(app)
  await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 })
}
