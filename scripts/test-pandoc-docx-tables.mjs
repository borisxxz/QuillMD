import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildPandocArgs } from '../src/main/pandoc-core.js'
import { writeWordDocument } from '../src/main/pandoc-docx-tables.js'
import { writePandocOutput } from '../src/main/pandoc-output.js'
import { serializeTableMetaComment } from '../src/renderer/src/lib/table-layout.js'
import { checkMergedColumns, columnMarker, columnRows } from './lib/word-merged-columns.mjs'

const attrs = ['', [], []]
const align = { t: 'AlignDefault' }
const paragraph = text => ({ t: 'Plain', c: [{ t: 'Str', c: text }] })
const bold = { t: 'Plain', c: [{ t: 'Strong', c: [{ t: 'Str', c: '铝合金' }] }] }
const cell = text => [attrs, align, 1, 1, text === '' ? [] : [typeof text === 'string' ? paragraph(text) : text]]
const row = (...texts) => [attrs, texts.map(cell)]
const table = () => ({ t: 'Table', c: [
  attrs, [null, []], Array.from({ length: 3 }, () => [align, { t: 'ColWidthDefault' }]),
  [attrs, [row('编号', '样品', '备注')]],
  [[attrs, 0, [], [row('001', bold, '甲|乙'), row('002', '', 'B'), row('003', 'A & B', 'C')]]],
  [attrs, []]
] })
const rect = { r: 1, c: 0, rs: 2, cs: 2 }
const side = { r: 1, c: 2, rs: 2, cs: 1 }
const marker = serializeTableMetaComment({ merges: [rect] })
const raw = text => ({ t: 'RawBlock', c: ['html', text + '\n'] })
const doc = blocks => ({ 'pandoc-api-version': [1, 24], meta: {}, blocks })
const readResult = blocks => ({ code: 0, stdout: JSON.stringify(doc(blocks)), stderr: 'reader warning' })
const success = { code: 0, timedOut: false, stderr: 'writer warning' }

async function convert(blocks) {
  const writes = []
  const result = await writeWordDocument(marker, '3.15', {
    read: async () => readResult(blocks),
    write: async json => {
      writes.push(json && JSON.parse(json).blocks)
      return success
    }
  })
  assert.equal(writes.length, 1)
  return { result, output: writes[0] }
}

// All spans use the original grid. No covered content or formatting may
// disappear, even when merging every column or a previously empty cell.
const combined = serializeTableMetaComment({ merges: [side, rect, { r: 0, c: 1, rs: 1, cs: 2 }] })
const { output, result } = await convert([raw(combined), table(), table()])
const [, , columns, header, bodies] = output[1].c
const [first, second, third] = bodies[0][3]
assert.equal(result.tableMergeFallback, false)
assert.equal(result.stderr, 'reader warning\nwriter warning')
assert.equal(columns.length, 3)
assert.deepEqual(header[1][0][1][1], [attrs, align, 1, 2, [paragraph('样品'), paragraph('备注')]])
assert.deepEqual(first[1], [
  [attrs, align, 2, 2, [paragraph('001'), bold, paragraph('002'), paragraph('')]],
  [attrs, align, 2, 1, [paragraph('甲|乙'), paragraph('B')]]
])
assert.deepEqual(second[1], [])
assert.deepEqual(third, row('003', 'A & B', 'C'))
assert.deepEqual(output[2], table())
assert.equal(buildPandocArgs({ outputPath: 'result.docx', fromJson: true })[0], '--from=json')

const [titles, ...data] = columnRows.map(values => row(...values))
const allMerged = { t: 'Table', c: [
  attrs, [null, []], columnRows[0].map(() => [align, { t: 'ColWidthDefault' }]),
  [attrs, [titles]], [[attrs, 0, [], data]], [attrs, []]
] }
const columnsResult = await convert([raw(columnMarker), allMerged])
assert.equal(columnsResult.result.tableMergeFallback, false)
checkMergedColumns(columnsResult.output[1].c)

