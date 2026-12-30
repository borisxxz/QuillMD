import { frontmatterDocumentLanguage } from '../../../shared/export/frontmatter.js'

// Which way a text is written (#218): Persian, Arabic, Hebrew… from right to
// left. By itself each block takes the direction of its own words, as in
// Obsidian; a file can also be set as a whole (its front matter `dir:`, as
// Pandoc reads it, without modifying the file).

// (without the `u` flag: it runs over whole files)
const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]|[\ud802\ud803\ud83a\ud83b][\udc00-\udfff]/
// Only letters say a direction (not the digits and marks of these blocks).
const RTL_LETTER = /(?=\p{L})[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc\u{10800}-\u{10fff}\u{1e800}-\u{1efff}]/u
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu
const FIRST_LETTER = /\p{L}/u

export const hasRtl = (text) => RTL.test(text || '')

// How many words go each way. A word goes the way of its first letter; Chinese
// and Japanese have no spaces, so there every character is one.
export function directionWeight(text) {
  const weight = { rtl: 0, ltr: 0 }
  if (!text) return weight
  for (const word of text.split(/\s+/)) {
    const cjk = word.match(CJK)?.length || 0
    if (cjk) weight.ltr += cjk
    else if (!/^(?:https?:\/\/|www\.)/i.test(word)) {
      const letter = FIRST_LETTER.exec(word)?.[0]
      if (letter) weight[RTL_LETTER.test(letter) ? 'rtl' : 'ltr'] += 1
    }
  }
  return weight
}

// '' without a word. 40 %, not half: names and terms in Latin letters are
// common in Persian and Arabic, the other way round is rare (the rule and the
// number are Google's, goog.i18n.bidi.estimateDirection).
export const directionOf = ({ rtl, ltr }, share = 0.4) => (rtl + ltr === 0 ? '' : rtl / (rtl + ltr) > share ? 'rtl' : 'ltr')
// A whole file: what most of it is.
export const fileDirectionOf = (weight) => directionOf(weight, 0.5) || 'ltr'

const asDirection = (value) => (/^(?:rtl|ltr)$/i.test(value || '') ? value.toLowerCase() : '')
export const frontmatterDirection = (yaml) => asDirection(frontmatterDocumentLanguage(yaml).dir)

// The direction of a whole Markdown text by itself.
export function markdownDirection(markdown) {
  const text = String(markdown || '')
  const yaml = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text)?.[1]
  const written = yaml ? frontmatterDirection(yaml) : ''
  if (written) return written
  if (!hasRtl(text)) return 'ltr'
  const prose = text.slice(0, 200000).replace(/^(`{3,}|~{3,})[\s\S]*?^\1/gm, '').replace(/`[^`\n]*`/g, '')
  return fileDirectionOf(directionWeight(prose))
}
