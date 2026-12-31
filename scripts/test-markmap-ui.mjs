// Adapted from HorseMD 3e797a544bc32d32083139957f35464deb1e3fee (MIT),
// scripts/test-markmap-ui.mjs. One background app and an isolated, offline profile.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launchBuiltElectron, stopBuiltElectron } from './lib/electron-test-app.mjs'
import { sleep } from './lib/cdp.mjs'
import { chooseContextExportFormat } from './lib/context-menu.mjs'
import { pressKey, typeTextLikeUser } from './lib/human-input.mjs'

const root = await mkdtemp(join(tmpdir(), 'quill-map-'))
const profileDir = join(root, 'profile')
const file = join(root, 'map.md')
const source = [
  '# Offline map', '', '```markmap', '# Roadmap', '## Branch', '- Inside', '## Outside', '```', '',
  '```markmap', '---', 'markmap:', '  theme: cards', '  initialExpandLevel: 1', '---', '# Plan', '## Stage', '- Hidden',
  '## [Label](https://invalid.test/link)', '## ![Alt](https://invalid.test/image)',
  '## Safe <script>window.__mapUnsafe = 1</script>', '```', '',
  '```markmap', 'Fallback code', '```', '', 'End of sample', ''
].join('\r\n')
const editor = "[...document.querySelectorAll('.ProseMirror')].find(e => e.offsetParent && e.isContentEditable)"
const block = i => `(${editor}).querySelectorAll('.milkdown-code-block')[${i}]`
const map = i => `${block(i)}?.querySelector('.preview svg.hm-markmap')`
const branch = `[...${map(0)}.querySelectorAll('.hm-markmap-branch')].find(g => g.textContent === 'Branch')`
const button = mode => `${block(0)}.querySelector('.hm-svg-mode button[data-mode="${mode}"]')`
let app
const js = code => app.evaluate(code)
async function wait(check, what) {
  for (let i = 0; i < 160; i++) {
    const result = await check()
    if (result) return result
    await sleep(100)
  }
  throw new Error(what)
}
async function click(expr, button = 'left') {
  await js(`(${expr}).scrollIntoView({ block: 'center' })`)
  await sleep(180)
  const point = await js(`(() => {
    const el = (${expr})
    const r = el.getBoundingClientRect()
    const x = r.left + r.width / 2, y = r.top + r.height / 2
    if (!el.contains(document.elementFromPoint(x, y))) return null
    return { x, y }
  })()`)
  assert.ok(point, 'obscured: ' + expr)
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
    await app.send('Input.dispatchMouseEvent', { type, button, clickCount: 1, ...point })
  }
}
try {
  await mkdir(profileDir)
  await writeFile(join(profileDir, 'offline-mode.json'), JSON.stringify({ offlineMode: true }))
  await writeFile(file, source)
  app = await launchBuiltElectron({ profileDir, cleanProfile: false, background: true,
    port: Number(process.env.CDP_PORT || 29700 + process.pid % 100),
    appArgs: [file, '--horsemd-input-trace', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'] })
  const send = app.send.bind(app)
  assert.equal(await js('window.api.getOfflineMode()'), true)
  await wait(() => js(`(${editor})?.dataset.horsemdReady === 'true' && !!${map(0)} && !!${map(1)} &&
    !!${block(2)}?.querySelector('.hm-svg-code-error')`), 'maps and code fallback')
  assert.equal(await js(`${map(1)}.textContent.includes('Hidden')`), false)
  assert.equal(await js(`${map(1)}.textContent.includes('Alt')`), true)
  const contrasts = await js(`(() => {
    const body = document.body
    const before = body.className
    const luminance = node => getComputedStyle(node).fill.match(/\\d+/g).slice(0, 3).reduce((sum, v, i) => {
      const c = v / 255
      return sum + [0.2126, 0.7152, 0.0722][i] * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
    }, 0)
    try {
      return ['light', 'dark'].map(theme => {
        body.classList.remove('light', 'dark')
        body.classList.add(theme)
        const card = ${map(1)}
        const text = luminance(card.querySelector('tspan'))
        const fill = luminance(card.querySelector('rect'))
        return (Math.max(text, fill) + 0.05) / (Math.min(text, fill) + 0.05)
      })
    } finally {
      body.className = before
    }
  })()`)
  assert.ok(contrasts.every(ratio => ratio >= 4.5), 'card contrast ' + contrasts)
  console.log('PASS light and dark card contrast', contrasts)
  assert.equal(await js(`!!${map(1)}.querySelector('a, image, script, foreignObject, [href], [onload]') ||
    !!window.__mapUnsafe || performance.getEntriesByType('resource').some(r => r.name.includes('invalid.test'))`), false)
  await click(branch)
  await wait(() => js(`(${branch}).getAttribute('aria-expanded') === 'false' && !${map(0)}.textContent.includes('Inside')`), 'fold branch')
  await js(`(${branch}).focus()`)
  await pressKey(send, { key: 'Enter', code: 'Enter' })
  await wait(() => js(`(${branch}).getAttribute('aria-expanded') === 'true' && document.activeElement === (${branch})`), 'expand by keyboard')
  await click(branch)
  await wait(() => js(`!${map(0)}.textContent.includes('Inside')`), 'fold again')
  await js(`${map(0)}.focus()`)
  await pressKey(send, { key: 'Enter', code: 'Enter' })
  const zoom = await wait(() => js("document.querySelector('.hm-image-lightbox img')?.getAttribute('src')"), 'enlarge')
  assert.match(decodeURIComponent(zoom), /Inside/)
  await pressKey(send, { key: 'Escape', code: 'Escape' })
  await wait(() => js("!document.querySelector('.hm-image-lightbox')"), 'close lightbox')
  assert.equal(await js("!!document.querySelector('.hm-save-fab')"), false)
  assert.equal(await readFile(file, 'utf8'), source)
  console.log('PASS offline maps, no active resources, fold, keyboard, enlarged picture and unchanged source')

  await click(button('code'))
  await wait(() => js(`${button('code')}.getAttribute('aria-pressed') === 'true'`), 'show code')
  const line = `[...${block(0)}.querySelectorAll('.cm-line')].find(l => l.textContent.includes('Outside'))`
  await click(line)
  await pressKey(send, { key: 'End', code: 'End' })
  await typeTextLikeUser(send, 'ABC')
  await wait(() => js(`${map(0)}.textContent.includes('OutsideABC') && !${map(0)}.textContent.includes('Inside')`), 'redraw current code only')
  await click(button('image'))
  await wait(() => js("!!document.querySelector('.hm-save-fab')"), 'edited document')
  await js("document.querySelector('.hm-save-fab').click()")
  const expected = source.replace('Outside', 'OutsideABC')
  await wait(async () => (await readFile(file, 'utf8')) === expected, 'save changed only the requested line')

  await click("document.querySelector('.tab.active')", 'right')
  await chooseContextExportFormat(js, 'HTML')
  const html = await wait(() => js(`[...document.querySelectorAll('iframe')].map(f => f.getAttribute('srcdoc') || '')
    .find(s => s.includes('End of sample'))`), 'HTML preview')
  const images = [...html.matchAll(/<img[^>]*src="data:image\/svg\+xml[^,]*,([^"]*)"/g)].map(m => decodeURIComponent(m[1]))
  assert.equal(images.length, 2)
  assert.match(images[0], /Inside/)
  assert.match(images[0], /OutsideABC/)
  assert.match(images[1], /Hidden/)
  assert.doesNotMatch(images.join(''), /invalid\.test|<(?:script|a|image|foreignObject)\b/i)
  assert.match(html, /Fallback code/)
  assert.equal(await readFile(file, 'utf8'), expected)
  console.log('PASS edit and save CRLF, fully expanded HTML export, invalid outline retained as code')
} finally {
  if (app) await stopBuiltElectron(app)
  await rm(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 })
}
