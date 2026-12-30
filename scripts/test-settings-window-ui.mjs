// Uses only a hidden built app, preconfigured offline in a fresh profile.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { connectCdp, sleep } from './lib/cdp.mjs'
import { launchBuiltElectron, stopBuiltElectron } from './lib/electron-test-app.mjs'

const root = await mkdtemp(join(tmpdir(), 'quill-settings-'))
const profileDir = join(root, 'profile')
const file = join(root, 'sample.md')
const source = '# Sample\r\n\r\nText before editing.\r\n'
const port = 27300 + process.pid % 300
const match = (page) => page.type === 'page' && page.url.includes('hmWindow=settings')
const windows = async () => (await (await fetch('http://127.0.0.1:' + port + '/json/list')).json()).filter(match)
const wait = async (fn, label) => {
  const deadline = Date.now() + 18000
  do {
    if (await fn()) return
    await sleep(80)
  } while (Date.now() < deadline)
  throw new Error('Timed out: ' + label)
}
const button = "[...document.querySelectorAll('.activity-item')].find(el => /^(设置|Settings)$/.test(el.title))"
const doc = "[...document.querySelectorAll('.ProseMirror')].find(el => el.offsetParent)"
const prefs = "JSON.parse(localStorage.getItem('horsemd.settings.v1') || '{}')"
const zoom = "Number(document.documentElement.style.getPropertyValue('--hm-ui-zoom'))"
let main
let panel
const selectZoom = async (client, value) => {
  await wait(() => client.evaluate('!!document.querySelector("#ui-zoom")'), 'zoom control')
  await client.evaluate(`(() => {
    const el = document.querySelector('#ui-zoom')
    el.value = '${value}'
    el.dispatchEvent(new Event('change', { bubbles:true }))
  })()`)
}
const attach = async () => {
  panel = await connectCdp({ port, match })
  await wait(() => panel.evaluate('!!document.querySelector(".settings-window .settings-nav-item.active")'), 'settings renderer')
  assert.equal(await panel.evaluate('window.api.windowRole'), 'settings')
  assert.equal(await panel.evaluate('window.api.getOfflineMode()'), true)
  assert.equal(await panel.evaluate(`['readFile','writeFile','historyList','syncRun','openSettingsWindow','exportWithPandoc','openImagePreview','setGlobalShortcuts'].some(key => key in window.api)`), false)
}
try {
  await mkdir(profileDir)
  await writeFile(join(profileDir, 'offline-mode.json'), JSON.stringify({ offlineMode: true }))
  await writeFile(file, source)
  main = await launchBuiltElectron({ port, profileDir, cleanProfile: false, settingsWindow: true, appArgs: [file] })
  assert.equal(await main.evaluate('window.api.getOfflineMode()'), true)
  await wait(() => main.evaluate(`!!${doc}?.querySelector('p')`), 'main editor')
  await main.evaluate(`(() => {
    const e = ${doc}
    const p = e.querySelector('p')
    e.focus()
    getSelection().collapse(p, p.childNodes.length)
  })()`)
  await main.send('Input.insertText', { text: ' Uncommitted' })
  await wait(() => main.evaluate(`${doc}.textContent.includes('Uncommitted')`), 'in-memory edit')
  await main.evaluate(`${button}.click()`)
  await attach()
  const [first] = await windows()
  assert.equal(await main.evaluate('window.api.openSettingsWindow({ section: "appearance" })'), true)
  assert.deepEqual((await windows()).map((page) => page.id), [first.id])
  assert.equal(await main.evaluate('!!document.querySelector(".settings-page")'), false)
  await selectZoom(panel, 150)
  await wait(() => main.evaluate(`${zoom} === 1.5 && ${prefs}.uiZoom === 150`), 'settings to main')
  assert.equal(await main.evaluate(`${doc}.textContent.includes('Uncommitted')`), true)
  // Explicitly use the legacy entry while the independent window is open.
  await main.evaluate(`${button}.dispatchEvent(new MouseEvent('click', { shiftKey:true, bubbles:true }))`)
  await wait(() => main.evaluate('!!document.querySelector(".settings-page")'), 'old settings tab')
  await main.evaluate(`[...document.querySelectorAll('.settings-nav-item')].find(n => /外观|Appearance/.test(n.textContent)).click()`)
  await selectZoom(main, 100)
  await wait(() => panel.evaluate(`${zoom} === 1 && document.querySelector('#ui-zoom').value === '100'`), 'main to settings')
  await panel.evaluate(`(() => {
    document.querySelector('.settings-nav-item.active').focus()
    setTimeout(() => window.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape'})), 80)
  })()`)
  await wait(async () => !(await windows()).length, 'Escape closes only settings')
  assert.equal(await main.evaluate('window.api.openSettingsWindow()'), true)
  await attach()
  assert.notEqual((await windows())[0].id, first.id)
  await wait(() => panel.evaluate('!!document.querySelector("#ui-zoom")'), 'remembered section')
  await main.evaluate(`[...document.querySelectorAll('.tab')].find(el => el.textContent.includes('sample.md')).click()`)
  await wait(() => main.evaluate(`!!${doc}?.textContent.includes('Uncommitted')`), 'unsaved text restored')
  assert.equal(await readFile(file, 'utf8'), source)
  console.log('PASS independent preferences: sandboxed role, singleton, old tab, two-way zoom, Escape, restart section, unsaved document and offline mode')
} finally {
  panel?.ws.close()
  if (main) await stopBuiltElectron(main)
  await rm(root, { force: true, recursive: true, maxRetries: 10, retryDelay: 150 })
}
