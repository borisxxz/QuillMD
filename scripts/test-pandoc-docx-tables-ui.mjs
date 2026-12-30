// Optional integration test with the installed Pandoc. Set QUILLMD_PANDOC
// to an absolute executable path when it isn't on PATH. No Word UI is opened.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { launchBuiltElectron, stopBuiltElectron } from './lib/electron-test-app.mjs'
import { sleep } from './lib/cdp.mjs'
import { pressKey, typeTextLikeUser } from './lib/human-input.mjs'
import { checkMergedColumns, columnMarker, columnRows } from './lib/word-merged-columns.mjs'
import { serializeTableMetaComment } from '../src/renderer/src/lib/table-layout.js'
import { serializeImageHtml } from '../src/shared/image-layout.js'
import { PAGE_BREAK_HTML } from '../src/shared/word-layout.js'

const pandoc = process.env.QUILLMD_PANDOC || 'pandoc'
const invoke = (...args) => execFileSync(pandoc, args, { windowsHide: true, encoding: 'utf8', timeout: 30000 })
const version = invoke('--version').split('\n')[0].trim()
const root = await mkdtemp(join(tmpdir(), 'quillmd 表格 [Word] '))
const port = 16000 + Math.floor(Math.random() * 2000)
const note = join(root, '试验结果.md')
const marker = serializeTableMetaComment({ merges: [{ r: 1, c: 0, rs: 2, cs: 2 }] })
const source = [
  '# 表格导出', '', marker, '', '| 编号 | 样品 | 备注 |', '| --- | --- | --- |',
  '| 001 | **铝合金** | 甲\\|乙 |', '| 002 | 铜片 | 常温 |', '| 003 | 散热器 | 复测 |',
  '', '结尾保留。', ''
].join('\n')
const [columnHead, ...columnBody] = columnRows.map(row => '| ' + row.join(' | ') + ' |')
const mergedColumns = [columnMarker, '', columnHead, '| --- | --- | --- | --- |', ...columnBody]

async function waitFor(check, label) {
  for (let n = 0; n < 180; n++) {
    const value = await check()
    if (value) return value
    await sleep(100)
  }
  throw new Error('Did not observe ' + label)
}

async function mainEval(expression) {
  const [target] = await (await fetch(`http://127.0.0.1:${inspector}/json/list`)).json()
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  try {
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true })
      ws.addEventListener('error', reject, { once: true })
    })
    const reply = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Main inspector timed out')), 10000)
      ws.addEventListener('message', event => {
        const data = JSON.parse(event.data)
        if (data.id === 1) {
          clearTimeout(timer)
          resolve(data)
        }
      })
      ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate',
        params: { expression, includeCommandLineAPI: true, awaitPromise: true, returnByValue: true } }))
    })
    if (reply.result?.exceptionDetails) throw new Error(reply.result.exceptionDetails.exception?.description)
    return reply.result?.result?.value
  } finally {
    ws.close()
  }
}

let app
let inspector
async function open(index) {
  // Each cold start has its own inspector so fetch cannot reuse a socket
  // from the Electron process that just exited.
  inspector = port + 3000 + index
  const profileDir = join(root, 'profile-' + index)
  await mkdir(profileDir)
  await writeFile(join(profileDir, 'offline-mode.json'), JSON.stringify({ offlineMode: true }))
  if (process.env.QUILLMD_PANDOC) {
    await writeFile(join(profileDir, 'document-tools.json'), JSON.stringify({ pandocPath: pandoc }))
  }
  app = await launchBuiltElectron({
    port: port + index, profileDir, cleanProfile: false, appArgs: [note, '--inspect=' + inspector]
  })
  await waitFor(() => app.evaluate(`[...document.querySelectorAll('.ProseMirror')].some(
    el => el.offsetParent && el.querySelector('table') && el.textContent.includes('结尾保留'))`), 'rich table')
}

function textRuns(node) {
  if (Array.isArray(node)) return node.flatMap(textRuns)
  if (node?.t === 'Str') return [node.c]
  return node?.c ? textRuns(node.c) : []
}

