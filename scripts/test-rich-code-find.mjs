// Run with node scripts/test-rich-code-find.mjs. The DOM double contains only
// visible text. All offsets, edits, selection mapping and history are real PM.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Schema } from '@milkdown/prose/model'
import { EditorState, TextSelection } from '@milkdown/prose/state'
import { history, undo, redo } from '@milkdown/prose/history'
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import { MAX_FIND_MATCHES } from '../src/renderer/src/find.js'
import { useFindReplace } from '../src/renderer/src/hooks/useFindReplace.js'
import { remarkNormalizeCodeLineEndings } from '../src/renderer/src/lib/remark-code-line-endings.js'
import { markdownOffsetToPmPos, pmPosToMarkdownOffset } from '../src/renderer/src/components/editor-source-map.js'
import {
  createCodeBlockTransactionSourceSyncOwner,
  createSourceSyncSnapshot,
  createSourceSyncTransactionJournal
} from '../src/renderer/src/lib/source-sync/index.js'
import {
  captureRichSelection,
  documentScopeUsable,
  findRichRanges,
  mapRichSelection,
  richMatchStart,
  richReplaceTransaction,
  richResultsLive
} from '../src/renderer/src/lib/rich-code-find.js'

const schema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: { group: 'block', content: 'text*' },
    code_block: { group: 'block', content: 'text*', code: true, marks: '' },
    text: { group: 'inline' }
  },
  marks: { strong: {} }
})
const code = (s) => schema.node('code_block', null, schema.text(s))
const p = (...parts) => schema.node('paragraph', null, parts.map((s) => typeof s === 'string' ? schema.text(s) : s))

globalThis.document = {
  createRange() {
    return {
      setStart(node, pos) { this.startContainer = node; this.startOffset = pos },
      setEnd(node, pos) { this.endContainer = node; this.endOffset = pos },
      comparePoint(node, offset) {
        const at = node.at + offset
        if (at < this.startContainer.at + this.startOffset) return -1
        return at > this.endContainer.at + this.endOffset ? 1 : 0
      },
      intersectsNode(block) { return this.comparePoint(block, 0) === 0 },
      get commonAncestorContainer() { return this.startContainer.parentElement },
      get collapsed() { return this.startContainer === this.endContainer && this.startOffset === this.endOffset }
    }
  }
}

function fixture(...nodes) {
  const doc = schema.node('doc', null, nodes)
  const blocks = new Map()
  const dom = { nodeType: 1, contains: (node) => [...blocks.values()].includes(node) }
  const append = (parent, node) => {
    if (parent.lastChild) parent.lastChild.nextSibling = node
    else parent.firstChild = node
    parent.lastChild = node
    node.parentElement = parent
  }
  doc.forEach((node, pos) => {
    const block = { nodeType: 1, tagName: 'P', at: pos }
    blocks.set(pos, block)
    append(dom, block)
    if (node.type.spec.code) {
      append(block, { nodeType: 3, nodeValue: 'Language picker' })
      append(block, { nodeType: 3, nodeValue: node.textContent.split('\n').slice(0, 46).join('\n') })
    } else {
      node.forEach((leaf, offset) => append(block, { nodeType: 3, nodeValue: leaf.text, at: pos + 1 + offset }))
    }
  })
  const view = {
    dom,
    state: EditorState.create({ doc, plugins: [history()] }),
    nodeDOM: (pos) => blocks.get(pos),
    domAtPos(pos) {
      for (const block of blocks.values()) {
        const node = block.firstChild
        if (node.at <= pos && pos <= node.at + node.nodeValue.length) return { node, offset: pos - node.at }
      }
      throw new Error('No visible prose at ' + pos)
    },
    posAtDOM: (node, offset) => node.at + offset
  }
  const dispatch = (tr) => { view.state = view.state.apply(tr) }
  const find = (query, opts, scope) => {
    const snapshot = { root: dom, doc: view.state.doc }
    const hits = findRichRanges(dom, view, query, opts, scope)
    const replace = (replacement, index = null) =>
      richReplaceTransaction(view, snapshot, hits.ranges, hits.matchTexts, index, replacement, query, opts)
    return { ...hits, snapshot, replace }
  }
  return { view, doc, dispatch, find }
}

const long = Array.from({ length: 400 }, (_, i) => i === 269 ? 'PythonicFindProbe' : 'line ' + (i + 1)).join('\n')

