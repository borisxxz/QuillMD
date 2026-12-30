# QuillMD

[English](./README.en.md) · **简体中文**

一款温暖、现代的 **Markdown 编辑器** —— 一个更顺手的 Typora 替代品，核心理念是
Typora 做反了的那件事：**每个文件都作为标签页在同一个窗口里打开**，而不是新开一个
程序。左侧文件树浏览整个文件夹，标签页之间随手切换，在干净的所见即所得编辑器里
书写。

![QuillMD —— 文件夹工作区、标签页与所见即所得实时渲染](./docs/screenshots/hero_light.png)

## 为什么是 QuillMD

大多数 Markdown 编辑器逼你二选一：要么漂亮的所见即所得，要么真正的多文件工作流。
QuillMD 两个都给你：一个**单窗口**装下整个文件夹的文件树、每个打开的文档都是一个
**标签页**，编辑器基于 Milkdown（ProseMirror）原地实时
预览。一套代码同时跑在 **Windows、macOS 和 Linux** 上，整个界面**中英文**实时可切。

## 功能

> 当前源码版本为 **v0.0.6**（见 [CHANGELOG](./CHANGELOG.md)）。安装包请以 [GitHub Releases](https://github.com/borisxxz/QuillMD/releases) 或 [CNB Releases](https://cnb.cool/boris007/QuillMD/-/releases) 为准。

**编辑 —— Typora 有的都有**

- 流畅的**所见即所得实时预览** —— 输入 Markdown，原地渲染
- 行首 `/` 斜杠菜单插入块；智能列表、选中工具条、链接悬浮提示；工具条可在设置中关闭，右键以紧凑子菜单保留格式、审阅和转换操作
- 表格（**单元格内可换行**、**单击单元格直接编辑**、按内容自适应列宽、超宽时按需横向滚动、按住列边界可实时调宽）、**带语法高亮的代码块（含行号，导出 PDF 也带行号）**、**LaTeX 数学公式**、**Mermaid 图表**、图片、任务列表、引用块
- **可配置图床** —— 粘贴 / 拖入 / 上传图片走你的上传命令（类 Typora），自动插入返回链接；**支持 PicGo 客户端**（填 `picgo` 即走其本地服务，和 Typora 一样）
- **源码模式**切换（`Ctrl/Cmd+/`）查看原始 Markdown —— 阅读时保留视口，编辑时保留可见光标；普通单换行可按原位置显示，表格、列表、代码块和大文档均有回归保护
- **原文保真保存** —— 富文本只写回实际修改的位置，不会擅自替换列表符号、增加空行、改写 CRLF/BOM 或规范化未触碰的 Markdown
- **文档位置记忆** —— 重开文档恢复到上次的光标与滚动位置，长文档不用重新滑回写作处（文件被外部修改时自动从头打开，不套用旧位置）
- **纯文本文件（`.txt`）用快速纯文本编辑器打开** —— 不走 Markdown 重排，大文件秒开
- 富文本复制（带内联样式）—— 粘到公众号 / 邮件 / Notion 也能保留格式
- **浏览器式 PDF 导出中心**（`Ctrl/Cmd+Shift+E`）—— 真实分页预览，可配置纸张、横纵向、边距、正文字号、整体缩放、目录页、书签、页眉页脚、页码和范围；公式、Mermaid、表格与图片按打印版排版，不带编辑器控件
- **HTML 导出中心** —— 四种阅读主题、四档内容宽度、字号、行高、文档标题和可点击目录均可实时预览，保存为安全的独立 HTML 文件
- **Pandoc 文档转换** —— 自动检测或手动选择本机 Pandoc，按需导出 Word、EPUB、LaTeX、OpenDocument、RTF、MediaWiki 和纯文本，不在安装包中强制捆绑第三方工具
- **Word 合并单元格** —— 使用 Pandoc 2.14 或更新版本可将表格合并区域导出为可编辑的 Word 单元格，按行保留各格文字。详见[导出说明](./guide/output/export-pandoc.md)。
- **图片题注与分页** —— 可单独编辑和保存图片题注。导出 Word 时保留已加载的本地排版图片、题注、单元格换行和手动分页符，无法嵌入图片时会提示检查。
- 相对路径图片按文件所在目录解析（仅显示用，不改动你的文件内容）
- **双击图片放大查看**（灯箱预览，点背景 / Esc 关闭；单击仍可选中图片、加说明）
- **原生 HTML 表格**（文档里直接写的 `<table>…</table>`）渲染成真正的表格，和 Typora 一样 —— 仅显示，源码原样保留
- **审阅标记**（CriticMarkup）—— 支持新增、删除、替换和评论标记，可逐项或一键接受/拒绝，源码始终可读

**超出 Typora**

- **标签页** —— 多文件同窗（`Ctrl/Cmd+Tab` 循环切换）；顶栏一个 `+` 快速新建文档；标签右键可复制路径 / 复制文件名 / 打开所在文件夹 / 关闭其他
- **分屏** —— 两个文档左右并排、都可编辑（标签右键"在右侧分屏打开"或顶栏分屏按钮，右上 ✕ 关闭）
- **源码 + 预览** —— 在富文本编辑区右键打开双栏，左侧编辑 Markdown、右侧实时查看只读渲染，滚动按当前章节联动
- **Word 级顶部格式化工具栏（`Aa`）** —— 兼容富文本与源码双模式，内置格式刷、清除格式、标题/字体/字号、下划线（`<u>`，`Ctrl/Cmd+U`）、8 色荧光笔、单层 `<span style>` 自动合并、段落对齐/首行缩进/按段行距与段前段后间距、8×8 可视化插表、分页符、实时 `[TOC]` 目录卡片、一键**宽屏铺满**、A4/Letter/B5 页面视图（含页眉/页脚/斜向水印）、cm/mm 可视化标尺与脚注管理抽屉
- **图片自由排版与缩放** —— 8 方向拖拽手柄（`Shift` 切换纵横比锁定）、像素宽高输入、左/中/右对齐与文字环绕、圆角/边框/阴影、题注 `<figure>` 及一键还原纯 Markdown
- **表格自适应与中间插删行列** —— 默认按内容自动适配列宽/行高；支持**左侧/顶部边缘 `+` 悬浮手柄**、悬浮工具栏（`+上行/+下行/删行/+左列/+右列/删列`）与单元格右键子菜单任意位置中间插删行列；支持拖拽列宽/行高、底纹、**斑马纹**、**全框线 / 学术三线表 / 无边框**、合并/拆分、`自适应` 与 `重置`（完整同步至 PDF/HTML 导出）
- **自定义页面宽度** —— 默认拓宽至 `1280px`（预设 `860 / 1280 / 1560 / 全宽`，滑块最高 `2000px`），工具栏支持一键 `铺满` 消除全屏留白
- **自定义文档 / 代码字体** —— 设置页分别选文档字体和代码字体；从系统已装字体里选（下拉 + 搜索 + 每字体实时预览），代码可用 Nerd Font 等
- **可组合自定义 CSS** —— 多个具名片段可单独启用、排序、重命名和删除；预览覆盖常见 Markdown 元素，桌面端可检查真实文档选择器
- **自定义主题** 支持主题目录和跟随系统明暗模式。桌面开发版可在「设置 → 外观」导入、切换和移除本地 CSS 主题。详见[主题说明](./guide/customization/themes.md)。
- **界面缩放（开发版）** 在桌面端按住 Ctrl 或 ⌘ 再按加号、减号或 0，调整或还原界面大小。正文仍可通过 Ctrl 加滚轮单独调整字号。详见[设置说明](./guide/customization/settings.md)。
- **独立设置窗口（桌面开发版）** 点击齿轮或按 `Ctrl/Cmd+,`，在文档旁调整排版、外观和快捷键。按住 Shift 点击齿轮仍可打开设置标签。
- **独立对照窗口（桌面开发版）** 右键标签选择「在对照窗口打开」，可以在另一块屏幕上查看修改前的文字。每个文档或草稿可开一个只读窗口，支持查找、排版与原文切换、刷新和返回原标签。详见[对照窗口说明](./guide/basics/tabs-and-split.md)。
- **图片导出预览（桌面开发版）** 打开独立窗口核对原文快照、选择图片尺寸并保存 PNG，长文可以分片。详见[图片导出说明](./guide/output/export-html.md)。
- **文字方向（开发版）** 可按文档选择自动、从左到右或从右到左，适用于混合中文、英文和阿拉伯文等内容的笔记。详见[编辑格式](./guide/editing/formatting.md)。
- **未保存草稿不丢** —— 新建但没保存的临时文档，关掉再开也还在
- **文件夹工作区** —— 文件树，原地新建 / 重命名 / 复制一份 / 删除 / 在访达中显示 / 导出 PDF，支持**拖拽移动**与展开全部 / 折叠全部；还可把外部文件夹直接拖入窗口加入工作区
- **云同步文件夹** —— 对明确选择的本地文件夹连接 WebDAV 或 S3 兼容存储；支持首次上传、下载、加入已有工作区、双向同步、预览和冲突保留，不会自动上传普通工作区
- **严格离线模式** —— 一键让应用完全断网：更新、云同步、图床、远程图片/媒体/iframe、导出抓图和外链打开全部停用，本地写作与离线导出继续可用
- **在同一窗口打开** —— 双击文件或把一个/多个外部文件拖入窗口 → 分别加入标签；对文件夹"用 QuillMD 打开"或直接拖入 → 作为工作区打开
- **命令面板**（`Ctrl/Cmd+P`）—— 模糊跳转到任意文件或命令
- **文档内查找**（`Ctrl/Cmd+F`）—— 在文档里高亮匹配并实时计数
- **大纲面板**（`Ctrl/Cmd+Shift+L`）—— 点标题即跳转、按层级展开/收起、同级章节拖拽重排；侧栏关闭时可使用右侧低干扰悬浮章节导航
- **自定义快捷键** —— 设置页录制、清空或恢复默认快捷键，并提供冲突提示；菜单和编辑器命令共用同一套有效配置
- **设置页**（左下角齿轮）—— “外观”集中主题、字体、字号/行距/段距/标题间距/页宽、可组合 CSS、表格和源码样式；“编辑器”只保留校对、换行显示与编辑行为
- **Mermaid 全屏灯箱** —— 点击流程图全屏查看，Ctrl+滚轮缩放 + 拖拽平移
- **标签拖拽排序** —— 按住标签拖到新位置，顺序持久化
- **源码↔富文本切换保持位置** —— 切换后仍在同一标题附近
- 实时字数 / 字符数与阅读时长
- 会话恢复 —— 重新打开你的文件夹和标签
- 文件树与打开的文件自动刷新 —— 监听外部改动；本地有未保存编辑时，外部保存会明确提示，不静默覆盖
- **主页按钮**（活动栏）—— 随时回到欢迎页（已打开的标签仍保持加载）
- **大文档加载骨架屏** —— 打开大文件不再是一段空白
- 关闭窗口 / 退出时提醒未保存（不只是关标签）
- **应用内更新** —— 有新版本时提示并展示更新内容，可检查、下载并重启安装；设置页也可手动检查更新
- **移动端只读模式** —— iOS / Android 顶部可锁定编辑，保留滚动、选择、复制和打开链接，避免阅读时误触改写

命令面板 —— 模糊跳转到任意文件或命令：

![命令面板](./docs/screenshots/command_palette.png)

## 主题

**8 套高对比度主题（4 浅 + 4 深）** —— 浅色：**暖纸琥珀**、**极简纯白**、**晴空青蓝**、**林间抹茶**；深色：**深夜暖炭**、**极夜靛蓝**、**午夜紫韵**、**黑曜翠绿**（自动迁移旧版莫兰迪主题 ID）——
`Ctrl/Cmd+Shift+T` 或状态栏三色预览选择器切换。

| 暖纸琥珀（浅） | 极简纯白（浅） | 晴空青蓝（浅） | 林间抹茶（浅） |
| :---: | :---: | :---: | :---: |
| ![暖纸琥珀](./docs/screenshots/hero_light.png) | ![极简纯白](./docs/screenshots/theme_pure.png) | ![晴空青蓝](./docs/screenshots/theme_azure.png) | ![林间抹茶](./docs/screenshots/theme_matcha.png) |
| **深夜暖炭（深）** | **极夜靛蓝（深）** | **午夜紫韵（深）** | **黑曜翠绿（深）** |
| ![深夜暖炭](./docs/screenshots/theme_dark.png) | ![极夜靛蓝](./docs/screenshots/theme_nord.png) | ![午夜紫韵](./docs/screenshots/theme_violet.png) | ![黑曜翠绿](./docs/screenshots/theme_obsidian.png) |

## 快捷键

大部分应用快捷键可在 **设置 → 键盘快捷键** 中自定义。支持录制组合键、清空、单项恢复默认、全部恢复默认和冲突提示；加粗、斜体、高亮等编辑器原生命令当前保持固定。

| 操作               | 快捷键                        |
| ------------------ | ----------------------------- |
| 新建文件           | `Ctrl/Cmd+N`                  |
| 打开文件           | `Ctrl/Cmd+O`                  |
| 打开文件夹         | `Ctrl/Cmd+Shift+O`            |
| 保存 / 另存为      | `Ctrl/Cmd+S` / `…+Shift+S`    |
| 导出为 PDF         | `Ctrl/Cmd+Shift+E`            |
| 导出为 HTML        | 可在设置中自定义              |
| 关闭标签           | `Ctrl/Cmd+W`                  |
| 命令面板           | `Ctrl/Cmd+P`                  |
| 文档内查找         | `Ctrl/Cmd+F`                  |
| 加粗               | `Ctrl/Cmd+B`                  |
| 切换侧边栏         | `Ctrl/Cmd+Shift+B`            |
| 切换大纲           | `Ctrl/Cmd+Shift+L`            |
| 切换源码模式       | `Ctrl/Cmd+/`                  |
| 切换主题           | `Ctrl/Cmd+Shift+T`            |
| 循环标签           | `Ctrl+Tab` / `Ctrl+Shift+Tab` |

## 安装

去 [GitHub Releases](https://github.com/borisxxz/QuillMD/releases) 或 [CNB Releases](https://cnb.cool/boris007/QuillMD/-/releases) 下载最新版安装包。

> ℹ️ 安装包目前**没有花钱买签名**，所以 Windows / macOS 第一次打开都会拦一下——**不是病毒、不是真的损坏**，按下面步骤放行即可。代码完全开源，可自行查看 / 构建。

### 🍎 macOS 安装（新手请按这个来）

1. 确认你的芯片：左上角 **苹果菜单 →「关于本机」**：
   - 看到 **「Apple M1 / M2 / M3…」**（Apple Silicon）→ 下载 **`QuillMD-x.x.x-arm64.dmg`**。
   - 看到 **「Intel」** → 下载 **`QuillMD-x.x.x.dmg`**（不带 `-arm64` 后缀的那个）。
2. 双击下载好的 `.dmg`，把里面的 **QuillMD 图标拖到「应用程序」文件夹**。
3. **第一次打开**（重要）：直接双击通常会提示 **「已损坏，无法打开」或「无法验证开发者」**——这是因为没签名，正常现象。任选一种方法放行：

   - **方法 A（最简单，推荐）**：打开「访达 →『应用程序』」，找到 QuillMD，**按住 Control 键点它（或右键）→ 选「打开」**，在弹窗里再点一次 **「打开」**。之后就能像普通软件一样双击使用了。
   - **方法 B（如果方法 A 仍提示「已损坏」）**：打开「**终端**」（在「启动台 → 其他 → 终端」，或 Spotlight 搜 `终端`），把下面这行**整段复制粘贴进去、按回车**：

     ```bash
     xattr -cr /Applications/QuillMD.app
     ```

     然后再回到「应用程序」双击 QuillMD 即可正常打开。

> 这一步**每台电脑只需做一次**，以后更新版本一般也不用再弄。

### 🪟 Windows 安装

1. 下载 **`QuillMD-Setup-x.x.x.exe`**，双击运行。
2. 若弹出蓝色的 **SmartScreen**「Windows 已保护你的电脑」，点 **「更多信息」→「仍要运行」**。
3. 按提示安装（可以自己选安装目录），完成后从开始菜单或桌面打开。

> 签名与公证在计划中 —— 见 [CHANGELOG](./CHANGELOG.md)。

### 🐧 Linux 安装

1. 下载 **`quillmd_x.x.x_amd64.deb`**（Ubuntu / Debian 系，x64）。
2. 双击用软件中心安装，或在终端运行：
   ```bash
   sudo dpkg -i quillmd_x.x.x_amd64.deb
   sudo apt-get install -f   # 自动补齐依赖
   ```
3. 从应用菜单启动。需要从终端启动时运行 `quillmd`。

**Arch Linux / Manjaro**：下载 **`quillmd-x.x.x-x86_64.pkg.tar.xz`**，运行 `sudo pacman -U ./quillmd-x.x.x-x86_64.pkg.tar.xz`（自动安装依赖）。

> 目前提供 **.deb（amd64）** 和 **Arch 包（x86_64）**；其他发行版（Fedora 等）可从源码构建（见下方「从源码构建」）。运行依赖：libgtk-3-0、libnotify4、libnss3、libxss1、libxtst6、xdg-utils、libatspi2.0-0、libuuid1、libsecret-1-0。

## 开发

```bash
npm install        # 若 Electron 二进制下载被墙，先设镜像：
                   #   ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
npm run dev        # 热重载开发模式
npm run build      # 构建 main + preload + renderer 到 out/
npm start          # 运行构建产物
npm run dist       # 按当前系统出包（Windows NSIS / macOS dmg+zip / Linux deb + Arch pacman）
```

用 AI 助手在本仓库里干活？先读 [docs/ai-handoff.md](./docs/ai-handoff.md)，再看 [AGENTS.md](./AGENTS.md) 和 [CLAUDE.md](./CLAUDE.md)。

## 技术栈

Electron + Vite + React 外壳，编辑器引擎用 **Milkdown Crepe**（基于 ProseMirror）。
外壳（标签页、文件树、命令面板、大纲、主题、多语言）全部自研。架构、功能实现、
踩坑与决策记录见 [`docs/`](./docs/README.md)。

## 文档

- QuillMD 使用教程（请在自有仓库/站点配置发布与反馈地址） —— 安装、功能介绍、详细操作与常见问题
- [SOP.md](./SOP.md) —— Windows 安装 / 更新 / 发布故障排查 SOP
- [docs/ai-handoff.md](./docs/ai-handoff.md) —— 新 AI / 新开发者接手手册
- [ROADMAP.md](./ROADMAP.md) —— 已完成 / 近期计划 / 远期(含安卓、iOS 移动端)
- [docs/architecture.md](./docs/architecture.md) —— 技术栈、进程模型、目录结构、数据流
- [docs/features.md](./docs/features.md) —— 每个功能的用法与实现（对应到文件）
- [docs/implementation-notes.md](./docs/implementation-notes.md) —— 关键 bug 的根因与修法、设计决策
- [docs/development.md](./docs/development.md) —— 开发、构建、Windows/macOS/Linux 打包、CDP 自动化测试
- [docs/user-guide-maintenance.md](./docs/user-guide-maintenance.md) —— 教程站内容、截图和版本维护规范
- [docs/user-guide-feature-coverage.md](./docs/user-guide-feature-coverage.md) —— 用户可见功能、代码所有者、教程页面与发布前核对矩阵

## 贡献

本项目独立维护；问题反馈与贡献方式请在自有仓库中配置。安全事项请私下联系维护者。

## 致谢

QuillMD 独立维护，包含来自 杨庭毅 的 HorseMD（MIT）的代码；原作者版权与许可信息见 [LICENSE](./LICENSE)。

## 许可证

[MIT](./LICENSE) © QuillMD contributors