async function exportFromMenu(file, expectedWarning = null) {
  const before = await readFile(note, 'utf8')
  const destination = join(root, file)
  const clicked = await mainEval(`(() => {
    const { app, dialog, shell, Menu } = require('electron')
    if (!app.getPath('userData').startsWith(${JSON.stringify(root)})) return false
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: ${JSON.stringify(destination)} })
    shell.openPath = shell.showItemInFolder = () => { throw new Error('Unexpected external open') }
    function find(items) {
      for (const item of items) {
        if (item.label?.includes('Word (.docx)')) return item
        if (item.submenu) {
          const child = find(item.submenu.items)
          if (child) return child
        }
      }
    }
    find(Menu.getApplicationMenu().items).click()
    return true
  })()`)
  assert.equal(clicked, true)
  const status = await waitFor(() => app.evaluate(`(() => {
    const box = document.querySelector('.hm-pandoc-status')
    if (!box?.querySelector('.hm-pandoc-status-icon.success, .hm-pandoc-status-icon.error')) return null
    return { file: box.querySelector('.hm-pandoc-file')?.textContent,
      warning: box.querySelector('p.warning')?.textContent || '', text: box.innerText }
  })()`), 'Word export result')
  assert.equal(status.file, file, status.text)
  if (expectedWarning) assert.match(status.warning, expectedWarning)
  else assert.equal(status.warning, '', status.text)
  assert.equal(await readFile(note, 'utf8'), before)
  await app.evaluate(`document.querySelector('.hm-pandoc-status-actions button').click()`)
  await waitFor(() => app.evaluate(`!document.querySelector('.hm-pandoc-status')`), 'closed export dialog')
  return destination
}

async function exportWord(file, merged) {
  const destination = await exportFromMenu(file, merged ? null : /原始网格|original grid/)
  const doc = JSON.parse(invoke('-f', 'docx', '-t', 'json', destination))
  const tbl = doc.blocks.find(block => block.t === 'Table')
  assert.equal(tbl.c[2].length, 3)
  const rows = tbl.c[4][0][3].map(row => row[1])
  assert.deepEqual(rows.map(row => row.length), merged ? [2, 1, 3] : [3, 3, 3])
  assert.deepEqual(rows[0][0].slice(2, 4), merged ? [2, 2] : [1, 1])
  const first = merged ? ['001', '铝合金', '002', '铜片', '甲|乙'] : ['001', '铝合金', '甲|乙', '002', '铜片']
  assert.deepEqual(textRuns(rows), [...first, '常温', '003', '散热器', '复测'])
  assert.equal(textRuns(doc.blocks.at(-1)).join(''), merged ? '结尾保留。复核' : '结尾保留。')
  assert.ok(JSON.stringify(rows).includes('"Strong"'))
}