test('line 270 is searchable offscreen and replacing it has a single undo/redo', () => {
  const { find, view, doc, dispatch } = fixture(code(long))
  const word = 'PythonicFindProbe'
  assert.ok(!view.dom.firstChild.lastChild.nodeValue.includes(word))
  const hit = find(word)
  assert.deepEqual(hit.matchTexts, [word])
  const { start, end, from, to } = hit.ranges[0]
  assert.equal(start, long.indexOf(word))
  assert.equal(end, start + word.length)
  assert.equal(from, start + 1)
  assert.equal(to, end + 1)
  dispatch(hit.replace('replaced', 0))
  assert.equal(view.state.doc.textContent, long.replace(word, 'replaced'))
  assert.ok(undo(view.state, dispatch))
  assert.ok(view.state.doc.eq(doc))
  assert.ok(redo(view.state, dispatch))
  assert.equal(view.state.doc.textContent, long.replace(word, 'replaced'))
})

test('prose and multiple code blocks stay in order, without editor controls or duplicated viewport hits', () => {
  const { find, view, doc, dispatch } = fixture(p('a-1'), code('foo-12'), p('bar-123'), code('alpha-2048'))
  const hits = find('([a-z]+)-(\\d+)', { regex: true })
  assert.deepEqual(hits.matchTexts, ['a-1', 'foo-12', 'bar-123', 'alpha-2048'])
  assert.deepEqual(hits.ranges.map((r) => richMatchStart(view, r)), [1, 6, 14, 23])
  assert.deepEqual(find('Language picker').matchTexts, [])
  assert.deepEqual(find('a-1\nfoo-12').matchTexts, [])
  assert.deepEqual(find('a-1\nbar-123').matchTexts, [])
  const tr = hits.replace('$2/$1')
  assert.equal(tr.steps.length, 4)
  dispatch(tr)
  assert.equal(view.state.doc.textBetween(0, view.state.doc.content.size, '|'), '1/a|12/foo|123/bar|2048/alpha')
  assert.ok(undo(view.state, dispatch))
  assert.ok(view.state.doc.eq(doc))
  assert.equal(undo(view.state, dispatch), false)
})

test('styled prose, paragraphs and multiline code use the same matcher and raw match text', () => {
  const { find } = fixture(p('Al', schema.text('ph', [schema.mark('strong')]), 'a'), p('Beta'), code('Alpha\nBeta'))
  assert.deepEqual(find('Alpha').matchTexts, ['Alpha', 'Alpha'])
  assert.deepEqual(find('Alpha\nBeta').matchTexts, ['Alpha\nBeta', 'Alpha\nBeta'])
  assert.deepEqual(find('^Beta$', { regex: true }).matchTexts, ['Beta', 'Beta'])
  assert.deepEqual(find('(', { regex: true }).matchTexts, [])
  assert.deepEqual(find('^', { regex: true }).matchTexts, [])
  const tr = find('(Alpha)\\n(Beta)', { regex: true }).replace('$2-$1')
  assert.equal(tr.doc.textBetween(0, tr.doc.content.size, '|'), 'Beta-Alpha|Beta-Alpha')
})

test('code offsets refer to original UTF-16, including length-changing case folds', () => {
  const { find } = fixture(code('📚İX! 中文 Cat catfish CAT'))
  assert.deepEqual(find('Cat', { wholeWord: true, matchCase: true }).matchTexts, ['Cat'])
  assert.deepEqual(find('cat', { wholeWord: true }).matchTexts, ['Cat', 'CAT'])
  assert.deepEqual(find('中', { wholeWord: true }).matchTexts, [])
  assert.equal(find('x').replace('Y').doc.textContent, '📚İY! 中文 Cat catfish CAT')
  assert.equal(find('中文').replace('$1').doc.textContent, '📚İX! $1 Cat catfish CAT')
})

test('an inner code selection stays narrow after replacement and cannot follow unrelated edits', () => {
  const { view, find, doc, dispatch } = fixture(code('cat cat\ncat cat'))
  dispatch(view.state.tr.setSelection(TextSelection.create(doc, 5, 12)))
  const scope = captureRichSelection(view)
  const hits = find('cat', {}, scope)
  assert.deepEqual(hits.ranges.map((r) => r.from), [5, 9])
  const tr = hits.replace('kitten')
  dispatch(tr)
  assert.equal(view.state.doc.textContent, 'cat kitten\nkitten cat')
  assert.equal(documentScopeUsable(scope, view), false)
  assert.deepEqual(find('cat', {}, scope).matchTexts, [])
  const mapped = mapRichSelection(scope, view, tr)
  assert.deepEqual(find('kitten', {}, mapped).matchTexts, ['kitten', 'kitten'])
  assert.deepEqual(find('cat', {}, mapped).matchTexts, [])
  assert.equal(hits.replace('stale'), null)
})

