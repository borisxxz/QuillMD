import assert from 'node:assert/strict'
import { XMLParser } from 'fast-xml-parser'
import { drawMarkmap, isMarkmapLanguage, markmapOptions, renderMarkmapForExport } from '../src/renderer/src/lib/markmap.js'

assert.equal(isMarkmapLanguage(' MarkMap '), true)
for (const lang of ['mermaid', 'markdown', 'svg', 'markmap extra', '']) assert.equal(isMarkmapLanguage(lang), false)
assert.deepEqual(markmapOptions({
  colorFreezeLevel: '2', initialExpandLevel: 1, spacingHorizontal: 30, spacingVertical: 20, maxWidth: 160,
  color: ['#456', '#112233'], layout: 'tree', theme: 'classic', extraJs: ['https://invalid.test/code.js']
}), { colorDepth: 2, foldLevel: 1, levelGap: 30, siblingGap: 20, wrapWidth: 160,
  color: ['#456', '#112233'], layout: 'tree', theme: 'classic' })
assert.deepEqual(markmapOptions({
  initialExpandLevel: -1, theme: 'constructor', layout: '__proto__', color: ['url(file:///bad)'], maxWidth: Infinity,
  colorFreezeLevel: {}, spacingHorizontal: '2e300', html: '<script/>', ['__proto__']: { unwanted: true }
}), {})

const parser = new XMLParser({ ignoreAttributes: false })
function checkSvg(svg) {
  const tree = parser.parse(svg, true)
  assert.ok(+tree.svg['@_width'] > 0 && +tree.svg['@_height'] > 0)
  for (const [, tag] of svg.matchAll(/<([^\s/>]+)/g)) {
    assert.ok(['svg', 'g', 'path', 'rect', 'text', 'tspan'].includes(tag), tag)
  }
  assert.doesNotMatch(svg, /<[^>]*\s(?:on\w+|src|href|xlink:href)=|url\s*\(|@import|NaN|Infinity/i)
}

const requests = []
globalThis.fetch = async url => { requests.push(url); throw new Error('Unexpected request') }
globalThis.Image = class { set src(url) { requests.push(url) } }

for (const eol of ['\n', '\r\n']) {
  const source = [
    '---', 'markmap:', '  initialExpandLevel: 1', '  color: ["#123456"]', '---',
    '# Root', '## Branch', '- Deep', '  - Bottom', '## Other'
  ].join(eol)
  const map = await drawMarkmap(source)
  checkSvg(map.svg)
  assert.match(map.svg, /Branch/)
  assert.match(map.svg, /#123456/)
  assert.doesNotMatch(map.svg, /Bottom|Deep/)
  assert.equal(map.folded.size, 2)
  const open = await drawMarkmap(source, { folded: new Set() })
  assert.match(open.svg, /Bottom/)
  const closed = await drawMarkmap(source, { folded: new Set(['root', 'stale']) })
  assert.deepEqual([...closed.folded], ['root'])
  assert.doesNotMatch(closed.svg, /Branch/)
  const picture = await renderMarkmapForExport(source)
  checkSvg(picture)
  assert.match(picture, /Bottom/)
  assert.match(picture, /fill="white"/)
}
for (const layout of ['tree', 'two-sided', 'org-chart']) {
  const map = await drawMarkmap(`---\nmarkmap:\n  layout: ${layout}\n---\n- First <!-- markmap: fold -->\n  - Child\n- Second`)
  checkSvg(map.svg)
  assert.match(map.svg, /Second/)
  assert.doesNotMatch(map.svg, /Child/)
}
console.log('PASS Markmap headings, lists, layout, options, fold controls, LF/CRLF, expanded static export')

const hostile = [
  '---', 'markmap:', '  color: ["url(https://invalid.test/color)"]',
  '  extraJs: ["https://invalid.test/script"]', '  theme: "__proto__"', '---',
  '# Root <script>neverRun()</script>', '- [label](javascript:neverRun)', '- [text](https://invalid.test/x)',
  '- ![remote alt](https://invalid.test/image)', '- ![local alt](file:///private.png)',
  '- <img src="https://invalid.test/y" onerror="neverRun()">',
  '- `</tspan><script>neverRun()</script>`', '- "quotes" & angles', '- **Bold**', '- [x] Task'
].join('\n')
for (const svg of [(await drawMarkmap(hostile)).svg, await renderMarkmapForExport(hostile)]) {
  checkSvg(svg)
  assert.match(svg, /remote alt/)
  assert.match(svg, /local alt/)
  assert.match(svg, /label/)
  assert.match(svg, /&lt;script&gt;/)
  assert.doesNotMatch(svg, /invalid\.test|file:|javascript:|private\.png/)
}
assert.deepEqual(requests, [])
for (const invalid of ['', 'no outline', '# ' + 'x'.repeat(65536), '# Root\n' + '- Leaf\n'.repeat(520),
  '# Bad\u0001text', '# Bad\uD800text', '# Bad\uFFFEtext']) {
  assert.equal(await renderMarkmapForExport(invalid), '')
}
assert.match(await renderMarkmapForExport('# Plan \u{1F4A1}'), /\u{1F4A1}/u)
console.log('PASS no active tags, links, scripts or requests, image alt only, oversized and empty map fallback')
