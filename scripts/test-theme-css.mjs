// #154: Typora themes such as LapisCV keep their rules behind a relative
// `@import "lapis-cv/styles/main.css"` and load an icon font as
// `iconfont.ttf?t=…`. The theme is injected into one <style> with no base URL,
// so the main process must inline local imports (each resolved against its
// own file) and resolve url() queries before embedding local bytes.
// The renderer then scopes every selector
// to the writing area with one uniform extra ID of specificity.
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadThemeCss } from '../src/main/theme-css.js'
import { boostUserSelector, scopeThemeSelector } from '../src/renderer/src/customThemes.js'

const temp = await mkdtemp(join(tmpdir(), 'quill-theme-css-'))
const root = join(temp, 'themes')
try {
  await mkdir(join(root, 'lapis', 'styles'), { recursive: true })
  await mkdir(join(root, 'lapis', 'fonts'), { recursive: true })
  await writeFile(join(root, 'lapis', 'fonts', 'icon.ttf'), Buffer.from([0, 1, 0, 0]))
  await writeFile(join(root, 'lapis', 'fonts', 'bg.png'), Buffer.from('89504e470d0a1a0a', 'hex'))
  await writeFile(join(root, 'lapis.css'), [
    '@charset "utf-8";',
    '@import "lapis/styles/main.css";',
    "@import url('https://fonts.example.com/x.css');",
    ':root { --text-size: 10pt; }',
    "@font-face { font-family: 'Icon'; src: url('lapis/fonts/icon.ttf?t=1727014108932') format('truetype'); }",
    '@import "../outside.css";',
    '@import "lapis/missing.css";'
  ].join('\n'))
  await writeFile(join(root, 'lapis', 'styles', 'main.css'), [
    '@import "print.css" print;',
    'h2 { color: var(--accent); }',
    'body { background: url("../fonts/bg.png#frag"); }'
  ].join('\n'))
  await writeFile(join(root, 'lapis', 'styles', 'print.css'), 'h1 { color: black; }\n@import "main.css";')
  await writeFile(join(root, '..', 'outside.css'), 'h3 { color: red; }').catch(() => {})

  const css = await loadThemeCss(join(root, 'lapis.css'), root)
  assert.doesNotMatch(css, /@import|https?:|file:/i, 'no external or local file references remain')
  assert.ok(css.includes('h2 { color: var(--accent); }'), 'imported rules are inlined')
  assert.ok(css.indexOf('h2 { color') < css.indexOf(':root { --text-size'), 'inlined rules keep the @import position')
  assert.ok(css.includes('@media print {\nh1 { color: black; }'), 'media-qualified import is wrapped in @media')
  assert.ok(css.includes('url("data:font/ttf;base64,AAEAAA==")'), 'local font resolved with a query')
  assert.ok(css.includes('url("data:image/png;base64,iVBORw0KGgo=")'), 'imported file resolves url() against its own folder')
  assert.ok(!css.includes('h3 { color: red; }'), 'an import outside the themes folder is not read')
  assert.ok(!css.includes('@charset'), '@charset is dropped (not allowed mid-sheet)')
  assert.equal((css.match(/h2 \{ color/g) || []).length, 1, 'import cycles are read once')

} finally {
  await rm(temp, { recursive: true, force: true })
}

const cases = [
  ['h2', ':scope#write h2'],
  ['p:has(img[alt="avatar"])', ':scope#write p:has(img[alt="avatar"])'],
  ['::before', ':scope#write ::before'],
  ['ul ::marker', ':scope#write ul ::marker'],
  ['#write', ':not(#hm-theme):scope#write'],
  ['#write h1', ':not(#hm-theme):scope#write h1'],
  ['.markdown-body table', ':not(#hm-theme):scope.markdown-body table'],
  ['#writer', ':scope#write #writer'],
  ['html', ':scope#write'],
  [':root', ':scope#write'],
  ['body', ':scope#write'],
  ['body h2', ':scope#write h2'],
  ['body > #write', ':not(#hm-theme):scope#write'],
  ['html h2', ':scope#write h2']
]
for (const [input, expected] of cases) assert.equal(scopeThemeSelector(input), expected, input)

// Snippets: same +1 ID, no #write scoping (they may target the chrome).
for (const [input, expected] of [
  ['h1', ':not(#hm-theme) h1'],
  ['.milkdown .ProseMirror h2', ':not(#hm-theme) .milkdown .ProseMirror h2'],
  ['#write h1', ':not(#hm-theme) #write h1'],
  ['body', ':not(#hm-theme) body'],
  [':root', ':root'],
  ['html', 'html']
]) assert.equal(boostUserSelector(input), expected, `snippet ${input}`)

console.log('PASS theme CSS: local imports and assets embedded, remote imports blocked, selectors scoped to #write')
