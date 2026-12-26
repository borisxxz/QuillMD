import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { join, extname } from 'node:path'
import { tmpdir } from 'node:os'
import { reserveLatexFigures, validPandocTarget, writePandocOutput } from '../src/main/pandoc-output.js'

const root = await fs.mkdtemp(join(tmpdir(), 'quillmd-导出 验证-'))
try {
  const source = join(root, '原稿.md')
  const output = join(root, '报告.docx')
  await fs.writeFile(source, 'keep')
  assert.equal(await validPandocTarget(source, source, 'docx'), false)
  assert.equal(await validPandocTarget(source, source, 'md'), false)
  assert.equal(await validPandocTarget(source, join(root, '文档.pdf'), 'docx'), false)
  assert.equal(await validPandocTarget(source, join(root, '报告.DOCX'), 'docx'), true)
  assert.equal(await validPandocTarget(null, output, 'docx'), true)
  const alias = join(root, '原稿别名.txt')
  await fs.link(source, alias)
  assert.equal(await validPandocTarget(source, alias, 'txt'), false)

  const tex = join(root, '项目.tex')
  const previous = await reserveLatexFigures(tex)
  assert.equal(previous, join(root, '项目-figures'))
  const sentinel = join(previous, 'horsemd-figure-001.png')
  await fs.writeFile(sentinel, 'do not replace')
  const folders = await Promise.all([reserveLatexFigures(tex), reserveLatexFigures(tex)])
  assert.equal(new Set([previous, ...folders]).size, 3)
  for (const folder of folders) await fs.rmdir(folder)
  assert.equal(await fs.readFile(sentinel, 'utf8'), 'do not replace')

  await fs.writeFile(output, 'previous export')
  assert.equal(await validPandocTarget(source, output, 'docx'), true)
  for (const outcome of [{ code: 1 }, { code: 0, timedOut: true }]) {
    await writePandocOutput(output, async staged => {
      assert.equal(extname(staged), '.docx')
      await fs.writeFile(staged, 'partial')
      return outcome
    })
    assert.equal(await fs.readFile(output, 'utf8'), 'previous export')
  }
  await assert.rejects(writePandocOutput(output, async () => ({ code: 0 })), { code: 'ENOENT' })
  await assert.rejects(writePandocOutput(output, async () => { throw new Error('mock failure') }), /mock failure/)
  assert.equal(await fs.readFile(output, 'utf8'), 'previous export')
  await writePandocOutput(output, async staged => {
    await fs.writeFile(staged, 'complete')
    return { code: 0 }
  })
  assert.equal(await fs.readFile(output, 'utf8'), 'complete')
  assert.equal(await fs.readFile(source, 'utf8'), 'keep')
  assert.equal((await fs.readdir(root)).some(name => name.startsWith('.quillmd-export-')), false)
  console.log('PASS Pandoc targets, private staging and independent LaTeX figure folders')
} finally {
  await fs.rm(root, { recursive: true, force: true })
}
