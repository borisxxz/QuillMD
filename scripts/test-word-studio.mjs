import assert from 'node:assert/strict'
import { THEMES, LEGACY_THEME_MAP, resolveThemeId, themeById } from '../src/renderer/src/themes.js'
import {
  computeResizedImageBox,
  isManagedImageHtml,
  isPlainDefaultImageLayout,
  parseImageHtml,
  serializeImageHtml
} from '../src/shared/image-layout.js'
import {
  expandTableMerge,
  findMergeAt,
  parseTableMetaComment,
  remapTableMetaOnColDelete,
  remapTableMetaOnColInsert,
  remapTableMetaOnRowDelete,
  remapTableMetaOnRowInsert,
  serializeTableMetaComment,
  splitTableMerge
} from '../src/renderer/src/lib/table-layout.js'
import {
  PAGE_BREAK_HTML,
  TOC_COMMENT_HTML,
  blockStyleToInlineCss,
  isPageBreakHtml,
  isTocComment,
  isTocParagraphText,
  parseBlockStyleComment,
  serializeBlockStyleComment
} from '../src/renderer/src/lib/block-layout.js'
import {
  isUnderlineOpenTag,
  mergeSpanStyle,
  parseSpanOpenStyle
} from '../src/renderer/src/lib/inline-style.js'
import {
  nextFootnoteLabel,
  parseFootnotes,
  removeFootnote,
  renumberFootnotes,
  upsertFootnoteDefinition
} from '../src/renderer/src/lib/footnotes.js'

// 1. Themes: 8 distinct themes (4 light + 4 dark) & legacy Morandi migration
assert.equal(THEMES.length, 8)
assert.equal(THEMES.filter((t) => !t.dark).length, 4)
assert.equal(THEMES.filter((t) => t.dark).length, 4)
assert.equal(new Set(THEMES.map((t) => t.id)).size, 8)
assert.equal(new Set(THEMES.map((t) => t.swatch)).size, 8)
for (const th of THEMES) {
  assert.equal(Array.isArray(th.preview) && th.preview.length === 3, true, `preview triad for ${th.id}`)
}
for (const [oldId, newId] of Object.entries(LEGACY_THEME_MAP)) {
  assert.equal(resolveThemeId(oldId), newId)
  assert.equal(themeById(oldId).id, newId)
}
assert.equal(resolveThemeId('nonexistent', 'dark'), 'dark')

// 2. Image layout: parse / serialize / aspect ratio / wrap / caption / reset
const imgHtml = serializeImageHtml({
  src: 'assets/demo.png',
  alt: 'diagram',
  width: '480px',
  aspectLocked: true,
  align: 'center',
  radius: 12,
  border: true,
  shadow: true
})
assert.equal(isManagedImageHtml(imgHtml), true)
assert.equal(imgHtml.includes('\n'), false, 'must stay single-line HTML block for CommonMark round-trip')
const parsedImg = parseImageHtml(imgHtml)
assert.equal(parsedImg.src, 'assets/demo.png')
assert.equal(parsedImg.alt, 'diagram')
assert.equal(parsedImg.width, '480px')
assert.equal(parsedImg.height, '')
assert.equal(parsedImg.aspectLocked, true)
assert.equal(parsedImg.align, 'center')
assert.equal(parsedImg.radius, 12)
assert.equal(parsedImg.border, true)
assert.equal(parsedImg.shadow, true)

// Unlocked aspect ratio + caption (<figure>) + float wrap
const freeHtml = serializeImageHtml({
  src: 'photo.jpg',
  alt: 'p',
  caption: 'Figure 1',
  width: '320px',
  height: '180px',
  aspectLocked: false,
  align: 'float-right'
})
assert.equal(isManagedImageHtml(freeHtml), true)
const parsedFree = parseImageHtml(freeHtml)
assert.equal(parsedFree.width, '320px')
assert.equal(parsedFree.height, '180px')
assert.equal(parsedFree.aspectLocked, false)
assert.equal(parsedFree.align, 'float-right')
assert.equal(parsedFree.caption, 'Figure 1')
assert.equal(parseImageHtml('<img src="javascript:alert(1)" />'), null, 'rejects javascript: src')
assert.equal(isPlainDefaultImageLayout({ src: 'a.png', align: 'left', width: '', height: '', radius: 0, border: false, shadow: false }), true)
assert.equal(isPlainDefaultImageLayout({ src: 'a.png', align: 'center' }), false)
assert.equal(isPlainDefaultImageLayout({ src: 'a.png', caption: '独立题注' }), false)

