import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { writeWordDocument } from '../src/main/pandoc-docx-tables.js'
import { collectWordImages } from '../src/renderer/src/lib/pandoc-word-images.js'
import { serializeImageHtml } from '../src/shared/image-layout.js'
import { MAX_WORD_IMAGES, MAX_WORD_IMAGE_BYTES, PAGE_BREAK_HTML } from '../src/shared/word-layout.js'

const src = 'pictures/图 & 1.png'
const caption = '图 1 & <br> **literal** "x" [link](file.txt)'
const html = serializeImageHtml({
  src, alt: 'A & B', caption, width: '96px', height: '48px', aspectLocked: false, align: 'float-left'
})
const icon = await readFile(new URL('../build/icons/48x48.png', import.meta.url))
const png = 'data:image/png;base64,' + icon.toString('base64')
const raw = value => ({ t: 'RawBlock', c: ['html', value + '\r\n'] })
const inline = value => ({ t: 'RawInline', c: ['html', value] })
const success = { code: 0, stderr: '', timedOut: false }
const read = blocks => async () => ({ ...success, stdout: JSON.stringify({ blocks }) })

async function convert(blocks, images) {
  let output
  const result = await writeWordDocument(html + PAGE_BREAK_HTML + '<br>', '3.15', {
    images, read: read(blocks),
    write: async json => {
      output = json && JSON.parse(json).blocks
      return success
    }
  })
  assert.equal(result.tableMergeFallback, false)
  return { result, output }
}

const literal = { t: 'CodeBlock', c: [['', [], []], html + PAGE_BREAK_HTML + '<br>'] }
const quote = { t: 'BlockQuote', c: [
  raw(PAGE_BREAK_HTML), raw(html),
  { t: 'Para', c: [{ t: 'Strong', c: [inline('<br>'), inline('<BR />'), inline('<br/>')] }] }
] }
const { result, output } = await convert([literal, quote], [{ html, png }])
assert.equal(result.wordLayoutWarning, null)
assert.deepEqual(output[0], literal)
const [page, figure, para] = output[1].c
assert.equal(page.c[0], 'openxml')
assert.match(page.c[1], /<w:br w:type="page"\/>/)
const [image, description] = figure.c[1].map(p => p.c[0])
assert.equal(image.t, 'Image')
assert.deepEqual(image.c[0][2], [['width', '96px'], ['height', '48px']])
assert.deepEqual(image.c[1], [{ t: 'Str', c: 'A & B' }])
assert.deepEqual(image.c[2], [png, ''])
assert.deepEqual(description, { t: 'Str', c: caption })
assert.deepEqual(para.c[0].c, Array(3).fill({ t: 'LineBreak' }))

// One GFM raw block can contain several toolbar blocks and trailing text.
const joined = await convert([raw([PAGE_BREAK_HTML, html, html, PAGE_BREAK_HTML, 'AFTER',
  '![literal](should-not-be-opened.png)'].join('\r\n'))], [{ html, png }])
assert.equal(joined.result.wordLayoutWarning, null)
assert.deepEqual(joined.output[0].c[1].slice(0, 4), [page, figure, figure, page])
assert.deepEqual(joined.output[0].c[1].slice(4).map(p => p.c[0].c),
  ['AFTER', '![literal](should-not-be-opened.png)'])
const mixed = await convert([raw(PAGE_BREAK_HTML + '\nvisible\n<script>\nhidden\n</script>')])
assert.equal(mixed.result.wordLayoutWarning, 'mixed')
assert.equal(mixed.output[0].c[1][1].c[0].c, 'visible')
assert.ok(!JSON.stringify(mixed.output).includes('hidden'))
const nested = await convert([raw('<section>\n' + html + '\n</section>')])
assert.equal(nested.result.wordLayoutWarning, 'mixed')
assert.equal(nested.output, null)
const inCode = await convert([raw('<pre>\n' + html + '\n</pre>')])
assert.equal(inCode.result.wordLayoutWarning, null)
assert.equal(inCode.output, null)
const trailing = await convert([raw(PAGE_BREAK_HTML + '\n10<br>20')])
assert.deepEqual(trailing.output[0].c[1][1].c, [{ t: 'Str', c: '10' }, { t: 'LineBreak' }, { t: 'Str', c: '20' }])
const leading = await convert([raw('<br>\r\n<BR />\r\nAFTER')])
assert.deepEqual(leading.output[0], {
  t: 'Para', c: [{ t: 'LineBreak' }, { t: 'LineBreak' }, { t: 'Str', c: 'AFTER' }]
})

