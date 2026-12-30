import assert from 'node:assert/strict'
import { serializeTableMetaComment } from '../../src/renderer/src/lib/table-layout.js'

// Both neighbours stay separate. No row exposes the boundary between columns 2 and 3.
export const columnRows = [
  ['ZA0', 'ZB0', 'ZC0', 'ZD0'],
  ['ZA1', 'ZB1', 'ZC1', 'ZD1'],
  ['ZA2', 'ZB2', 'ZC2', 'ZD2']
]
export const columnMarker = serializeTableMetaComment({
  merges: columnRows.map((_, r) => ({ r, c: 1, rs: 1, cs: 2 }))
})

export function checkMergedColumns(table, edited = false) {
  const [, , cols, head, bodies] = table
  // Word can coalesce the two grid columns on save. QuillMD must export both.
  assert.ok(cols.length === 4 || (edited && cols.length === 3))
  assert.equal(head[1].length, 1)
  assert.equal(bodies.length, 1)
  const rows = [...head[1], ...bodies[0][3]].map(row => row[1])
  assert.deepEqual(rows.map(cells => cells.map(cell => cell.slice(2, 4))),
    columnRows.map(() => [[1, 1], [1, cols.length - 2], [1, 1]]))
  const text = block => {
    assert.ok(block.t === 'Plain' || block.t === 'Para')
    assert.ok(block.c.every(inline => inline.t === 'Str'))
    return block.c.map(inline => inline.c).join('')
  }
  const paragraphs = rows.map(cells => cells.map(cell => cell[4].map(text)))
  assert.deepEqual(paragraphs, columnRows.map(([left, a, b, right], i) =>
    [[left], [edited && i === 1 ? 'EDIT-' + a : a, b], [right]]))
}