test('stale document and detached ranges block an entire mixed replacement', () => {
  const { view, find, dispatch } = fixture(p('cat'), code('cat'))
  const hits = find('cat')
  assert.equal(richResultsLive(view, hits.snapshot, hits.ranges), true)
  dispatch(view.state.tr.insertText('new', 6))
  assert.equal(hits.replace('dog'), null)
  const fresh = find('cat')
  assert.equal(fresh.replace('dog', 1).doc.textContent, 'catnewdog')
  view.dom.contains = (node) => node === view.dom.firstChild
  assert.equal(fresh.replace('dog'), null)
})

test('mixed prose/code selection remaps both boundaries after a length change', () => {
  const { view, doc, dispatch, find } = fixture(p('cat cat'), code('cat'), p('cat cat'))
  dispatch(view.state.tr.setSelection(TextSelection.create(doc, 5, 18)))
  const scope = captureRichSelection(view)
  const hits = find('cat', {}, scope)
  assert.deepEqual(hits.ranges.map((r) => richMatchStart(view, r)), [5, 10, 15])
  const fallback = { kind: 'rich', range: scope.range }
  assert.deepEqual(find('cat', {}, fallback).ranges.map((r) => richMatchStart(view, r)), [5, 15])
  const tr = hits.replace('kitten')
  const after = fixture(...tr.doc.content.content)
  after.view.state = view.state.apply(tr)
  const mapped = mapRichSelection(scope, after.view, tr)
  assert.deepEqual([mapped.from, mapped.to], [5, 27])
  assert.deepEqual(after.find('kitten', {}, mapped).matchTexts, ['kitten', 'kitten', 'kitten'])
  assert.deepEqual(after.find('cat', {}, mapped).matchTexts, [])
  assert.deepEqual(after.find('cat', {}, scope).matchTexts, [])
})

test('the original match cap applies once to the combined result', () => {
  const { find } = fixture(p('x'), code('x'.repeat(MAX_FIND_MATCHES)), code('x'))
  assert.equal(find('x').ranges.length, MAX_FIND_MATCHES)
})

test('a line 270 edit passes the source transaction owner while preserving BOM, CRLF and tilde fences', () => {
  const { view, doc, find } = fixture(p('before'), code(long), p('tail'))
  const remark = unified().use(remarkParse).use(remarkNormalizeCodeLineEndings)
  const fence = String.fromCharCode(96).repeat(3)
  const canonical = ['before', '', fence, long, fence, '', 'tail', ''].join('\n')
  const source = '\uFEFF' + canonical.replaceAll(fence, '~~~').replaceAll('\n', '\r\n')
  const word = 'PythonicFindProbe'
  const hits = find('(Pythonic)(FindProbe)', { regex: true })
  const pos = markdownOffsetToPmPos(source, source.indexOf(word), doc, remark)
  assert.equal(typeof pos === 'number' ? pos : pos.pos, richMatchStart(view, hits.ranges[0]))
  const tr = hits.replace('$2-$1', 0)
  const expectedDoc = view.state.apply(tr).doc
  const snapshot = createSourceSyncSnapshot({ revision: 1, source, canonical, doc })
  const { checkpoint } = createSourceSyncTransactionJournal().captureOrAdvance({
    snapshot, transactions: [tr], oldDoc: doc, newDoc: expectedDoc
  })
  const owner = createCodeBlockTransactionSourceSyncOwner({
    resolveMarkdownOffset: ({ markdown, pmPos, doc }) => pmPosToMarkdownOffset(markdown, pmPos, doc, remark)
  })
  const plan = owner.plan({
    journal: checkpoint, activeJournal: checkpoint, snapshot, currentSource: source, currentCanonical: canonical,
    canonical: canonical.replace(word, 'FindProbe-Pythonic'), expectedDoc, callbackDocumentEquivalent: true
  })
  assert.equal(plan.ok, true, plan.reason)
  assert.equal(plan.result.markdown, source.replace(word, 'FindProbe-Pythonic'))
})

