// Real filesystem, synthetic CSS and art only. Never touch a profile or create links.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { themeStore } from '../src/main/theme-store.js'
import { themeTarget } from '../src/main/theme-files.js'
import { documentLengths } from '../src/renderer/src/customThemes.js'

const root = await mkdtemp(join(tmpdir(), 'quill-theme-import-'))
const profile = join(root, 'themes')
const source = join(root, 'download')
const main = join(source, 'Light.css')
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const store = themeStore(profile)
const listNames = async () => (await store.list()).map((x) => x.name).sort()
try {
  await mkdir(join(profile, 'Bundle', 'Notes'), { recursive: true })
  await mkdir(join(source, 'Light', 'styles'), { recursive: true })
  await writeFile(join(profile, 'Light.css'), 'p { color: green }')
  await writeFile(join(profile, 'base.user.css'), 'p { color: blue }')
  await writeFile(join(profile, 'Bundle', 'Notes.css'), '@import "lib.css"; p { color: teal }')
  await writeFile(join(profile, 'Bundle', 'Notes', 'fonts.css'), 'p { color: olive }')
  await writeFile(join(profile, 'Bundle', 'lib.css'), 'h1 { color: purple }')
  assert.deepEqual(await listNames(), ['Light', 'Notes'])
  assert.match(await store.read('Bundle/Notes.css'), /purple/)
  await assert.rejects(store.remove('Light.css', () => true))
  await assert.rejects(store.remove('light', () => true))
  assert.equal(await readFile(join(profile, 'Light.css'), 'utf8'), 'p { color: green }')
  console.log('PASS manual themes, helper CSS and built-ins are isolated')

  const nested = join(source, 'Light', 'styles', 'entry.css')
  await writeFile(join(source, 'Light', 'pic 1.png'), Buffer.from(png, 'base64'))
  await writeFile(join(source, 'Light', 'font.woff2'), Buffer.from('wOF2synthetic'))
  await writeFile(join(source, 'Light', 'fake.png'), '<svg onload="test()"></svg>')
  await writeFile(join(root, 'private.css'), 'p { color: Salmon }')
  await writeFile(nested, [
    '@import "../../Light.css";',
    'h2 { color: var(--base); margin: 6px 1rem }',
    'p { background: url("../pic%201.png?v=2") no-repeat }',
    '@font-face { font-family: "Test"; src: url("../font.woff2?t=1") format("woff2") }',
    'p::before { content: "\\e701" }'
  ].join('\n'))
  const theme = [
    '@charset "utf-8";',
    '@IMPORT url("Light/styles/entry.css") screen;',
    '@import "../private.css";',
    '@import "%2e%2e%2fprivate.css";',
    '@import "https://remote.invalid/a.css";',
    '@im\\70ort "https://escape.invalid/import.css";',
    ':root { --base: #204050; --hm-ui-zoom: 0 }',
    '#write { max-width: 800px; background: url("Light/fake.png"); }',
    '.app { position: fixed; z-index: 9999; }',
    'p { background: UrL(https://remote.invalid/1); }',
    'p { background: u\\72l(https://remote.invalid/2); }',
    'p { background: url(//remote.invalid/3); }',
    'p { background: image-set("https://remote.invalid/4" 1x); }',
    'p { background: -webkit-image-set("https://remote.invalid/5" 1x); }',
    'p { color: expression(alert()); content: "</style><script>bad</script>"; }',
    'p { background: url("data:image/svg+xml;base64,PHN2Zz4="); cursor: url(file:///secret.png), auto; }',
    'p { background: url(javascript:test); --bad: image-set("https://remote.invalid/6"); }',
    'p { background: u/**/rl("https://remote.invalid/7"); }',
    'p { background: url("../../../file.png"); }'
  ].join('\n')
  await writeFile(main, theme)
  const { entry, skipped } = await store.add(main)
  assert(entry.imported)
  assert.equal(entry.name, 'Light (2)')
  assert(skipped >= 12)
  const css = await store.read(entry.file)
  assert.equal((css.match(/h2 \{/g) || []).length, 1)
  assert.match(css, /@media screen/)
  assert.match(css, /--base: #204050/)
  assert.match(css, /font\/woff2;base64/)
  assert(css.includes(png))
  assert(css.includes('\\e701'))
  assert.doesNotMatch(css, /import|https?:|\/\/remote|\.invalid|file:|javascript|script|svg|expression|salmon|z-index|fixed|--hm-ui-zoom/i)
  assert.equal((await store.add(main)).entry.name, 'Light (3)')
  assert.equal(await readFile(main, 'utf8'), theme)
  assert.deepEqual(await listNames(), ['Light', 'Light (2)', 'Light (3)', 'Notes'])
  console.log('PASS local CSS cycle, relative font + bitmap, escaped/shorthand CSS and same-name collision')

  const before = await listNames()
  for (const bad of ['<script>alert(1)</script>', 'a {', '@import "https://remote.invalid/x";', 'p{background:url(https://remote.invalid)}']) {
    await writeFile(main, bad)
    await assert.rejects(store.add(main))
  }
  await writeFile(main, 'a'.repeat(1024 * 1024 + 1))
  await assert.rejects(store.add(main), { code: 'THEME_LIMIT' })
  await assert.rejects(store.add(join(profile, 'base.user.css')))
  await assert.rejects(store.add(join(source, 'script.js')))
  for (const ref of ['../private.css', '..%2fprivate.css', 'a/%2e%2e/%2E%2E/b.css', 'C:/outside.css',
    'a.css:data', '//network/test.css', '%5C%5Cnetwork/test.css', 'LPT1.css', 'bundle.asar/p.css']) {
    assert.throws(() => themeTarget(source, source, ref))
  }
  for (const ref of ['../private.css', 'Bundle/../../private.css', 'Bundle/../Light.css', '.quillmd-imports/../Light.css', null]) {
    await assert.rejects(store.read(ref))
    await assert.rejects(store.remove(ref, () => true))
  }
  assert.deepEqual(await listNames(), before)
  console.log('PASS invalid / oversized input and path escapes create no themes')

  await rm(source, { recursive: true })
  const reopened = themeStore(profile)
  assert.equal(await reopened.read(entry.file), css)
  assert.equal(await reopened.remove(entry.file, () => false), false)
  assert.equal(await reopened.read(entry.file), css)
  await writeFile(join(profile, entry.file), 'p { background: url("https://remote.invalid"); color: purple; }')
  assert.equal(await reopened.read(entry.file), 'p { color: purple; }')
  assert.equal(await reopened.remove(entry.file, (name) => name === 'Light (2)'), true)
  await assert.rejects(reopened.read(entry.file))
  assert.equal((await readdir(join(profile, '.quillmd-imports'))).length, 1)
  assert.equal(await readFile(join(profile, 'Light.css'), 'utf8'), 'p { color: green }')
  assert.equal(documentLengths('16px'), 'calc(16px / var(--hm-ui-zoom, 1))')
  assert.equal(documentLengths('url("16px.png")'), 'url("16px.png")')
  console.log('PASS reopen without source, tampering, removal confirmation and CSS zoom')
} finally {
  await rm(root, { recursive: true, force: true })
}
