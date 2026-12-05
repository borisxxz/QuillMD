// First-run onboarding document, shown as the first tab after install.
// Localized. Built around a clear H1→H2→H3 heading hierarchy so the Outline
// panel (the "导航条") demonstrates itself: open the doc, toggle the outline,
// and the whole structure is right there, click-to-jump, cursor-following.

const EN = `# Welcome to QuillMD 🪶

**QuillMD** is a warm, modern **Markdown editor** — a Typora alternative built
around one idea: *every file opens as a tab in the same window*, not a new app
instance. Browse a whole folder in the sidebar, flip between files in tabs, and
write in a clean WYSIWYG editor.

> This page is a quick tour. Edit it, or close the tab — you won't see it again
> on the next launch.

## The Outline panel

This document is written with a clear heading hierarchy so you can see the
**Outline** (the navigation bar) in action. Toggle it on the left and the whole
document's structure appears as a tree you can click.

### How to open it

- Click the **outline icon** in the left activity bar, or
- Press \`Ctrl+Shift+B\` to toggle the sidebar, then switch to the outline tab, or
- Press \`Ctrl+Shift+L\` to jump straight to the outline.

### What it does

- **Click any heading** to jump to it instantly.
- The current heading **highlights live as you scroll or move the caret** — the
  outline always knows where you are.
- On a long document, the outline keeps the active entry comfortably centered.

## Rich text, live as you type

A taste of what renders in place.

### Code, diagrams, math

\`\`\`python
def fibonacci(n):
    seq = [0, 1]
    while len(seq) < n:
        seq.append(seq[-1] + seq[-2])
    return seq[:n]
\`\`\`

Mermaid diagrams render under the source — *Edit code* to tweak, *Hide code* to
view only the picture:

\`\`\`mermaid
flowchart LR
    A[Idea] --> B[Draft]
    B --> C{Good?}
    C -- yes --> D[Publish]
\`\`\`

Math via LaTeX: $E = mc^2$, or a display block:

$$\\int_{0}^{\\infty} e^{-x^2}\\,dx = \\frac{\\sqrt{\\pi}}{2}$$

### Highlights, tables, review marks

Wrap text in \`==\` to mark it: ==important== and ==worth a second look==. Select
text and open the **8-color highlighter** in the top Word toolbar (\`Aa\`) or the
selection bar. You can also combine underline (\`Ctrl/Cmd+U\`), text color, font
family, font size, and **Format Painter** without nested \`<span>\` clutter.

| Feature | Try it |
| --- | --- |
| Auto-fit tables | Single-click any cell to edit; hover left/top outer edges to middle-insert rows/cols |
| Table styles | Toggle zebra striping, full grid / academic three-line / borderless, shading & merge |
| Images | Click any image for 8-handle resize (\`Shift\` aspect lock), alignment, wrap & captions |
| Task lists | - [ ] click me |

Review marks annotate a draft while keeping the source readable:

- Addition: {++new text++}
- Substitution: {~~old word~>new word~~}

## Everyday essentials

- **Word formatting toolbar (\`Aa\`)** — works in both Rich and Source mode; includes per-paragraph alignment, first-line indent, line height / paragraph spacing (\`↕▾\`), \`[TOC]\`, page break, A4/Letter/B5 **Page View** with header/footer/watermark, **Ruler**, and **Footnotes** drawer
- **Wide screen & Full width** — defaults to \`1280px\` with a 1-click **Full** toggle in the toolbar
- **Tabs & Split view** — many files in one window (\`Ctrl+Tab\` to cycle)
- **Folder workspace** — file tree on the left; create / rename / delete / drag to move in place
- **Command palette** (\`Ctrl+P\`) — fuzzy-jump to any file or command
- **PDF & HTML Export Studio** (\`Ctrl+Shift+E\`) — live paginated preview synced with headers, footers, watermark, table styles & highlights
- **Find & replace** — \`Ctrl+F\` in the document
- **8 high-contrast themes (4 light + 4 dark)** — Warm Amber, Pure Studio, Coastal Azure, Botanical Jade, Warm Espresso, Arctic Indigo, Midnight Violet, and Obsidian Emerald (\`Ctrl+Shift+T\`)

### Keyboard shortcuts

| Action | Shortcut |
| --- | --- |
| New / Open / Save | \`Ctrl+N\` / \`Ctrl+O\` / \`Ctrl+S\` |
| Command palette | \`Ctrl+P\` |
| Find | \`Ctrl+F\` |
| Sidebar / Outline | \`Ctrl+Shift+B\` / \`Ctrl+Shift+L\` |
| Source mode | \`Ctrl+/\` |
| Headings | \`Ctrl+1\`…\`Ctrl+6\` (\`Ctrl+0\` → text) |
| Cycle theme | \`Ctrl+Shift+T\` |

Happy writing! ✨
`

