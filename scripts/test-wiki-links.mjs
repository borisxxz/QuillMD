// `[[笔记]]` (Obsidian): finding the links in a text, and the file one means.
import assert from 'node:assert/strict'
import { isOtherFile, workspaceWikiPath, resolveWikiPath, scanWikiLinks, splitWikiTarget, withoutWikiLinks } from '../src/renderer/src/lib/wiki-links.js'

// What is a link, and what of it is shown.
const read = (text) => scanWikiLinks(text).map((link) => {
  assert.equal(text.slice(link.from, link.from + 2), '[[')
  assert.equal(text.slice(link.to - 2, link.to), ']]')
  return [link.target, text.slice(link.textFrom, link.textTo)]
})
const one = { '笔记': ['笔记', '笔记'], '文件夹/笔记#小标题|别名': ['文件夹/笔记#小标题', '别名'], 'a|b|c': ['a', 'b|c'], 'a|': ['a', 'a'], '#本文标题': ['#本文标题', '#本文标题'], '2026-06-04-专利评审': ['2026-06-04-专利评审', '2026-06-04-专利评审'], 'a_b *c*': ['a_b *c*', 'a_b *c*'] }
for (const [inner, expected] of Object.entries(one)) {
  assert.deepEqual(read(`[[${inner}]]`), [expected])
  assert.deepEqual(read(`前 [[${inner}]] 后[[x]]`), [expected, ['x', 'x']])
}
for (const text of ['[[]]', '[[ -f x ]]', '[[a ]]', '![[图.png]]', '[a]', '[[1,2],[3,4]]', '[[a\nb]]', '[[a\uFFFCb]]', '[[#]]', '[[|x]]', '[[a]', '[a]]']) assert.deepEqual(read(text), [], text)
assert.deepEqual(read('[[[a]]]'), [['a', 'a']])
assert.equal(withoutWikiLinks('和 [[a|甲]] 与 [[b]] 谈'), '和 甲 与 b 谈')

assert.deepEqual(splitWikiTarget('夹/笔记#一#二'), { path: '夹/笔记', anchor: '二' })
assert.deepEqual(splitWikiTarget('笔记#^abc'), { path: '笔记', anchor: '' })
assert.deepEqual(splitWikiTarget('#标题'), { path: '', anchor: '标题' })
assert.deepEqual(['合同.pdf', '图.PNG', 'v1.2', '2026.06.04', '笔记.md', '夹/笔记'].map(isOtherFile), [true, true, false, false, false, false])

// Which file. `/` and `\` alike.
for (const spell of [(p) => p, (p) => `C:${p.replace(/\//g, '\\')}`]) {
  const paths = ['/库/首页.md', '/库/项目/甲/会议.md', '/库/项目/乙/会议.md', '/库/项目/乙/深/会议.md', '/库/v1.2.md', '/库/Read Me.markdown', `/库/${'é'.normalize('NFD')}t.md`, '/别处/会议.md', '/库/乙/会议.md']
  const files = paths.map((path) => ({ path: spell(path) }))
  const find = (target, doc) => resolveWikiPath(target, doc && spell(doc), files)
  const is = (target, doc, path) => assert.equal(find(target, doc), path && spell(path), `${target} from ${doc}`)
  is('首页', '/库/项目/甲/a.md', '/库/首页.md')
  is('首页.md', '/库/项目/甲/a.md', '/库/首页.md')
  is('会议', '/库/项目/甲/a.md', '/库/项目/甲/会议.md')
  is('会议', '/库/项目/乙/深/a.md', '/库/项目/乙/深/会议.md')
  is('会议', '/库/项目/a.md', '/库/项目/乙/会议.md')
  is('乙/会议', '/库/项目/甲/a.md', '/库/项目/乙/会议.md')
  is('乙/会议', '/库/a.md', '/库/乙/会议.md')
  is('库/乙/会议', '/库/项目/甲/a.md', '/库/乙/会议.md')
  is('../乙/会议', '/库/项目/甲/a.md', '/库/项目/乙/会议.md')
  is('../会议', '/库/项目/甲/a.md', null)
  is('./会议', '/库/项目/甲/a.md', '/库/项目/甲/会议.md')
  is('v1.2', '/库/a.md', '/库/v1.2.md')
  is('read me', '/库/a.md', '/库/Read Me.markdown')
  is('ét', '/库/a.md', `/库/${'é'.normalize('NFD')}t.md`)
  is('没有', '/库/a.md', null)
  is('丙/会议', '/库/a.md', null)
  is('首页', null, '/库/首页.md')
  assert.equal(find('会议', '/库/项目/甲/a.md'), resolveWikiPath('会议', spell('/库/项目/甲/a.md'), [...files].reverse()), 'whatever the order of the list')
}
assert.equal(resolveWikiPath('x', '/a.md', []), null)