test('global offsets and source/rich toggles round-trip repeated Unicode code hits', () => {
  const word = '🎯线索'
  const body = Array.from({ length: 400 }, (_, i) => [0, 269, 270, 399].includes(i) ? word : 'chapter ' + i).join('\n')
  const remark = unified().use(remarkParse).use(remarkNormalizeCodeLineEndings)
  for (const eol of ['\n', '\r\n', '\r']) {
    const source = '\uFEFF' + ['before', '', '~~~js', body, '~~~', '', 'tail'].join('\n').replaceAll('\n', eol)
    const parsed = remark.runSync(remark.parse(source), source)
    assert.equal(parsed.children[1].value, body)
    const { doc, view, find } = fixture(p('before'), code(body), p('tail'))
    const hits = find(word)
    const locations = [...source.matchAll(new RegExp(word, 'gu'))].map((m) => m.index)
    assert.equal(hits.ranges.length, 4)
    hits.ranges.forEach((range, index) => {
      const expected = richMatchStart(view, range)
      const raw = locations[index]
      assert.deepEqual(markdownOffsetToPmPos(source, raw, doc, remark), { pos: expected, atom: false })
      assert.equal(pmPosToMarkdownOffset(source, expected, doc, remark), raw)
      assert.equal(pmPosToMarkdownOffset(source, range.to, doc, remark), raw + word.length)
    })
  }
})

function sourceProbe(initial, steps) {
  const events = { addEventListener() {}, removeEventListener() {} }
  const source = {
    ...events, selectionStart: 0, selectionEnd: 0, ...initial,
    setSelectionRange(from, to) { this.selectionStart = from; this.selectionEnd = to },
    isConnected: true, getBoundingClientRect: () => ({ width: 80, height: 60 }),
    ownerDocument: { querySelectorAll: () => [], defaultView: { ...events, getComputedStyle: () => ({}) } }
  }
  const frames = []
  const tick = () => frames.splice(0).forEach((fn) => fn())
  const before = globalThis.requestAnimationFrame
  globalThis.requestAnimationFrame = (fn) => frames.push(fn)
  document.querySelectorAll = () => []
  const liveContentRef = { current: new Map() }
  const surface = { sourceRef: { current: source }, activeId: 1 }
  let phase = 0
  function Probe() {
    const hook = useFindReplace({
      ...surface, editorHostRef: { current: null }, editorApis: { current: {} },
      liveContentRef, commitLive: (id) => assert.equal(liveContentRef.current.get(id), source.value)
    })
    steps[phase++](hook, source, tick, surface)
    return null
  }
  try {
    renderToStaticMarkup(createElement(Probe))
    assert.equal(phase, steps.length)
  } finally {
    delete document.querySelectorAll
    if (before === undefined) delete globalThis.requestAnimationFrame
    else globalThis.requestAnimationFrame = before
  }
}

test('closing and reopening keeps toggles and matcher in sync but releases the old scope', () => {
  sourceProbe({ value: 'first\nsecond', selectionEnd: 9 }, [
    ({ openFind, setFindOption }) => {
      openFind()
      setFindOption('regex')
      setFindOption('matchCase')
    },
    ({ find, closeFind }, source) => {
      assert.equal(find.inSelection, true)
      closeFind()
      source.selectionEnd = 0
    },
    ({ openFind }) => openFind(),
    ({ find, runFind }) => {
      assert.equal(find.open, true)
      assert.equal(find.inSelection, false)
      assert.equal(find.matchCase, true)
      assert.equal(find.regex, true)
      runFind('(')
    },
    ({ find, setFindOption, closeFind, openFind }) => {
      assert.equal(find.regexError, true)
      setFindOption('regex')
      setFindOption('wholeWord')
      closeFind()
      openFind()
    },
    ({ find, runFind }) => {
      assert.equal(find.regex, false)
      assert.equal(find.wholeWord, true)
      assert.equal(find.matchCase, true)
      runFind('sec')
    },
    ({ find }) => assert.equal(find.matches, 0)
  ])
})

test('a delayed source frame cannot rewind navigation or the next hit after a replace', () => {
  sourceProbe({ value: 'x x x x' }, [
    ({ runFind }) => runFind('x'),
    ({ stepFind }, source, tick) => {
      stepFind()
      assert.equal(source.selectionStart, 2)
      tick()
      assert.equal(source.selectionStart, 2)
    },
    ({ find, stepFind, replaceRef, applyReplace }, source, tick) => {
      assert.equal(find.active, 2)
      stepFind()
      replaceRef.current = 'longer'
      applyReplace()
      assert.equal(source.value, 'x x longer x')
      assert.equal(source.selectionStart, 11)
      stepFind(true)
      tick()
      assert.equal(source.selectionStart, 2)
    },
    ({ find, runFind, stepFind }, source, tick) => {
      assert.deepEqual([find.active, find.matches], [2, 3])
      runFind('longer')
      runFind('x')
      stepFind(true)
      tick()
      assert.equal(source.selectionStart, 11)
    },
    ({ find }) => assert.deepEqual([find.active, find.matches], [3, 3])
  ])
})

