/* ───────────────────────────────────────────────────────────
   QuillMD 官网（無印风）— i18n / 淡入 / 画廊 / 下载直链
   ─────────────────────────────────────────────────────────── */

/* ── i18n ─────────────────────────────────────────────────── */
const I18N = {
  zh: {
    'nav.features': '特性', 'nav.themes': '主题', 'nav.guide': '教程',
    'hero.kicker': '免费 · 开源 · 不要账号',
    'hero.l1': '一个窗口，', 'hero.l2': '装下所有 .md 文件',
    'hero.sub': '一个免费的 Typora 平替，但不止于此。',
    'cta.win': '下载 Windows 版', 'cta.mac': 'macOS 下载 & 安装', 'cta.android': '下载安卓 APK', 'cta.linux': '下载 Linux .deb',
    'cta.mirror': '国内加速 ↓', 'cta.arch': 'Arch Linux 包 ↓', 'cta.mirrorAlt': '海外 GitHub ↓',
    'hero.note': '构建未签名 — Windows：更多信息 → 仍要运行 · macOS（Apple 芯片 / Intel 均可）：右键 → 打开 · Linux：.deb 用 sudo dpkg -i 安装，Arch 用 sudo pacman -U 安装 · 安卓：安装 APK 时允许"未知来源"',
    'hero.caption': 'QUILLMD · 文件树 / 标签页 / 所见即所得',
    'strip.tabs': '标签页', 'strip.tree': '文件树', 'strip.i18n': 'EN / 中文', 'strip.themes': '8 套主题',
    'features.title': '它能做什么',
    'f1.title': '标签页', 'f1.body': '双击一个文件，是多一个标签，不是多一个窗口。',
    'f2.title': '文件夹工作区', 'f2.body': '整个文件夹挂在侧边栏，新建、重命名、删除都不用切出去。',
    'f3.title': '所见即所得', 'f3.body': '打字就渲染。表格、代码高亮、LaTeX、Mermaid、任务清单都认。',
    'f4.title': '富文本复制', 'f4.body': '复制自带格式，粘进微信公众号、邮件、Notion 都不丢样式。',
    'themes.title': '8 套高对比主题',
    'themes.light': '暖纸琥珀', 'themes.pure': '极简纯白', 'themes.azure': '晴空青蓝', 'themes.matcha': '林间抹茶',
    'themes.dark': '深夜暖炭', 'themes.nord': '极夜靛蓝', 'themes.violet': '午夜紫韵', 'themes.obsidian': '黑曜翠绿',
    '_title': 'QuillMD — 一个窗口，装下所有 .md 文件',
    '_desc': 'QuillMD：免费开源的 Typora 平替。标签页 + 文件树 + 所见即所得，Windows、macOS、Linux 与 Android。',
  },
  en: {
    'nav.features': 'FEATURES', 'nav.themes': 'THEMES', 'nav.guide': 'GUIDE',
    'hero.kicker': 'FREE · OPEN SOURCE · NO ACCOUNT',
    'hero.l1': 'One window.', 'hero.l2': 'Every .md file.',
    'hero.sub': 'A free Typora alternative, and then some.',
    'cta.win': 'Download for Windows', 'cta.mac': 'macOS — download & install', 'cta.android': 'Download Android APK', 'cta.linux': 'Download Linux .deb',
    'cta.mirror': 'CN mirror ↓', 'cta.arch': 'Arch Linux package ↓', 'cta.mirrorAlt': 'GitHub ↓',
    'hero.note': 'Unsigned builds — Windows: More info → Run anyway · macOS (Apple Silicon / Intel): right-click → Open · Linux: install the .deb with sudo dpkg -i, or the Arch package with sudo pacman -U · Android: allow "unknown sources" when installing the APK',
    'hero.caption': 'QUILLMD · FILE TREE / TABS / WYSIWYG',
    'strip.tabs': 'Tabs', 'strip.tree': 'File tree', 'strip.i18n': 'EN / 中文', 'strip.themes': '8 themes',
    'features.title': 'What it does',
    'f1.title': 'Tabs', 'f1.body': 'Double-click a file and you get a new tab, not another window.',
    'f2.title': 'Folder workspace', 'f2.body': 'Your folder hangs in the sidebar. Rename, create, delete without leaving.',
    'f3.title': 'WYSIWYG', 'f3.body': 'Type and it renders. Tables, code highlighting, LaTeX, Mermaid, task lists.',
    'f4.title': 'Rich-text copy', 'f4.body': 'Copy keeps formatting. Paste into WeChat, email, or Notion and it stays styled.',
    'themes.title': '8 high-contrast themes',
    'themes.light': 'Warm Amber', 'themes.pure': 'Pure Studio', 'themes.azure': 'Coastal Azure', 'themes.matcha': 'Botanical Jade',
    'themes.dark': 'Warm Espresso', 'themes.nord': 'Arctic Indigo', 'themes.violet': 'Midnight Violet', 'themes.obsidian': 'Obsidian Emerald',
    '_title': 'QuillMD — One window. Every .md file.',
    '_desc': 'QuillMD: a free Typora alternative with tabs and a file-tree workspace. Open source, for Windows, macOS, Linux and Android.',
  },
}

