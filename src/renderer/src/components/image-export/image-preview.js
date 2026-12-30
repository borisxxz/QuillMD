import './image-preview.css'
import { imageLayoutWidth } from '../../../../shared/export/image-export-plan.js'

const copy = {
  title: ['Export image', '导出图片'], source: ['Go to source', '定位原文档'],
  options: ['PNG settings', 'PNG 设置'], theme: ['Theme', '主题'], width: ['Page width', '页面宽度'],
  scale: ['Resolution', '清晰度'], font: ['Font size', '字号'], height: ['Line height', '行高'],
  includeTitle: ['Include document title', '显示文档标题'], includeToc: ['Add contents at top', '在顶部添加目录'],
  toc: ['Contents', '目录'], preview: ['Preview', '预览'], cancel: ['Cancel', '取消'], close: ['Close', '关闭'],
  save: ['Save PNG…', '保存 PNG…'], stop: ['Stop export', '停止导出'],
  keep: ['Keep original snapshot', '继续使用原快照'],
  conflict: ['This preview still shows {old}. The request for {next} did not replace it. Close this window and export again to update.',
    '当前预览仍是“{old}”的原快照。新请求“{next}”未替换它。要更新内容，请关闭此窗口后重新导出。'],
  different: ['Different documents.', '两个请求来自不同文档。'],
  unsaved: ['Unsaved tab {n}', '未保存的标签 {n}'],
  note: ['This snapshot stays fixed. Long images split into numbered PNGs when needed.',
    '预览保留打开时的文档内容。长图超出限制时会自动分片并编号。'],
  loading: ['Preparing preview…', '正在准备预览…'], saving: ['Creating PNG…', '正在生成 PNG…'],
  finishing: ['PNG saved. Cleaning up temporary files…', 'PNG 已写入，正在清理临时文件…'],
  canceled: ['Export canceled.', '已取消导出。'],
  ready: ['Ready to save. Existing files will be preserved.', '可保存，已有文件不会被覆盖。'],
  skipped: ['Skipped {n} unavailable or external images.', '已跳过 {n} 张不可用或外部图片。'],
  saved: ['Saved {n} PNG(s) · {file} · {size}', '已保存 {n} 张 PNG · {file} · {size}'],
  exists: ['File already exists. Choose a different name.', '文件已存在，请换一个名称。'],
  filename: ['Choose a local file with a .png extension.', '请选择扩展名为 .png 的本地文件。'],
  size: ['The image is too large. Reduce the resolution or page width.', '图片过大，请降低清晰度或减小页面宽度。'],
  failed: ['Could not save. Check the destination and try again.', '无法保存，请检查目标目录后重试。'],
  expired: ['The preview expired. Close this window and export again.', '预览已过期，请关闭窗口后重新导出。'],
  invalid: ['Preview unavailable. Close this window and retry from the original document.', '预览失败，请关闭窗口并从原文档重试。'],
  clean: ['Clean', '简洁'], paper: ['Paper', '纸张'], reading: ['Reading', '阅读'], night: ['Night', '夜间'],
  compact: ['Compact', '紧凑'], standard: ['Standard', '标准'], wide: ['Wide', '宽版']
}

const api = window.imagePreview
const el = (id) => document.getElementById('image-' + id)
const root = document.querySelector('main')
let info
let conflict = null
let token = null
let revision = 0
let timer = null
let width = 0
let lang = navigator.language.startsWith('zh') ? 1 : 0
const t = (key, vars = {}) => (copy[key] || copy.failed)[lang].replace(/\{(\w+)\}/g, (_, k) => vars[k])
const describe = (item) => item.path || item.title + ' · ' + t('unsaved', { n: item.tab })
const select = (key, options, value) => {
  for (const [id, text] of options) el(key).add(new Option(text, id))
  el(key).value = value
}

function syncButtons() {
  const state = root.dataset.state
  el('save').disabled = !!conflict || !token || state !== 'ready'
  el('options').disabled = state === 'saving' || state === 'finishing' || !!conflict
  el('cancel').disabled = state === 'finishing'
  el('cancel').textContent = t(state === 'saving' ? 'stop' : state === 'saved' || conflict ? 'close' : 'cancel')
  el('source-focus').disabled = state === 'saving'
}

function status(state, message, error = false) {
  root.dataset.state = state
  el('status').textContent = message
  el('status').dataset.error = String(error)
  syncButtons()
}