// Reject complete invalid sets and keep valid neighbouring tables independent.
const invalid = [
  [rect, { ...side, c: 1 }], [side, { ...rect, c: 2 }], [side, { ...rect, r: 0 }],
  [rect, rect], [side, { ...rect, rs: 0 }], [{ ...rect, c: 1.5 }], [{ ...rect, c: -1 }],
  [{ ...rect, rs: Number.MAX_SAFE_INTEGER }], [side, null], [side, { ...rect, c: '0' }]
]
for (const merges of invalid) {
  const bad = raw('<!-- quillmd-table: ' + JSON.stringify({ merges }) + ' -->')
  const mixed = await convert([bad, table(), raw(marker), table()])
  assert.equal(mixed.result.tableMergeFallback, true)
  assert.deepEqual(mixed.output[1], table())
  assert.equal(mixed.output[3].c[4][0][3][0][1][0][2], 2)
}
for (const incompatible of [
  { t: 'Table', c: [[], [], []] },
  { t: 'Para', c: [{ t: 'Str', c: 'unrelated' }] },
  { t: 'Table', c: table().c.with(4, [[attrs, 0, [], [row('short')]]]) }
]) {
  const skipped = await convert([raw(marker), incompatible, table()])
  assert.equal(skipped.result.tableMergeFallback, true)
  assert.equal(skipped.output, null)
}
const code = { t: 'CodeBlock', c: [attrs, marker] }
assert.equal((await convert([code, table()])).result.tableMergeFallback, false)
const quote = { t: 'BlockQuote', c: [raw(marker), table()] }
assert.equal((await convert([quote])).output[0].c[1].c[4][0][3][0][1][0][3], 2)

for (const [text, version, fallback] of [
  ['no tables', '3.15', false], [serializeTableMetaComment({ striped: true }), '3.15', false],
  [marker, '2.13', true], [marker, 'unrecognised', true], [marker + 'x'.repeat(8 * 1024 * 1024), '3.15', true]
]) {
  let reads = 0
  const outcome = await writeWordDocument(text, version, {
    read: () => { reads++ },
    write: json => {
      assert.equal(json, null)
      return success
    }
  })
  assert.equal(reads, 0)
  assert.equal(outcome.tableMergeFallback, fallback)
}
for (const read of [
  () => { throw new Error('reader not supported') },
  () => ({ timedOut: true }),
  () => ({ code: 1 }),
  () => ({ code: 0, stdout: '{truncated' }),
  limit => ({ code: 0, stdout: ' '.repeat(limit) })
]) {
  const outcome = await writeWordDocument(marker, '2.14', {
    read,
    write: json => {
      assert.equal(json, null)
      return success
    }
  })
  assert.equal(outcome.tableMergeFallback, true)
}

// A failing JSON writer cannot install its partial file or leave it behind.
const folder = await mkdtemp(join(tmpdir(), 'quillmd 合并 表格-'))
try {
  const target = join(folder, '文档.docx')
  for (const state of ['retry', 'error', 'timeout']) {
    await writeFile(target, 'original')
    const paths = []
    const outcome = await writeWordDocument(marker, '2.14.2', {
      read: () => readResult([raw(marker), table()]),
      write: json => writePandocOutput(target, async temp => {
        paths.push(temp)
        await writeFile(temp, json ? 'partial' : 'ordinary grid')
        return { code: json || state === 'error' ? 1 : 0, timedOut: state === 'timeout' }
      })
    })
    assert.equal(new Set(paths).size, state === 'timeout' ? 1 : 2)
    assert.equal(await readFile(target, 'utf8'), state === 'retry' ? 'ordinary grid' : 'original')
    assert.equal(outcome.tableMergeFallback, state !== 'timeout')
    assert.deepEqual(await readdir(folder), ['文档.docx'])
  }
} finally {
  await rm(folder, { recursive: true, force: true })
}
console.log('PASS DOCX table merges, cell content, invalid grids, reader limits and staged fallback')
