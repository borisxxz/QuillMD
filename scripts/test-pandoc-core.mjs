import assert from 'node:assert/strict'
import { PANDOC_FORMATS, buildPandocArgs, gfmSupportsMathDollars, parsePandocVersion, resolvePandocMathDollars, summarizePandocStderr } from '../src/main/pandoc-core.js'

assert.equal(parsePandocVersion('pandoc 3.6.4\nFeatures: +server'), '3.6.4')
assert.equal(parsePandocVersion('not pandoc'), null)
assert.equal(summarizePandocStderr(''), null)
assert.equal(summarizePandocStderr('  warning: missing image  '), 'warning: missing image')
assert.equal(summarizePandocStderr('x'.repeat(120), 100), `${'x'.repeat(100)}…`)
assert.deepEqual(buildPandocArgs({ outputPath: '/tmp/a.docx', sourceDir: '/tmp/source dir' }), [
  '--from=gfm+tex_math_dollars',
  '--standalone',
  '--output',
  '/tmp/a.docx',
  '--resource-path=/tmp/source dir'
])
assert.deepEqual(buildPandocArgs({ outputPath: '/tmp/a.wiki', to: PANDOC_FORMATS.mediawiki.to }), [
  '--from=gfm+tex_math_dollars',
  '--standalone',
  '--output',
  '/tmp/a.wiki',
  '--to=mediawiki'
])
// #167: Pandoc ≤ 2.10 rejects gfm+tex_math_dollars. `--list-extensions=gfm`
// output as printed by 2.10 (no math), 2.11 (listed off), 3.12 (on).
assert.equal(gfmSupportsMathDollars('+autolink_bare_uris\n+emoji\n+pipe_tables\n+raw_html\n+strikeout\n+task_lists\n'), false)
assert.equal(gfmSupportsMathDollars('+emoji\n-tex_math_dollars\n'), true)
assert.equal(gfmSupportsMathDollars('+emoji\r\n+tex_math_dollars\r\n+tex_math_gfm\r\n'), true)
assert.equal(gfmSupportsMathDollars(''), false)
assert.equal(buildPandocArgs({ outputPath: '/tmp/a.docx', mathDollars: false })[0], '--from=gfm')

// A failed list probe must not turn a current Pandoc into an old one.
for (const probe of [null, { code: 0, timedOut: true, stdout: '+smart' },
  { code: 1, stdout: '+smart' }, { code: 0, stdout: '' }]) {
  for (const [version, expected] of [
    ['3.15', true], ['2.11.0', true], ['2.10.1', false], ['2.9.2.1', false], ['unknown', false]
  ]) {
    const mathDollars = resolvePandocMathDollars(version, probe)
    assert.equal(mathDollars, expected, version)
    assert.equal(buildPandocArgs({ outputPath: 'table.docx', mathDollars })[0],
      expected ? '--from=gfm+tex_math_dollars' : '--from=gfm')
  }
}
assert.equal(resolvePandocMathDollars('3.15', { code: 0, stdout: '+smart\n' }), false)
assert.equal(resolvePandocMathDollars('2.9', { code: 0, stdout: '-tex_math_dollars\n' }), true)

assert.deepEqual(Object.keys(PANDOC_FORMATS), ['docx', 'epub', 'latex', 'odt', 'rtf', 'mediawiki', 'txt'])
// .txt is not a writer Pandoc infers (it wrote Markdown): plain text.
assert.equal(PANDOC_FORMATS.txt.to, 'plain')

console.log('pandoc core tests passed')