function showConflict(next) {
  conflict = next
  if (!info) return
  el('conflict').hidden = !next
  if (next) {
    const warning = t('conflict', { old: describe(info), next: describe(next) })
    el('conflict').querySelector('span').textContent = next.same ? warning : t('different') + ' ' + warning
    el('keep').focus()
  }
  syncButtons()
}

function fit() {
  const holder = el('frame')
  const frame = holder.firstElementChild
  if (!frame || !width) return
  const ratio = Math.min(1, holder.clientWidth / width)
  if (!ratio) return
  frame.style.width = width + 'px'
  frame.style.height = Math.floor(holder.clientHeight / ratio) + 'px'
  frame.style.transform = `scale(${ratio})`
}

function readOptions() {
  const options = {
    theme: el('theme').value, contentWidth: el('width').value,
    scale: Number(el('scale').value), fontSizePx: Number(el('font').value),
    lineHeight: Number(el('line-height').value), includeDocumentTitle: el('title').checked,
    includeToc: el('toc').checked, tocTitle: t('toc')
  }
  document.querySelector('output[for="image-font"]').value = options.fontSizePx + ' px'
  document.querySelector('output[for="image-line-height"]').value = options.lineHeight.toFixed(1)
  return options
}

function update() {
  const tick = ++revision
  const options = readOptions()
  token = null
  status('loading', t('loading'))
  clearTimeout(timer)
  timer = setTimeout(async () => {
    try {
      const draft = await api.render(options)
      if (tick !== revision) return
      if (!draft?.ok) throw new Error()
      const frame = document.createElement('iframe')
      frame.id = 'image-preview'
      frame.title = t('preview')
      frame.setAttribute('sandbox', '')
      frame.referrerPolicy = 'no-referrer'
      width = imageLayoutWidth(options)
      frame.addEventListener('load', () => {
        if (tick !== revision) return
        token = draft.token
        el('dimensions').textContent = `PNG · ${width * options.scale} px · ${options.scale}×`
        status('ready', draft.skipped ? t('skipped', { n: draft.skipped }) : t('ready'))
      }, { once: true })
      frame.srcdoc = draft.html
      el('frame').replaceChildren(frame)
      fit()
    } catch {
      if (tick === revision) status('error', t('invalid'), true)
    }
  }, 120)
}

async function save() {
  if (el('save').disabled) return
  status('saving', t('saving'))
  const result = await api.save(token).catch(() => null)
  if (result?.canceled) status('ready', t('canceled'))
  else if (!result?.ok) status('ready', t(result?.code || 'failed'), true)
  else status('saved', t('saved', { n: result.count, file: result.file, size: `${result.width} × ${result.height} px` }))
}

async function init() {
  const unsubscribe = api.onConflict(showConflict)
  const unsubscribeCommit = api.onCommitted(() => status('finishing', t('finishing')))
  const observer = new ResizeObserver(fit)
  window.addEventListener('pagehide', () => {
    revision++
    clearTimeout(timer)
    observer.disconnect()
    unsubscribe()
    unsubscribeCommit()
  }, { once: true })
  info = await api.info()
  if (!info) throw new Error()
  lang = info.lang === 'zh' ? 1 : 0
  document.documentElement.lang = lang ? 'zh-CN' : 'en'
  document.title = t('title') + ' · ' + info.title
  document.querySelectorAll('[data-text]').forEach((node) => { node.textContent = t(node.dataset.text) })
  el('source').textContent = describe(info)
  el('source').title = describe(info)
  select('theme', ['clean', 'paper', 'reading', 'night'].map((id) => [id, t(id)]), 'clean')
  select('width', [['compact', 680], ['standard', 820], ['wide', 1040]].map(([id, px]) => [id, `${t(id)} · ${px} px`]), 'standard')
  select('scale', [1, 2, 3].map((n) => [n, n + '×']), '2')
  el('options').addEventListener('input', update)
  el('save').addEventListener('click', save)
  el('cancel').addEventListener('click', () => api.cancel())
  el('source-focus').addEventListener('click', () => api.focusSource())
  el('keep').addEventListener('click', async () => {
    const choice = conflict
    if (choice && await api.keep(choice.token) && choice === conflict) {
      showConflict(null)
      el('theme').focus()
    }
  })
  window.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault()
      save()
    }
  })
  observer.observe(el('frame'))
  showConflict(conflict || info.conflict)
  update()
}

init().catch(() => status('error', t('invalid'), true))
