import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { performance } from 'node:perf_hooks'
import { Schema } from '@milkdown/prose/model'
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import { createScopedMarkdownOffsetResolver } from '../src/renderer/src/components/editor-source-map-scope.js'
import { pmPosToMarkdownOffset } from '../src/renderer/src/components/editor-source-map.js'

let builds = 0
const scope = createScopedMarkdownOffsetResolver((markdown) => {
  builds++
  return markdown ? (pos) => markdown.length + pos : null
})
const request = { markdown: 'alpha', doc: {}, remark: {}, pmPos: 2 }
scope.run(() => {
  assert.equal(scope.resolve(request), 7)
  assert.equal(scope.resolve({ ...request, pmPos: 3 }), 8)
  assert.equal(builds, 1, 'same source/doc/remark must parse once')
  scope.resolve({ ...request, markdown: 'beta' })
  scope.resolve({ ...request, doc: {} })
  scope.resolve({ ...request, remark: {} })
  assert.equal(builds, 4, 'every identity dimension invalidates')
  scope.run(() => scope.resolve(request))
  assert.equal(builds, 5)
  scope.resolve(request)
  assert.equal(builds, 5, 'nested scope must restore outer map')
})
scope.run(() => scope.resolve(request))
assert.equal(builds, 6, 'next publication must build a fresh map')
assert.throws(() => scope.run(() => { scope.resolve(request); throw new Error('probe') }), /probe/)
scope.run(() => scope.resolve(request))
assert.equal(builds, 8, 'exception must not retain the failed scope')
scope.resolve(request)
scope.resolve(request)
assert.equal(builds, 10, 'unscoped calls must not reuse persistent state')
scope.run(() => {
  for (let index = 0; index < 6; index++) scope.resolve({ ...request, markdown: String(index) })
  scope.resolve({ ...request, markdown: '0' })
})
assert.equal(builds, 17, 'cache must evict entries beyond its four-entry bound')
scope.run(() => {
  assert.equal(scope.resolve({ ...request, markdown: '' }), null)
  assert.equal(scope.resolve({ ...request, markdown: '' }), null)
})
assert.equal(builds, 18, 'unmappable result is scoped too')

const schema = new Schema({ nodes: {
  doc: { content: 'block+' },
  heading: { content: 'text*', group: 'block', attrs: { level: { default: 1 } } },
  paragraph: { content: 'text*', group: 'block' },
  text: {}
} })
const input = process.env.REDIS_INPUT_PATH
const markdown = input ? await readFile(input, 'utf8') : '# Redis 命令参考与功能文档\n\n基于Redis 5.0.X\n\n' + '普通正文。\n\n'.repeat(2000)
const doc = schema.node('doc', null, [
  schema.node('heading', { level: 1 }, schema.text('Redis 命令参考与功能文档')),
  schema.node('paragraph', null, schema.text('基于Redis 5.0.X'))
])
const processor = unified().use(remarkParse).use(remarkGfm).use(remarkMath)
let parses = 0
const makeRemark = () => ({ parse: (text) => { parses++; return processor.parse(text) }, runSync: (...args) => processor.runSync(...args) })
const positions = [1, 2, 3, 4, 5, 6, 7, 8]
// The scalar mapper caches blocks by Markdown and processor identity. Measure
// cold and warm scalar lookups separately, then use a fresh key for the scope.
let start = performance.now()
const original = positions.map((pos) => pmPosToMarkdownOffset(markdown, pos, doc, makeRemark()))
const coldMs = performance.now() - start
const coldParses = parses
assert.equal(coldParses, 8, 'a new processor identity must not reuse another processor’s blocks')
parses = 0
const shared = makeRemark()
start = performance.now()
const warm = positions.map((pos) => pmPosToMarkdownOffset(markdown, pos, doc, shared))
const scalarMs = performance.now() - start
const scalarParses = parses
assert.deepEqual(warm, original, 'scalar block reuse must preserve offsets')
assert.equal(scalarParses, 1, 'one processor must parse the same source once')
if (!input) assert.deepEqual(original, positions.map((pos) => pos + 1), 'heading prefix must be accounted for')
parses = 0
const actualScope = createScopedMarkdownOffsetResolver()
const remark = makeRemark()
start = performance.now()
const cached = actualScope.run(() => positions.map((pmPos) => actualScope.resolve({ markdown, pmPos, doc, remark })))
const scopedMs = performance.now() - start
assert.deepEqual(cached, original, 'prepared maps must preserve every scalar offset')
assert.ok(cached.every(Number.isFinite), 'heading offsets must be proven')
assert.equal(parses, 1, 'eight offset requests must parse full source once')
console.log('PASS source-map scope: identity isolation, nested scope, exception cleanup, bounded cache, null result, exact offsets')
const scopedParses = parses
assert.equal(pmPosToMarkdownOffset(markdown + '\n', positions[0], doc, remark), original[0])
assert.equal(parses, 2, 'changed Markdown must be parsed even with the same processor')
assert.equal(pmPosToMarkdownOffset(markdown, positions[0], doc, remark), original[0])
assert.equal(parses, 2, 'the unchanged original must still hit its cache entry')
console.log(JSON.stringify({ benchmark: 'full-source map construction, two-block target model (not UI latency)', characters: markdown.length, offsetRequests: 8, coldParses, scalarParses, scopedParses, coldMs: Math.round(coldMs), scalarMs: Math.round(scalarMs), scopedMs: Math.round(scopedMs) }))