// Source HTML must never be interpolated into OpenXML or used as a URL.
for (const bad of [html.slice(0, -1), html + html, html.replace('<img ', '<img onerror="x" '),
  html.replace('figcaption>', 'figcaption><u>'), html.replace('src=', 'broken=')]) {
  const res = await convert([raw(bad)], [{ html: bad, png }])
  assert.equal(res.output, null)
  assert.equal(res.result.wordLayoutWarning, 'mixed')
}
for (const invalid of [undefined, 'file:///other.png', 'https://invalid.example/a.png', 'data:image/svg+xml,<svg/>',
  png + ' " injected', 'data:image/png;base64,eA==']) {
  const res = await convert([raw(html)], [{ html, png: invalid }])
  assert.equal(res.result.wordLayoutWarning, 'images')
  assert.deepEqual(res.output[0].c[1].map(p => p.c[0].c), ['A & B', caption])
}
const untouched = await convert([literal, raw(PAGE_BREAK_HTML + '<div>tail</div>'), raw('<!-- ' + html + ' -->'),
  { t: 'Image', c: [['', [], []], [inline('<br>')], ['sample.png', '']] },
  inline('<br class="extra">'), inline('<br'), { t: 'Code', c: [['', [], []], '<br>'] }])
assert.equal(untouched.output, null)
assert.equal(untouched.result.wordLayoutWarning, 'mixed')
const many = await convert(Array.from({ length: MAX_WORD_IMAGES + 1 }, () => raw(html)), [{ html, png }])
assert.equal(many.output.filter(b => b.c[1][0].c[0].t === 'Image').length, MAX_WORD_IMAGES)
assert.equal(many.result.wordLayoutWarning, 'images')
assert.equal(many.output.at(-1).c[1].at(-1).c[0].c, caption)

// An older writer can still retain explicit breaks even without span support.
const older = await writeWordDocument('<!-- quillmd-table: {"merges":[{}]} -->\n10<br>20', '2.13', {
  read: read([{ t: 'Para', c: [inline('<br>')] }]),
  write: json => {
    assert.equal(JSON.parse(json).blocks[0].c[0].t, 'LineBreak')
    return success
  }
})
assert.equal(older.tableMergeFallback, true)
assert.equal(older.wordLayoutWarning, null)

// Unreadable or oversized JSON and a failed writer must disclose loss of
// layout, without claiming a nonexistent table failed.
for (const version of ['2.13', '3.15']) {
  for (const reader of [() => ({ code: 1 }), () => ({ ...success, stdout: 'bad' }),
    limit => ({ ...success, stdout: ' '.repeat(limit) }), read([raw(PAGE_BREAK_HTML)])]) {
    const outcome = await writeWordDocument(PAGE_BREAK_HTML, version, {
      read: reader, write: json => json ? { code: 1 } : success
    })
    assert.equal(outcome.wordLayoutWarning, 'fallback')
    assert.equal(outcome.tableMergeFallback, false)
  }
}

// Exercise the renderer gate without opening a file or issuing any request.
// A stale image from a different tab and untrusted sources must not be decoded.
let decoded = 0
const snapshot = (source, url, sourcePath = '/test/note.md') => {
  const value = serializeImageHtml({ src: source, width: '48px' })
  return collectWordImages({ querySelectorAll: () => [{
    src: url, currentSrc: url, dataset: { qmRawSrc: source },
    closest: () => ({ dataset: { value } }),
    complete: false, decode: async () => { decoded++ }
  }] }, value, sourcePath)
}
for (const source of ['https://invalid.example/i.png', '//invalid.example/p', 'file:///tmp/p.png',
  '../outside.png', '%2e%2e/outside.png', 'C:/other.png', '\\\\host\\share.png', 'data:image/svg+xml,<svg/>']) {
  assert.deepEqual(await snapshot(source, source), [])
}
assert.deepEqual(await snapshot('image.png', 'file:///other/image.png'), [])
assert.deepEqual(await snapshot('image.png', 'file:///test/image.png', null), [])
assert.equal(decoded, 0)
await snapshot('100% ready.png', 'file:///test/100%25%20ready.png')
assert.equal(decoded, 1)

// Simulated high-resolution inputs. No real bitmap allocation is necessary.
async function measuredEncodes(duplicate, bytes) {
  const nodes = Array.from({ length: 25 }, (_, i) => {
    const src = (duplicate ? 0 : i) + '.png'
    const url = 'file:///test/' + src
    const html = serializeImageHtml({ src, caption: 'figure ' + i })
    return {
      src: url, currentSrc: url, dataset: { qmRawSrc: src }, complete: true,
      naturalWidth: 4096, naturalHeight: 4096, closest: () => ({ dataset: { value: html } })
    }
  })
  const markdown = nodes.map(n => n.closest().dataset.value).join('\n\n')
  let encodes = 0
  globalThis.document = {
    createElement: () => ({
      getContext: () => ({ drawImage: () => {} }),
      toDataURL: () => { encodes++; return png.padEnd(bytes, 'A') }
    })
  }
  try {
    const images = await collectWordImages({ querySelectorAll: () => nodes }, markdown, '/test/note.md')
    return [encodes, images.length]
  } finally {
    delete globalThis.document
  }
}
assert.deepEqual(await measuredEncodes(false, MAX_WORD_IMAGE_BYTES), [1, 1])
assert.deepEqual(await measuredEncodes(false, MAX_WORD_IMAGE_BYTES + 1), [2, 0])
assert.deepEqual(await measuredEncodes(true, MAX_WORD_IMAGE_BYTES + 1), [1, 0])
assert.deepEqual(await measuredEncodes(true, png.length), [1, 25])
console.log('PASS Word image snapshots, caption literals, line/page breaks, malformed HTML and fallback warnings')
