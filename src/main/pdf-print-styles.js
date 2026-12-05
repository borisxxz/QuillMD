import { PDF_DENSITY_VALUES } from '../shared/pdf-options.js'

const paginationCss = (pagination) => {
  if (/^h[1-3]$/.test(pagination)) {
    return `.doc ${pagination}:not(:first-child) { break-before: page; page-break-before: always; }`
  }
  if (pagination === 'hr') {
    return '.doc hr { border: 0; margin: 0; height: 0; break-after: page; page-break-after: always; }'
  }
  return ''
}

// Emits the --hm-pdf-* spacing variables for the chosen density preset. The
// fallbacks baked into BASE_PDF_CSS below are the `standard` literals, so a
// page without a densityPreset (or an unknown one) renders identically to the
// pre-density behaviour.
const densityRootVars = (preset) => {
  const d = PDF_DENSITY_VALUES[preset] || PDF_DENSITY_VALUES.standard
  return `--hm-pdf-line-height:${d.lineHeight};--hm-pdf-para-margin:${d.para}em;--hm-pdf-heading-top:${d.headingTop}em;--hm-pdf-heading-bottom:${d.headingBottom}em;--hm-pdf-list-margin:${d.list}em;--hm-pdf-li-margin:${d.li}em;--hm-pdf-blockquote-margin:${d.blockquote}em;--hm-pdf-blockquote-p-margin:${d.blockquoteP}em;--hm-pdf-pre-margin:${d.pre}em;--hm-pdf-figure-margin:${d.figure}em;--hm-pdf-img-margin:${d.img}em;--hm-pdf-math-margin:${d.math}em;--hm-pdf-hr-margin:${d.hr}em;`
}