const LANG_KEY = 'horsemd.site.lang'
let lang = localStorage.getItem(LANG_KEY)
  || (navigator.language && navigator.language.toLowerCase().startsWith('zh') ? 'zh' : 'en')

function applyLang() {
  const dict = I18N[lang]
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.dataset.i18n
    if (dict[key] != null) el.innerHTML = dict[key]
  })
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en'
  document.title = dict['_title']
  const meta = document.querySelector('meta[name="description"]')
  if (meta) meta.content = dict['_desc']
  document.getElementById('langToggle').textContent = lang === 'zh' ? 'EN' : '中文'
  localStorage.setItem(LANG_KEY, lang)
}
document.getElementById('langToggle').addEventListener('click', () => {
  lang = lang === 'zh' ? 'en' : 'zh'
  applyLang()
})
applyLang()

/* ── 淡入 ─────────────────────────────────────────────────── */
const io = new IntersectionObserver(entries => {
  entries.forEach(e => {
    if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target) }
  })
}, { threshold: 0.1, rootMargin: '0px 0px -6% 0px' })
const revealElements = [...document.querySelectorAll('.reveal')]
revealElements.forEach((el, i) => {
  el.style.transitionDelay = `${(i % 3) * 80}ms`
  io.observe(el)
})

// IntersectionObserver can be delayed in background tabs and while lazy images
// change the mobile layout. Never leave content hidden after the user passes it.
function revealInOrAboveViewport() {
  for (const el of revealElements) {
    if (el.classList.contains('in')) continue
    const rect = el.getBoundingClientRect()
    if (rect.top <= window.innerHeight * 0.94) {
      el.classList.add('in')
      io.unobserve(el)
    }
  }
}
window.addEventListener('scroll', revealInOrAboveViewport, { passive: true })
window.addEventListener('resize', revealInOrAboveViewport)
requestAnimationFrame(revealInOrAboveViewport)

requestAnimationFrame(() => {
  document.querySelectorAll('.split-line').forEach((el, i) => {
    setTimeout(() => el.classList.add('in'), 120 + i * 180)
  })
})

/* ── 主题画廊：双图交叉淡入 ───────────────────────────────── */
const imgA = document.getElementById('themeImgA')
const imgB = document.getElementById('themeImgB')
let frontIsA = true
document.querySelectorAll('.swatch').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.swatch').forEach(b => b.classList.remove('active'))
    btn.classList.add('active')
    const back = frontIsA ? imgB : imgA
    const front = frontIsA ? imgA : imgB
    const swap = () => {
      back.classList.add('on')
      front.classList.remove('on')
      frontIsA = !frontIsA
    }
    back.src = `./assets/${btn.dataset.img}`
    if (back.complete) swap()
    else back.onload = swap
  })
})

/* ── 按访客系统突出对应平台的下载卡 ──────────────────────── */
// 当前系统的卡置顶强调，其它平台降为次要。
const ua = navigator.userAgent
let primaryOs = 'windows'
if (/Macintosh|Mac OS X/i.test(ua)) primaryOs = 'macos'
else if (/Android/i.test(ua)) primaryOs = 'android'
else if (/Linux/i.test(ua)) primaryOs = 'linux'
const OS_OF = { dlWin: 'windows', dlMac: 'macos', dlAndroid: 'android', dlLinux: 'linux' }
for (const [id, os] of Object.entries(OS_OF)) {
  document.getElementById(id).classList.add(os === primaryOs ? 'dl-primary' : 'dl-secondary')
}

/* ── Standalone build: release downloads ──────────────────────────── */
// GitHub is the build source; CNB mirrors the same release assets for
// users who cannot reach GitHub directly.
const DOWNLOAD_NOTE = '请从 QuillMD Releases 下载'
for (const id of ['dlWin', 'dlMac', 'dlAndroid', 'dlLinux', 'dlArch']) {
  const el = document.getElementById(id)
  if (el) el.title = DOWNLOAD_NOTE
}
