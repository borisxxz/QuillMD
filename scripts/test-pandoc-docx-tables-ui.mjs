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
import { serializeTableMetaComment } from '../src/renderer/src/lib/table-layout.js'

const pandoc = process.env.QUILLMD_PANDOC || 'pandoc'
const invoke = (...args) => execFileSync(pandoc, args, { windowsHide: true, encoding: 'utf8', timeout: 30000 })
const version = invoke('--version').split('\n')[0].trim()
const root = await mkdtemp(join(tmpdir(), 'quillmd 表格 [Word] '))
const port = 16000 + Math.floor(Math.random() * 2000)
const inspector = port + 3000
const note = join(root, '试验结果.md')
const marker = serializeTableMetaComment({ merges: [{ r: 1, c: 0, rs: 2, cs: 2 }] })
const source = [
  '# 表格导出', '', marker, '', '| 编号 | 样品 | 备注 |', '| --- | --- | --- |',
  '| 001 | **铝合金** | 甲\\|乙 |', '| 002 | 铜片 | 常温 |', '| 003 | 散热器 | 复测 |',
  '', '结尾保留。', ''
].join('\n')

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
async function open(index) {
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

async function exportFromMenu(file, merged) {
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
  if (merged) assert.equal(status.warning, '')
  else assert.match(status.warning, /原始网格|original grid/)
  assert.equal(await readFile(note, 'utf8'), before)
  await app.evaluate(`document.querySelector('.hm-pandoc-status-actions button').click()`)
  await waitFor(() => app.evaluate(`!document.querySelector('.hm-pandoc-status')`), 'closed export dialog')
  return destination
}

async function exportWord(file, merged) {
  const destination = await exportFromMenu(file, merged)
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
  console.log('PASS', version, 'Word cells, rich save/reopen, preserved source and visible grid fallback')
}

function checkWordTables(file, edited, count) {
  const doc = JSON.parse(invoke('-f', 'docx', '-t', 'json', file))
  const tables = doc.blocks.filter(block => block.t === 'Table').map(block => block.c)
  assert.equal(tables.length, 2)
  const [short, long] = tables
  const rows = [...short[3][1], ...short[4][0][3]].map(row => row[1])
  assert.deepEqual(rows.map(row => row.map(cell => cell.slice(2, 4))), [
    [[1, 2], [1, 1], [1, 1]], [[2, 2], [2, 1], [1, 1]], [[1, 1]],
    [[1, 3], [1, 1]], [[1, 1], [1, 1], [1, 1], [1, 1]]
  ])
  const paragraphs = rows[1][0][4]
  assert.deepEqual(paragraphs.map(p => p.c[0].t), ['Strong', 'Image', 'Math', 'Str'])
  assert.match(paragraphs[2].c[0].c[1], /^x\^(2|\{2\})$/)
  assert.deepEqual(rows.map(row => row.map(cell => textRuns(cell).join('').replaceAll('\u200b', ''))), [
    ['项目资料', '分组', '备注'], [edited ? 'EDIT-首件图标尾条' : '首件图标尾条', '甲乙', '通过'],
    ['复测'], ['左右', '结束'], ['A', 'B', 'C', 'D']
  ])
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
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i)
      const text = (await page.getTextContent()).items.map(item => item.str).join('')
      pages.push(text.match(/[GLR]\d+/g) || [])
    }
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
    '| **首件** | ![图标](sample.png) | 甲 | 通过 |',
    '| $x^2$ | 尾条 | 乙 | 复测 |', '| 左 |  | 右 | 结束 |',
    // Keep a complete row so Word cannot coalesce two always-spanned columns on save.
    '| A | B | C | D |',
    '', '## 连续记录', '', mark({ r: 1, c: 0, rs: lines.length, cs: 1 }), '',
    '| 组号 | 左列 | 右列 |', '| --- | --- | --- |', ...lines, '', '结尾保留。', ''
  ].join('\n')
  await copyFile(new URL('../build/icons/48x48.png', import.meta.url), join(root, 'sample.png'))
  await writeFile(note, markdown)
  await open(0)
  const original = await exportFromMenu('sample.docx', true)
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
    for (const file of ['试验结果.md', 'sample.png', 'sample.docx', 'edited.docx', 'sample.pdf', 'edited.pdf']) {
      await copyFile(join(root, file), join(samples, file))
    }
    console.log('Samples:', samples)
  }
  console.log('PASS', version, 'Word edit, save, reopen, merged spans and 216 labels across printed pages')
}

try {
  if (process.argv.includes('--word-roundtrip')) await testWord()
  else await testEditor()
} finally {
  await stopBuiltElectron(app)
  await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
}