const BASE_PDF_CSS = `
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #fff; }
  body { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  .doc {
    font-family: 'Helvetica Neue', Helvetica, Arial, 'PingFang SC', 'Hiragino Sans GB',
      'Source Han Sans SC', 'Noto Sans SC', 'Microsoft YaHei', sans-serif;
    font-size: var(--hm-pdf-font-size, 11pt); line-height: var(--hm-pdf-line-height, 1.75); color: #2a2620;
    -webkit-font-smoothing: antialiased; text-rendering: optimizeLegibility;
    overflow-wrap: anywhere;
  }
  .doc > :first-child { margin-top: 0 !important; }
  .doc h1, .doc h2, .doc h3, .doc h4, .doc h5, .doc h6 {
    color: #16130e; font-weight: 700; line-height: 1.3; margin: var(--hm-pdf-heading-top, 1.6em) 0 var(--hm-pdf-heading-bottom, 0.6em);
    break-after: avoid; page-break-after: avoid; letter-spacing: 0;
  }
  .doc h1 { font-size: 2em; padding-bottom: 0.3em; border-bottom: 2px solid #e6e1d8; }
  .doc h2 { font-size: 1.5em; padding-bottom: 0.2em; border-bottom: 1px solid #ece7de; }
  .doc h3 { font-size: 1.25em; }
  .doc h4 { font-size: 1.05em; }
  .doc h5 { font-size: 1em; }
  .doc h6 { font-size: 0.92em; color: #6b655c; }
  .doc p { margin: var(--hm-pdf-para-margin, 0.85em) 0; }
  .doc a { color: #c86b35; text-decoration: none; border-bottom: 1px solid rgba(200,107,53,.35); }
  .doc strong { font-weight: 700; color: #16130e; }
  .doc em { font-style: italic; }
  .doc ul, .doc ol { margin: var(--hm-pdf-list-margin, 0.8em) 0; padding-left: 1.6em; }
  .doc li { margin: var(--hm-pdf-li-margin, 0.32em) 0; }
  .doc li::marker { color: #c86b35; }
  .doc blockquote {
    margin: var(--hm-pdf-blockquote-margin, 1em) 0; padding: 0.5em 1.1em; border-left: 3px solid #c86b35;
    background: rgba(200,107,53,.06); color: #6b655c; border-radius: 0 6px 6px 0;
    break-inside: avoid; page-break-inside: avoid;
  }
  .doc blockquote p { margin: var(--hm-pdf-blockquote-p-margin, 0.3em) 0; }
  .doc code {
    font-family: 'SF Mono', SFMono-Regular, Consolas, Monaco, monospace; font-size: 0.88em;
    background: #f4f1ea; padding: 0.12em 0.4em; border-radius: 4px; color: #b3431f;
  }
  .doc pre {
    background: #f4f1ea; border: 1px solid #e6e1d8; border-radius: 8px;
    padding: 14px 16px; margin: var(--hm-pdf-pre-margin, 1em) 0; overflow: hidden;
    break-inside: avoid; page-break-inside: avoid;
  }
  .doc pre code {
    background: none; padding: 0; color: #2a2620; font-size: 0.86em; line-height: 1.6;
    white-space: pre-wrap; word-break: break-word;
  }
  .doc pre.hm-pdf-code { padding-left: 0; }
  .doc pre.hm-pdf-code code { display: block; }
  .hm-code-line { display: block; white-space: pre-wrap; min-height: 1.6em; }
  .hm-code-line-num {
    display: inline-block; width: 2.6em; margin-right: 1em; text-align: right;
    color: #8a8478; font-size: 0.82em; user-select: none; -webkit-user-select: none;
    border-right: 1px solid #e6e1d8; padding-right: 0.9em;
    vertical-align: top;
  }
  .hm-code-line-text { white-space: pre-wrap; }
  .doc table {
    border-collapse: collapse; width: max-content; max-width: 100%; margin: 1em 0;
    font-size: 0.9em; table-layout: auto;
    break-inside: auto; page-break-inside: auto;
  }
  .doc table[data-hm-pdf-table-layout="measured"] { table-layout: fixed; }
  .doc table[data-hm-pdf-table-wide="true"] { width: 100% !important; }
  .doc thead { display: table-header-group; }
  .doc tr, .doc th, .doc td { break-inside: auto; page-break-inside: auto; }
  .doc th, .doc td {
    border: 1px solid #e6e1d8; padding: 0.28em 0.55em; line-height: 1.4;
    text-align: left; vertical-align: top;
    min-width: 0; overflow-wrap: anywhere; word-break: break-word; white-space: normal;
  }
  .doc th > p, .doc td > p {
    margin: 0; padding: 0; line-height: inherit;
  }
  /* An empty cell is an empty <p>: give it one line so a blank row keeps the
     height of a filled one instead of collapsing to its padding. */
  .doc th > p:empty::after, .doc td > p:empty::after { content: "\\200B"; }
  .doc th { background: #f4f1ea; font-weight: 700; color: #16130e; }
  .doc tr:nth-child(even) td { background: #faf8f4; }
  .doc img, .doc svg { max-width: 100%; height: auto; display: block; margin: var(--hm-pdf-img-margin, 1em) auto; break-inside: avoid; }
  .doc img { border-radius: 6px; }
  .doc figure {
    margin: var(--hm-pdf-figure-margin, 1.1em) 0; text-align: center; break-inside: avoid; page-break-inside: avoid;
  }
  .doc figcaption { margin-top: -0.4em; color: #6b6458; font-size: 0.88em; line-height: 1.5; }
  .doc .hm-pdf-diagram svg {
    width: auto; height: auto; max-width: 100%; max-height: 85vh; margin: 0 auto;
  }
  .doc math { font-size: 1.05em; }
  .doc math[display="block"] {
    display: inline-block; max-width: none; overflow: visible;
    font-size: 1.18em; break-inside: avoid; page-break-inside: avoid;
  }
  .doc .hm-pdf-math-wrap {
    max-width: 100%; margin: var(--hm-pdf-math-margin, 1.1em) 0;
    break-inside: avoid; page-break-inside: avoid;
  }
  .doc .hm-pdf-math-wrap math[display="block"] {
    display: block; margin: 0.18em auto; max-width: 100%;
  }
  .doc hr { border: none; border-top: 1px solid #e6e1d8; margin: var(--hm-pdf-hr-margin, 1.8em) 0; }
  .doc li:has(> input[type="checkbox"]) { list-style: none; }
  .doc input[type="checkbox"] {
    margin: 0 0.45em 0 -1.45em; opacity: 1; accent-color: #c86b35;
  }
  .pdf-toc { font-family: 'Helvetica Neue', Helvetica, Arial, 'PingFang SC', sans-serif; color: #2a2620; }
  .pdf-toc.break-after { break-after: page; page-break-after: always; }
  .pdf-toc.break-after + .doc { break-before: page; page-break-before: always; }
  .pdf-toc h1 { margin: 0 0 1.2em; font-size: 2em; color: #16130e; letter-spacing: 0; }
  .pdf-toc ol { list-style: none; margin: 0; padding-left: 0; }
  .pdf-toc ol ol { padding-left: 1.35em; }
  .pdf-toc li { margin: 0.45em 0; break-inside: avoid; }
  .pdf-toc a { color: inherit; text-decoration: none; border-bottom: 1px dotted #c8c1b7; }
  .doc mark.hm-hl-yellow { background: #fef08a; }
  .doc mark.hm-hl-blue { background: #bfdbfe; }
  .doc mark.hm-hl-red { background: #fecaca; }
  .doc mark.hm-hl-green { background: #bbf7d0; }
  .doc mark.hm-hl-pink { background: #fbcfe8; }
  .doc mark.hm-hl-purple { background: #e9d5ff; }
  .doc mark.hm-hl-orange { background: #fed7aa; }
  .doc mark.hm-hl-gray { background: #e2e8f0; }
  .doc u.hm-html-span { text-decoration: underline; text-underline-offset: 2px; }
  .doc tr:has(> th) { break-inside: avoid; page-break-inside: avoid; }
  .doc table[data-qm-striped="1"] > tbody > tr:nth-child(odd):not(:first-child):not(:has(> th)) > td:not([data-qm-bg="1"]),
  .doc table[data-qm-striped="1"] > thead + tbody > tr:nth-child(even) > td:not([data-qm-bg="1"]) { background: #f2efe9; }
  .doc table[data-qm-borders="all"] { border: 1.5px solid #c9c3b8; }
  .doc table[data-qm-borders="all"] th, .doc table[data-qm-borders="all"] td { border: 1px solid #c9c3b8; }
  .doc table[data-qm-borders="three-line"] { border: none; border-top: 2px solid #16130e; border-bottom: 2px solid #16130e; border-collapse: collapse; }
  .doc table[data-qm-borders="three-line"] th, .doc table[data-qm-borders="three-line"] td { border: none; background: transparent; }
  .doc table[data-qm-borders="three-line"] tr:first-child > th { border-top: 2px solid #16130e; border-bottom: 1.2px solid #16130e; font-weight: 700; }
  .doc table[data-qm-borders="three-line"] tbody > tr:last-child > td { border-bottom: 2px solid #16130e; }
  .doc table[data-qm-borders="none"], .doc table[data-qm-borders="none"] th, .doc table[data-qm-borders="none"] td { border: none; }
  .doc .qm-page-break { height: 0; margin: 0; border: 0; break-after: page; page-break-after: always; }
  .doc .qm-toc-card { margin: 1em 0; padding: 0.7em 1em; border-left: 3px solid #c85d1f; background: #faf8f5; break-inside: avoid; }
  .doc .qm-toc-list { list-style: none; margin: 0.4em 0 0; padding: 0; }
  .doc .qm-toc-item a { color: inherit; text-decoration: none; }
  .doc .qm-img-caption { margin-top: 0.35em; font-size: 0.85em; color: #6b6458; text-align: center; }
  .doc .qm-fn-ref { font-size: 0.75em; vertical-align: super; color: #c85d1f; }
  .qm-pdf-watermark {
    position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%) rotate(-32deg);
    font-family: 'Helvetica Neue', Helvetica, Arial, 'PingFang SC', 'Microsoft YaHei', sans-serif;
    font-size: 54pt; font-weight: 700; letter-spacing: 0.14em; color: #16130e; opacity: 0.06;
    white-space: nowrap; pointer-events: none; user-select: none; z-index: 0;
  }
  .doc, .pdf-toc { position: relative; z-index: 1; }
`

export function buildPdfPrintStyles(page) {
  const { top, right, bottom, left } = page.margins
  return `@page { size: ${page.width}mm ${page.height}mm; margin: ${top}mm ${right}mm ${bottom}mm ${left}mm; }\n:root { --hm-pdf-font-size: ${page.fontSizePt}pt; ${densityRootVars(page.densityPreset)} }\n${BASE_PDF_CSS}\n${paginationCss(page.pagination)}`
}