test('typing before the deferred frame still requires a fresh replace-all click', () => {
  sourceProbe({ value: 'cat catfish catalog CAT' }, [
    ({ runFind }) => runFind('cat'),
    ({ replaceRef, applyReplace }, source, tick) => {
      replaceRef.current = 'dog'
      source.value = 'X' + source.value
      tick()
      applyReplace(true)
      assert.equal(source.value, 'Xcat catfish catalog CAT')
    },
    ({ applyReplace }, source) => {
      applyReplace(true)
      assert.equal(source.value, 'Xdog dogfish dogalog dog')
    },
    ({ find }) => assert.equal(find.matches, 0)
  ])
})

test('a deferred frame must not silently move a selection to identical neighbouring text', () => {
  sourceProbe({ value: 'cat cat cat' }, [
    ({ runFind }) => runFind('cat'),
    ({ setFindOption }, source) => {
      source.setSelectionRange(4, 7)
      setFindOption('inSelection')
    },
    ({ find, replaceRef, applyReplace }, source, tick) => {
      assert.equal(find.matches, 1)
      replaceRef.current = 'dog'
      source.value = 'cat ' + source.value
      tick()
      applyReplace(true)
      assert.equal(source.value, 'cat cat cat cat')
    },
    ({ find, applyReplace, runFind }, source) => {
      assert.equal(find.inSelection, false)
      assert.equal(find.matches, 0)
      applyReplace(true)
      assert.equal(source.value, 'cat cat cat cat')
      runFind('cat')
    },
    ({ find }) => assert.equal(find.matches, 4)
  ])
})

test('a deferred search cannot adopt a different source element with the same bytes', () => {
  sourceProbe({ value: 'cat' }, [
    ({ runFind }) => runFind('cat'),
    ({ applyReplace, replaceRef }, source, tick, surface) => {
      replaceRef.current = 'dog'
      surface.sourceRef.current = { ...source }
      tick()
      applyReplace(true)
      assert.equal(surface.sourceRef.current.value, 'cat')
      assert.equal(source.value, 'cat')
    },
    ({ find }) => assert.equal(find.matches, 1)
  ])
})

test('switching tabs invalidates a deferred search even if the textarea and bytes are reused', () => {
  sourceProbe({ value: 'cat' }, [
    ({ runFind }, source, tick, surface) => {
      runFind('cat')
      surface.activeId = 2
    },
    ({ replaceRef, applyReplace }, source, tick) => {
      replaceRef.current = 'dog'
      tick()
      applyReplace(true)
      assert.equal(source.value, 'cat')
    },
    ({ find }) => assert.equal(find.matches, 1)
  ])
})

test('a new explicit query immediately supersedes the stale snapshot', () => {
  sourceProbe({ value: 'cat' }, [
    ({ runFind }) => runFind('cat'),
    ({ runFind, replaceRef, applyReplace }, source, tick) => {
      source.value = 'new cat'
      runFind('new')
      tick()
      replaceRef.current = 'fresh'
      applyReplace(true)
      assert.equal(source.value, 'fresh cat')
    },
    ({ find }) => assert.equal(find.matches, 0)
  ])
})

test('scoped source edits advance their own snapshot and release an exhausted selection', () => {
  sourceProbe({ value: 'cat cat cat' }, [
    ({ runFind }) => runFind('cat'),
    ({ setFindOption }, source) => {
      source.setSelectionRange(4, 7)
      setFindOption('inSelection')
    },
    ({ replaceRef, applyReplace, runFind }, source) => {
      replaceRef.current = 'cat cat'
      applyReplace(true)
      assert.equal(source.value, 'cat cat cat cat')
      runFind('cat')
    },
    ({ find, replaceRef, applyReplace }, source, tick) => {
      assert.equal(find.inSelection, true)
      assert.equal(find.matches, 2)
      replaceRef.current = ''
      applyReplace(true)
      tick()
      assert.equal(source.value, 'cat   cat')
    },
    ({ find, runFind }) => {
      assert.equal(find.inSelection, true)
      runFind(' ')
    },
    ({ find, applyReplace }, source) => {
      assert.equal(find.matches, 1)
      applyReplace()
      assert.equal(source.value, 'cat  cat')
    },
    ({ find, applyReplace }, source) => {
      assert.equal(find.inSelection, false)
      assert.equal(find.matches, 0)
      applyReplace(true)
      assert.equal(source.value, 'cat  cat')
    }
  ])
})
