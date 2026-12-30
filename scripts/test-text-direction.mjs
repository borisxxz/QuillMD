import assert from 'node:assert/strict'

const { directionOf, directionWeight, fileDirectionOf, frontmatterDirection, hasRtl, markdownDirection } =
  await import('../src/renderer/src/lib/text-direction.js')

const block = (text) => directionOf(directionWeight(text))
for (const [text, want] of [
  ['سلام دنیا', 'rtl'], ['שלום עולם', 'rtl'], ['مرحبا بالعالم', 'rtl'], ['ܫܠܡܐ', 'rtl'], ['𐤀𐤁 𐤂', 'rtl'],
  ['Hello world', 'ltr'], ['你好，世界', 'ltr'], ['Привет', 'ltr'],
  ['HorseMD یک ویرایشگر است', 'rtl'], // the first word does not decide
  ['The word سلام means hello', 'ltr'],
  ['这一段中文里有两个词 שלום עולם', 'ltr'], // no spaces: each character counts
  ['', ''], ['123 — ۱۲۳ ...', ''], ['٪ ، ؟', ''], ['https://example.com/a سلام', 'rtl']
]) assert.equal(block(text), want, text)
assert.equal(hasRtl('漢字 abc é ± 😀 𝒳'), false)
assert.equal(fileDirectionOf({ rtl: 9, ltr: 11 }), 'ltr', 'a file goes the way of most of it')
assert.equal(fileDirectionOf({ rtl: 0, ltr: 0 }), 'ltr')

assert.equal(markdownDirection('# سلام\n\nمتن فارسی\n\n```js\nconst a = one + two + three + four + five\n```\n'), 'rtl', 'code does not count')
assert.equal(markdownDirection('Text\n\n`سلام دنیا خوب`'), 'ltr')
for (const eol of ['\n', '\r\n']) {
  assert.equal(markdownDirection(['---', 'title: x', 'dir: rtl', '---', '', 'English'].join(eol)), 'rtl')
  assert.equal(markdownDirection(['---', 'dir: "LTR"', '---', '', 'سلام'].join(eol)), 'ltr')
}
assert.equal(frontmatterDirection('dir: sideways'), '')
console.log('PASS mixed-script directions, code exclusion and YAML direction overrides')