const lockedBox = computeResizedImageBox({ handle: 'se', startWidth: 400, startHeight: 200, dx: 100, dy: -50, aspectLocked: true, naturalRatio: 2 })
assert.deepEqual(lockedBox, { width: 500, height: 250 })
const unlockedBox = computeResizedImageBox({ handle: 's', startWidth: 400, startHeight: 200, dx: 0, dy: 80, aspectLocked: false })
assert.deepEqual(unlockedBox, { width: 400, height: 280 })

// 3. Table layout comment protocol & row/col index remapping
const tMeta = {
  cols: [140, 220, 160],
  rows: [44, 36, 52],
  width: '100%',
  cells: { '1,1': { bg: '#fef3c7' }, '2,0': { bg: 'expression(evil)' } },
  merges: [{ r: 1, c: 0, rs: 1, cs: 2 }],
  striped: true,
  borders: 'three-line'
}
const tComment = serializeTableMetaComment(tMeta)
assert.ok(tComment.startsWith('<!-- quillmd-table: '))
assert.equal(tComment.includes('\n'), false)
const tParsed = parseTableMetaComment(tComment)
assert.deepEqual(tParsed.cols, [140, 220, 160])
assert.deepEqual(tParsed.rows, [44, 36, 52])
assert.deepEqual(tParsed.cells, { '1,1': { bg: '#fef3c7' } }, 'filters unsafe CSS values')
assert.deepEqual(tParsed.merges, [{ r: 1, c: 0, rs: 1, cs: 2 }])
assert.equal(tParsed.striped, true)
assert.equal(tParsed.borders, 'three-line')
assert.equal(parseTableMetaComment(serializeTableMetaComment({ borders: 'invalid', striped: false })), null)
assert.equal(serializeTableMetaComment({}), null)

const afterRowIns = remapTableMetaOnRowInsert(tParsed, 1)
assert.deepEqual(afterRowIns.rows, [44, null, 36, 52])
assert.deepEqual(afterRowIns.cells, { '2,1': { bg: '#fef3c7' } })
assert.deepEqual(afterRowIns.merges, [{ r: 2, c: 0, rs: 1, cs: 2 }])

const afterRowDel = remapTableMetaOnRowDelete(afterRowIns, 1)
assert.deepEqual(afterRowDel.rows, [44, 36, 52])
assert.deepEqual(afterRowDel.cells, { '1,1': { bg: '#fef3c7' } })

const afterColIns = remapTableMetaOnColInsert(tParsed, 1)
assert.deepEqual(afterColIns.cols, [140, null, 220, 160])
assert.deepEqual(afterColIns.merges, [{ r: 1, c: 0, rs: 1, cs: 3 }])

const afterColDel = remapTableMetaOnColDelete(tParsed, 1)
assert.deepEqual(afterColDel.cols, [140, 160])
assert.equal(afterColDel.merges, undefined, '1x1 merge pruned on column deletion')

const noHeaderDown = expandTableMerge(null, { r: 0, c: 0, direction: 'down', rowCount: 3, colCount: 3 })
assert.equal(noHeaderDown, null, 'prevents merging header row into body row')
const mergedRight = expandTableMerge(null, { r: 1, c: 0, direction: 'right', rowCount: 3, colCount: 3 })
assert.deepEqual(findMergeAt(mergedRight.merges, 1, 1), { r: 1, c: 0, rs: 1, cs: 2 })
assert.equal(splitTableMerge(mergedRight, 1, 1), null)

// Merging one row or column must not dissolve an adjacent range that extends beyond it.
const vertical = { r: 1, c: 1, rs: 2, cs: 1 }
const horizontal = { r: 2, c: 0, rs: 1, cs: 2 }
for (const [neighbour, direction] of [[vertical, 'right'], [horizontal, 'down']]) {
  const before = { merges: [neighbour], cells: { '2,1': { bg: '#fef3c7' } } }
  const result = expandTableMerge(before, { r: 1, c: 0, direction, rowCount: 3, colCount: 3 })
  assert.deepEqual(parseTableMetaComment(serializeTableMetaComment(result)), before)
}
const adjacent = { merges: [{ ...vertical, c: 0 }, vertical] }
const combined = expandTableMerge(adjacent, { r: 1, c: 0, direction: 'right', rowCount: 3, colCount: 3 })
assert.deepEqual(combined.merges, [{ r: 1, c: 0, rs: 2, cs: 2 }])