const ZH = `# 欢迎使用 QuillMD 🪶

**QuillMD** 是一款温暖、现代的 **Markdown 编辑器** —— Typora 的替代品。核心理念
只有一个：*每个文件都在同一个窗口里作为标签页打开*，而不是新开一个程序。在侧边栏
浏览整个文件夹，用标签页切换文件，在干净的所见即所得编辑器里写作。

> 这一页是一份快速导览。你可以编辑它，或者直接关掉 —— 下次启动不会再出现。

## 大纲面板（导航条）

这篇文档特意用了清晰的标题层级（一级、二级、三级），好让你直接看到 **大纲面板**
的效果：打开左侧的大纲，整篇文档的结构就以树状呈现，一目了然。

### 如何打开大纲

- 点左侧活动栏的 **大纲图标**，或
- 按 \`Ctrl+Shift+B\` 打开侧边栏，再切到「大纲」标签，或
- 直接按 \`Ctrl+Shift+L\` 跳到大纲。

### 大纲能做什么

- **点击任意标题**，瞬间跳到该位置。
- 滚动或移动光标时，当前所在标题会**实时高亮** —— 大纲始终知道你在哪。
- 文档很长时，大纲会让当前条目舒服地停在面板中部。

## 富文本，边写边渲染

下面这些都是在原地实时渲染的效果。

### 代码、图表、公式

\`\`\`python
def fibonacci(n):
    seq = [0, 1]
    while len(seq) < n:
        seq.append(seq[-1] + seq[-2])
    return seq[:n]
\`\`\`

Mermaid 图表在源码下方实时渲染 —— 点「编辑代码」可改，点「隐藏代码」只看图：

\`\`\`mermaid
flowchart LR
    A[想法] --> B[草稿]
    B --> C{满意?}
    C -- 是 --> D[发布]
\`\`\`

数学公式用 LaTeX 写：质能方程 $E = mc^2$，或块级公式：

$$\\int_{0}^{\\infty} e^{-x^2}\\,dx = \\frac{\\sqrt{\\pi}}{2}$$

### 高亮、表格、图片与审阅标记

用 \`==\` 包住文字即可高亮：这是==重点内容==，==值得再看一眼==。点击顶栏 **\`Aa\`** 展开
顶部 Word 格式化工具栏，可使用 **8 色荧光笔**、下划线（\`Ctrl/Cmd+U\`）、文字颜色、字体字号
（自动合并为单层 \`<span style>\`）以及 **格式刷**（单击刷一次，双击锁定连续刷）。

| 功能 | 试试看 |
| --- | --- |
| 自适应表格 | 单击任意单元格即可编辑；悬停表格左侧/顶部外缘可出现 \`+\` 中间插行/插列 |
| 表格样式 | 支持拖拽调宽高、底纹、斑马纹、全框线 / 学术三线表 / 无边框、合并拆分与 \`自适应\` |
| 图片排版 | 单击图片出现 8 方向缩放手柄（\`Shift\` 切换比例锁定）、对齐/文字环绕与题注 |
| 任务清单 | - [ ] 点我 |

审阅标记能在草稿上批注，同时保持源码可读：

- 新增：{++新增的文字++}
- 替换：{~~旧词~>新词~~}

## 日常要点

- **Word 级页面排版** —— 顶部工具栏支持按段对齐/缩进/行距段距（\`↕▾\`）、动态 \`[TOC]\` 目录、分页符、A4/Letter/B5 **页面视图**（含页眉/页脚/斜向水印）、可视化 **标尺** 与 **脚注** 抽屉
- **宽屏与一键铺满** —— 默认正文宽度 \`1280px\`，工具栏点击 **\`铺满\`** 消除全屏左右留白
- **标签页与分屏** —— 多个文件在同一窗口打开（\`Ctrl+Tab\` 循环切换）
- **文件夹工作区** —— 左侧文件树，可原地新建 / 重命名 / 删除 / 拖拽移动
- **命令面板**（\`Ctrl+P\`）—— 模糊跳转到任意文件或命令
- **PDF / HTML 导出中心**（\`Ctrl+Shift+E\`）—— 真实分页预览，完整保留水印、页眉页脚、表格样式与荧光笔高亮
- **查找替换** —— 文档内 \`Ctrl+F\`（支持正则、全字、选区内替换）
- **8 套高对比度主题（4 浅 + 4 深）** —— 暖纸琥珀、极简纯白、晴空青蓝、林间抹茶、深夜暖炭、极夜靛蓝、午夜紫韵、黑曜翠绿（\`Ctrl+Shift+T\` 切换）

### 快捷键

| 操作 | 快捷键 |
| --- | --- |
| 新建 / 打开 / 保存 | \`Ctrl+N\` / \`Ctrl+O\` / \`Ctrl+S\` |
| 命令面板 | \`Ctrl+P\` |
| 查找 | \`Ctrl+F\` |
| 侧边栏 / 大纲 | \`Ctrl+Shift+B\` / \`Ctrl+Shift+L\` |
| 源码模式 | \`Ctrl+/\` |
| 标题层级 | \`Ctrl+1\`…\`Ctrl+6\`（\`Ctrl+0\` 转正文） |
| 切换主题 | \`Ctrl+Shift+T\` |

祝写作愉快！✨
`

export function welcomeDoc(lang) {
  return {
    title: lang === 'zh' ? '欢迎使用 QuillMD.md' : 'Welcome to QuillMD.md',
    content: lang === 'zh' ? ZH : EN
  }
}