const allowed = [{ path: '/work/a.md' }, { path: '/work/b.pdf' }]
assert.equal(workspaceWikiPath('a', '/work/b.md', allowed), '/work/a.md')
for (const bad of ['https://example.org/a', 'file:///work/a.md', '/work/a.md', 'C:/work/a', 'b.pdf', 'missing']) {
  assert.equal(workspaceWikiPath(bad, '/work/b.md', allowed), null)
}
console.log('PASS wiki syntax, aliases, same names and limits on file access')

// Incoming links share forward resolution. Only visible text in Markdown counts.
const { findBacklinks } = await import('../src/renderer/src/lib/wiki-backlinks.js')
const contents = {
  '/notes/A.md': '---\nkey: [[B]]\n---\n\nTitle\r\n[[B#Top|Go]] and [[B.md]]\n\n`[[B]]` and ![[B]] and [[[B]]](https://example.org) and $[[B]]$\n\n```md\n[[B]]\n```',
  '/notes/other/A.md': '[[B]] and [[../B]]',
  '/notes/other/B.md': 'No links',
  '/notes/bad.md': null,
  '/notes/skipped.md': 'x'.repeat(524289),
  '/notes/closed.md': '[[B]]',
  '/notes/open.md': '[[B]]',
  '/notes/live.md': '',
  '/notes/中文.mdx': '[[b|别名]]',
  '/notes/plain.txt': '[[B]]',
  '/outside/sensitive.md': '[[B]]'
}
const reads = []
const config = {
  target: '/notes/B.md',
  tabs: [
    { path: '/notes/B.md', content: '[[B]]' },
    { path: '/notes/open.md', content: '' },
    { path: '/notes/live.md', content: '', id: 6 }
  ],
  files: [...Object.keys(contents), '/notes/closed.md'].map((path) => ({ path })),
  roots: ['/notes'], live: new Map([[6, '[[B]]']]), cancelled: () => false,
  read: async (root, path) => { reads.push(path); return contents[path] }
}
assert.deepEqual(await findBacklinks(config), {
  rows: [
    { path: '/notes/live.md', count: 1, line: 1 },
    { path: '/notes/A.md', count: 2, line: 6 },
    { path: '/notes/other/A.md', count: 1, line: 1 },
    { path: '/notes/closed.md', count: 1, line: 1 },
    { path: '/notes/中文.mdx', count: 1, line: 1 }
  ], skipped: 2
})
assert.equal(reads.some((file) => /outside|open|live|plain/.test(file)), false)
assert.equal(reads.filter((file) => file.endsWith('closed.md')).length, 1)
assert.equal(await findBacklinks({ ...config, cancelled: () => true }), null)
const many = Array.from({ length: 504 }, (_, i) => ({ path: `/notes/${i}.md` }))
assert.deepEqual(await findBacklinks({ ...config, tabs: [], files: many, read: async () => '' }), { rows: [], skipped: 4 })
console.log('PASS incoming links, scope, code, front matter, live tabs, duplicates, cancellation and limits')