// Starting inside a merged range expands from its outer edge. A third
// unrelated range must survive both the expansion and the layout round trip.
const lowerPair = { ...horizontal, r: 3 }
const stacked = { merges: [{ ...horizontal, r: 1 }, horizontal, lowerPair] }
const joinedDown = expandTableMerge(stacked, { r: 1, c: 1, direction: 'down', rowCount: 4, colCount: 3 })
assert.deepEqual(findMergeAt(joinedDown.merges, 2, 1), { r: 1, c: 0, rs: 2, cs: 2 })
assert.deepEqual(parseTableMetaComment(serializeTableMetaComment(splitTableMerge(joinedDown, 1, 1))), {
  merges: [lowerPair]
})

// A fully contained neighbour followed by a partial one must reject the
// whole operation. Do not remove the first neighbour before noticing the clash.
const blocked = {
  merges: [{ ...horizontal, r: 1, cs: 3 }, horizontal, { ...vertical, r: 2, c: 2 }],
  cells: { '2,0': { bg: '#feeaca' } }
}
const savedLayout = serializeTableMetaComment(blocked)
const unchanged = expandTableMerge(blocked, { r: 1, c: 1, direction: 'down', rowCount: 4, colCount: 3 })
assert.equal(serializeTableMetaComment(unchanged), savedLayout)
assert.equal(serializeTableMetaComment(blocked), savedLayout, 'caller metadata remains untouched')

// 4. Block layout, page break, TOC
const bsComment = serializeBlockStyleComment({ align: 'center', indent: 2, lineHeight: 2, spaceBefore: 18, spaceAfter: 12 })
assert.deepEqual(parseBlockStyleComment(bsComment), { align: 'center', indent: 2, lineHeight: 2, spaceBefore: 18, spaceAfter: 12 })
assert.equal(
  blockStyleToInlineCss({ align: 'justify', indent: 2, lineHeight: 1.75, spaceBefore: 12, spaceAfter: 24 }),
  'text-align:justify;text-indent:2em;line-height:1.75;margin-top:12px;margin-bottom:24px'
)
assert.equal(serializeBlockStyleComment({ align: 'left', indent: 0, spaceBefore: 0, spaceAfter: 0 }), null)
assert.equal(isPageBreakHtml(PAGE_BREAK_HTML), true)
assert.equal(isTocComment(TOC_COMMENT_HTML), true)
assert.equal(isTocParagraphText('[TOC]'), true)
assert.equal(isTocParagraphText('hello [TOC]'), false)

// 5. Inline style merging (no nested spans) & underline
const uOnly = mergeSpanStyle('', { 'text-decoration': 'underline' })
assert.deepEqual(uOnly, { tag: 'u', open: '<u>', close: '</u>' })
assert.equal(isUnderlineOpenTag(uOnly.open), true)

const colored = mergeSpanStyle('<span style="font-size: 18px">', { color: '#dc2626' })
assert.equal(colored.tag, 'span')
assert.deepEqual(parseSpanOpenStyle(colored.open), { 'font-size': '18px', color: '#dc2626' })
const cleared = mergeSpanStyle(colored.open, { color: null, 'font-size': null })
assert.equal(cleared, null)
const badSize = mergeSpanStyle('', { 'font-size': '999px' })
assert.equal(badSize, null)

// 6. Footnotes parsing, upsert, delete, and collision-free renumbering
const doc = [
  'First[^b] and second[^a].',
  '',
  '```md',
  'Ignore code[^99]',
  '```',
  '',
  '[^a]: Alpha note',
  '[^b]: Beta note',
  '    continued line'
].join('\n')
const fns = parseFootnotes(doc)
assert.equal(fns.length, 2)
assert.equal(fns[0].label, 'b')
assert.equal(fns[0].content, 'Beta note\ncontinued line')
assert.equal(fns[1].label, 'a')
assert.equal(nextFootnoteLabel(doc), '1')

const updated = upsertFootnoteDefinition(doc, 'a', 'Updated alpha')
assert.ok(updated.includes('[^a]: Updated alpha'))
const added = upsertFootnoteDefinition(doc, '1', 'New note')
assert.ok(added.includes('[^1]: New note'))
const renum = renumberFootnotes('X[^2] Y[^1]\n\n[^1]: One\n[^2]: Two\n')
assert.ok(renum.includes('X[^1] Y[^2]'))
assert.ok(renum.includes('[^1]: Two'))
assert.ok(renum.includes('[^2]: One'))
const removed = removeFootnote(doc, 'b')
assert.equal(removed.includes('[^b]'), false)
assert.ok(removed.includes('[^a]'))
assert.ok(removed.includes('Ignore code[^99]'), 'code fence preserved')

console.log('PASS word-studio: 8 themes + legacy migration, image layout/resize, table comment metadata/merges, block styles/TOC/page-break, inline span styles, and footnotes')