async function testEditor() {
  await writeFile(note, source)
  await open(0)
  await waitFor(() => app.evaluate(`[...document.querySelectorAll('td[rowspan="2"][colspan="2"]')]
    .some(cell => cell.offsetParent && cell.textContent.includes('001'))`), 'merged editor cell')
  const point = await app.evaluate(`(() => {
    const editor = [...document.querySelectorAll('.ProseMirror')].find(el => el.offsetParent && el.textContent.includes('结尾保留'))
    const end = [...editor.querySelectorAll('p')].find(p => p.textContent === '结尾保留。')
    end.scrollIntoView({ block: 'center' })
    const range = document.createRange()
    range.selectNodeContents(end)
    const rect = range.getBoundingClientRect()
    return { x: rect.right - 1, y: rect.top + rect.height / 2 }
  })()`)
  for (const type of ['mousePressed', 'mouseReleased']) {
    await app.send('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 })
  }
  await pressKey(app.send, { key: 'End' })
  await typeTextLikeUser(app.send, '复核', { delayMs: 50 })
  await sleep(300)
  assert.ok(await app.evaluate(`[...document.querySelectorAll('.ProseMirror')]
    .some(el => el.offsetParent && el.textContent.endsWith('结尾保留。复核'))`))
  await waitFor(() => app.evaluate(`!!document.querySelector('.hm-save-fab')`), 'unsaved changes')
  await exportWord('未保存的内容.docx', true)
  await app.evaluate(`document.querySelector('.hm-save-fab').click()`)
  await waitFor(() => app.evaluate(`!document.querySelector('.hm-save-fab')`), 'disk save')
  assert.equal(await readFile(note, 'utf8'), source.replace('结尾保留。', '结尾保留。复核'))
  await stopBuiltElectron(app)
  await open(1)
  await exportWord('合并 表格.docx', true)
  await stopBuiltElectron(app)
  await writeFile(note, source.replace(marker, serializeTableMetaComment({ merges: [{ r: 1, c: 0, rs: 7, cs: 2 }] })))
  await open(2)
  await exportWord('回退 表格.docx', false)
  await stopBuiltElectron(app)
  await writeFile(note, [...mergedColumns, '', '结尾保留。', ''].join('\n'))
  await open(7)
  const file = await exportFromMenu('逐行合并.docx')
  const { blocks } = JSON.parse(invoke('-f', 'docx', '-t', 'json', file))
  assert.deepEqual(blocks.map(block => block.t), ['Table', 'Para'])
  checkMergedColumns(blocks[0].c)
  assert.equal(textRuns(blocks[1]).join(''), '结尾保留。')
  console.log('PASS', version, 'all rows merge the same columns, both neighbours and each paragraph preserved')
  console.log('PASS', version, 'Word cells, rich save/reopen, preserved source and visible grid fallback')
}

async function openCaption(selector) {
  await waitFor(() => app.evaluate(`document.querySelector('${selector}')?.naturalWidth > 0`), 'loaded image')
  await app.evaluate(`document.querySelector('${selector}').click()`)
  await app.evaluate(`[...document.querySelectorAll('.qm-img-toolbar button')]
    .find(button => /题注|Caption/.test(button.title)).click()`)
  await waitFor(() => app.evaluate(`document.activeElement.matches('.qm-img-caption-pop input')`), 'caption field')
}

async function editCaption(selector, suffix, expected, confirmWithButton = false) {
  await openCaption(selector)
  await pressKey(app.send, { key: 'End' })
  await typeTextLikeUser(app.send, suffix)
  if (confirmWithButton) await app.evaluate(`document.querySelector('.qm-img-caption-pop button').click()`)
  else await pressKey(app.send, { key: 'Enter' })
  await waitFor(() => app.evaluate(`document.querySelector('.qm-img-caption')?.textContent === ${JSON.stringify(expected)}
    && !!document.querySelector('.hm-save-fab')`), 'unsaved caption')
}

async function saveExact(expected) {
  await app.evaluate(`document.querySelector('.hm-save-fab').click()`)
  await waitFor(() => app.evaluate(`!document.querySelector('.hm-save-fab')`), 'saved image note')
  assert.equal(await readFile(note, 'utf8'), expected)
}

async function testCaption() {
  const plain = '![ALT-A](sample.png)'
  const noteText = ['# 图片', '', plain, '', '| 样品 | 读数 |', '| --- | --- |',
    '| 温度 | 10 |', '', '结尾保留。', ''].join('\n')
  const formatted = (caption, src = 'sample.png') => noteText.replace(plain,
    serializeImageHtml({ src, alt: 'ALT-A', caption })).replace('10 |', '10<br>20 |')
  await copyFile(new URL('../build/icons/48x48.png', import.meta.url), join(root, 'sample.png'))
  await writeFile(note, noteText)
  await open(3)
  const caption = '图片 & <校对> "甲"'
  await editCaption('.ProseMirror .milkdown-image-block img', caption, caption)
  const point = await app.evaluate(`(() => {
    const cell = [...document.querySelectorAll('.ProseMirror td')].find(td => td.textContent === '10')
    const r = cell.getBoundingClientRect()
    return { x: r.left + 8, y: r.top + r.height / 2 }
  })()`)
  for (const type of ['mousePressed', 'mouseReleased']) {
    await app.send('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 })
  }
  // After the caption popover closes, let the editor adopt the mouse
  // selection before End. A late selectionchange can reset it to offset 0.
  const cellPrefix = () => app.evaluate(`(() => {
    const selection = window.getSelection()
    const cell = selection.anchorNode?.parentElement?.closest('td')
    if (!selection.isCollapsed || cell?.textContent !== '10') return null
    const range = document.createRange()
    range.selectNodeContents(cell)
    range.setEnd(selection.anchorNode, selection.anchorOffset)
    return range.toString()
  })()`)
  await waitFor(async () => (await cellPrefix()) !== null, 'caret in the reading cell')
  await pressKey(app.send, { key: 'End' })
  await waitFor(async () => (await cellPrefix()) === '10', 'caret after 10')
  await pressKey(app.send, { key: 'Enter', text: '\r' })
  await typeTextLikeUser(app.send, '20')
  await waitFor(() => app.evaluate(`[...document.querySelectorAll('.ProseMirror td')]
    .some(td => td.textContent === '1020' && td.querySelector('br'))`), 'typed cell break')
  const file = await exportFromMenu('未保存题注.docx')
  const exported = JSON.parse(invoke('-f', 'docx', '-t', 'json', file))
  assert.ok(exported.blocks.some(block => block.c?.[0]?.t === 'Image'))
  assert.ok(exported.blocks.some(block => textRuns(block).join('') === caption.replaceAll(' ', '')))
  const row = exported.blocks.find(block => block.t === 'Table').c[4][0][3][0]
  assert.equal(row[1][1][4][0].c[1].t, 'LineBreak')
  assert.equal(await readFile(note, 'utf8'), noteText)
  await saveExact(formatted(caption))
  await stopBuiltElectron(app)
  await open(4)
  await editCaption('.ProseMirror .qm-img-stage img', '修订', caption + '修订', true)
  await saveExact(formatted(caption + '修订'))
  await openCaption('.ProseMirror .qm-img-stage img')
  await app.evaluate(`document.activeElement.select()`)
  await pressKey(app.send, { key: 'Backspace' })
  await pressKey(app.send, { key: 'Enter' })
  await waitFor(() => app.evaluate(`!!document.querySelector('.hm-save-fab') &&
    !!document.querySelector('.ProseMirror .milkdown-image-block img')`), 'cleared caption')
  await saveExact(noteText.replace('10 |', '10<br>20 |'))
  await stopBuiltElectron(app)
  // The isolated profile is offline. Neither unavailable local images nor
  // external URLs should be passed to the Word writer as new file targets.
  const remote = serializeImageHtml({
    src: 'https://images.invalid/unavailable.png', alt: 'ALT-B', caption: '网络图片说明'
  })
  await writeFile(note, formatted(caption, 'missing.png').replace('结尾保留。', remote + '\n\n结尾保留。'))
  await open(5)
  const missing = await exportFromMenu('缺失图片.docx', /排版图片|formatted images/)
  const fallback = JSON.parse(invoke('-f', 'docx', '-t', 'json', missing))
  assert.ok(fallback.blocks.some(block => textRuns(block).join('') === caption.replaceAll(' ', '')))
  for (const label of ['ALT-A', 'ALT-B', '网络图片说明', '结尾保留。']) {
    assert.ok(fallback.blocks.some(block => textRuns(block).join('') === label))
  }
  assert.ok(!JSON.stringify(fallback).includes('"Image"'))
  await stopBuiltElectron(app)
  const batch = Array.from({ length: 25 }, (_, i) => ({
    src: i % 5 ? 'sample.png' : 'missing.png', alt: 'ALT-' + i, caption: 'CAP-' + i, width: '48px'
  }))
  await writeFile(note, noteText.replace(plain, batch.map(serializeImageHtml).join('\n\n')))
  await open(6)
  const mixed = await exportFromMenu('部分缺图.docx', /排版图片|formatted images/)
  const { blocks } = JSON.parse(invoke('-f', 'docx', '-t', 'json', mixed))
  const labels = blocks.filter(b => b.t === 'Para').map(b => textRuns(b).join(''))
  assert.equal(blocks.filter(b => b.c?.[0]?.t === 'Image').length, 20)
  assert.deepEqual(labels, [...batch.flatMap(item => [item.alt, item.caption]), '结尾保留。'])
  console.log('PASS caption edit/clear, typed cell break, unsaved export, reopen, 25 captions including 5 missing images')
}

const layoutCaption = '图 1 & <校对> "完成" [x] $x^2$'
const layoutPath = '图片 & 1.png'

function checkWordTables(file, edited, count) {
  const doc = JSON.parse(invoke('-f', 'docx', '-t', 'json', file))
  const media = doc.blocks.filter(block => block.t === 'Para' && block.c[0]?.t === 'Image')
  assert.deepEqual(media.map(block => textRuns(block).join('')), ['首图', '次图'])
  assert.ok(doc.blocks.some(block => textRuns(block).join('') === layoutCaption.replaceAll(' ', '')))
  const tables = doc.blocks.filter(block => block.t === 'Table').map(block => block.c)
  assert.equal(tables.length, 3)
  const [short, long, merged] = tables
  checkMergedColumns(merged, edited)
  console.log('PASS', edited ? 'Word copy' : 'original DOCX', merged[2].length, 'grid columns, 3 cells per row')
  const rows = [...short[3][1], ...short[4][0][3]].map(row => row[1])
  assert.deepEqual(rows.map(row => row.map(cell => cell.slice(2, 4))), [
    [[1, 2], [1, 1], [1, 1]], [[2, 2], [2, 1], [1, 1]], [[1, 1]],
    [[1, 3], [1, 1]], [[1, 1], [1, 1], [1, 1], [1, 1]]
  ])
  const paragraphs = rows[1][0][4]
  assert.deepEqual(paragraphs.map(p => p.c[0].t), ['Strong', 'Image', 'Math', 'Str'])
  assert.match(paragraphs[2].c[0].c[1], /^x\^(2|\{2\})$/)
  assert.deepEqual(rows.map(row => row.map(cell => textRuns(cell).join('').replaceAll('\u200b', ''))), [
    ['项目资料', '分组', '备注'], [edited ? 'EDIT-首件续图标尾条' : '首件续图标尾条', '甲乙', '1020'],
    ['复测'], ['左右', '结束'], ['A', 'B', 'C', 'D']
  ])
  assert.equal(paragraphs[0].c[1].t, 'LineBreak')
  assert.equal(rows[1][2][4][0].c[1].t, 'LineBreak')
  const body = long[4][0][3]
  assert.equal(body.length, count)
  assert.deepEqual(body[0][1][0].slice(2, 4), [count, 1])
  assert.deepEqual(textRuns(body[0][1][0]), Array.from({ length: count }, (_, i) => 'G' + (i + 1)))
  body.forEach((row, i) => {
    const cells = i ? row[1] : row[1].slice(1)
    assert.deepEqual(cells.map(cell => textRuns(cell).join('')), ['L' + (i + 1), 'R' + (i + 1)])
  })
  assert.equal(textRuns(doc.blocks.at(-1)).join(''), '结尾保留。')
}

// Word can report the anchor page for every paragraph of a vertically merged
// cell. Check the printed pages for missing or duplicated labels.
async function checkWordPages(file, count) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const pdf = await getDocument({ data: Uint8Array.from(await readFile(file)) }).promise
  try {
    const pages = []
    const sections = []
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i)
      const text = (await page.getTextContent()).items.map(item => item.str).join('')
      sections.push(text.replace(/\s/g, ''))
      pages.push(text.match(/[GLR]\d+/g) || [])
    }
    assert.ok(sections[0].includes('SECTIONONE'))
    assert.ok(sections[1].includes('SECTIONTWO'), 'missing explicit page break')
    assert.deepEqual((sections.join('').match(/Z[A-D]\d/g) || []).sort(), columnRows.flat().sort())
    assert.ok(pages.filter(labels => labels.some(label => label.startsWith('G'))).length > 1)
    for (const prefix of ['G', 'L', 'R']) {
      assert.deepEqual(pages.flat().filter(label => label.startsWith(prefix)),
        Array.from({ length: count }, (_, i) => prefix + (i + 1)))
    }
  } finally {
    await pdf.destroy()
  }
}

async function testWord() {
  assert.equal(process.platform, 'win32', 'The Word round trip requires desktop Word on Windows')
  const mark = (...merges) => serializeTableMetaComment({ merges })
  const lines = Array.from({ length: 72 }, (_, i) => `| G${i + 1} | L${i + 1} | R${i + 1} |`)
  const markdown = [
    '# 样品复核', '', mark(
      { r: 0, c: 0, rs: 1, cs: 2 }, { r: 1, c: 0, rs: 2, cs: 2 },
      { r: 1, c: 2, rs: 2, cs: 1 }, { r: 3, c: 0, rs: 1, cs: 3 }
    ), '', '| 项目 | 资料 | 分组 | 备注 |', '| --- | --- | --- | --- |',
    '| **首件**<br>续 | ![图标](sample.png) | 甲 | 10<br>20 |',
    '| $x^2$ | 尾条 | 乙 | 复测 |', '| 左 |  | 右 | 结束 |',
    // Keep a complete row so Word cannot coalesce two always-spanned columns on save.
    '| A | B | C | D |',
    '', serializeImageHtml({ src: layoutPath, alt: '首图', align: 'center', width: '80px' }),
    '', serializeImageHtml({ src: layoutPath, alt: '次图', caption: layoutCaption,
      align: 'float-right', aspectLocked: false, width: '96px', height: '48px' }),
    // A single newline makes the GFM reader group the next line into the
    // HTML block. Both the break and the text must reach the printed page.
    '', 'SECTIONONE', '', PAGE_BREAK_HTML, 'SECTIONTWO',
    '', '## 连续记录', '', mark({ r: 1, c: 0, rs: lines.length, cs: 1 }), '',
    '| 组号 | 左列 | 右列 |', '| --- | --- | --- |', ...lines,
    '', '## 逐行合并', '', ...mergedColumns, '', '结尾保留。', ''
  ].join('\n')
  await copyFile(new URL('../build/icons/48x48.png', import.meta.url), join(root, 'sample.png'))
  await copyFile(join(root, 'sample.png'), join(root, layoutPath))
  await writeFile(note, markdown)
  await open(0)
  const original = await exportFromMenu('sample.docx')
  await stopBuiltElectron(app)
  checkWordTables(original, false, lines.length)
  const before = await readFile(original)
  const script = fileURLToPath(new URL('./lib/word-roundtrip.ps1', import.meta.url))
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-File', script, root],
    { windowsHide: true, stdio: 'inherit' })
  assert.deepEqual(await readFile(original), before)
  assert.equal(await readFile(note, 'utf8'), markdown)
  checkWordTables(join(root, 'edited.docx'), true, lines.length)
  await checkWordPages(join(root, 'sample.pdf'), lines.length)
  await checkWordPages(join(root, 'edited.pdf'), lines.length)
  if (process.argv.includes('--keep-sample')) {
    const samples = await mkdtemp(join(tmpdir(), 'quillmd-word-'))
    for (const file of ['试验结果.md', 'sample.png', layoutPath, 'sample.docx', 'edited.docx', 'sample.pdf', 'edited.pdf']) {
      await copyFile(join(root, file), join(samples, file))
    }
    console.log('Samples:', samples)
  }
  console.log('PASS', version, 'Word edit, save, reopen, merged spans, captions, page and line breaks, 216 printed labels')
}

try {
  if (process.argv.includes('--word-roundtrip')) await testWord()
  else {
    await testEditor()
    await stopBuiltElectron(app)
    await testCaption()
  }
} finally {
  await stopBuiltElectron(app)
  await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
}
