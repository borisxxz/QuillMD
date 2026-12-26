---
title: 使用 Pandoc 导出
description: 安装并连接 Pandoc，将 Markdown 导出为 Word、LaTeX、EPUB 等格式。
---

# 使用 Pandoc 导出

<span class="version-badge">适用于 QuillMD v0.0.3</span>

QuillMD 不会在安装包中捆绑 Pandoc。你可以自行安装官方 Pandoc，然后由 QuillMD 调用本机工具完成格式转换。

## 安装和检测

1. 打开“设置 → 文件与图片 → 文档工具”，点击“安装指南”查看 [Pandoc 官方安装说明](https://pandoc.org/installing.html)。
2. Windows 用户可从 [Pandoc 官方发布页](https://github.com/jgm/pandoc/releases/latest)下载适合本机的 MSI 安装包。如果使用 Windows x64 便携版，请下载文件名以 `windows-x86_64.zip` 结尾的压缩包，完整解压到准备长期保留的文件夹。
3. 安装后回到 QuillMD，点击“重新检测”。使用便携版或未能自动检测时，点击“选择 Pandoc”，选中解压后的 `pandoc.exe`。macOS 和 Linux 用户选择 `pandoc` 可执行文件。
4. 确认页面显示“Pandoc 可用”，核对版本和路径。以后若移动了便携版文件夹，请重新选择程序。

程序路径保存在本机，转换过程直接调用本机的 Pandoc。

建议使用 Pandoc 2.11 或更新版本。更早的版本（例如 Ubuntu 22.04 自带的 2.9）也能导出，但无法识别 `$…$` 和 `$$…$$` 公式，公式会按原文写入文档；这时设置页和导出结果都会提示升级。

## 导出格式

在“文件 → 使用 Pandoc 导出”中选择：

- Word（`.docx`）
- EPUB（`.epub`）
- LaTeX（`.tex`）
- OpenDocument（`.odt`）
- Rich Text（`.rtf`）
- MediaWiki（`.wiki`，维基百科等 MediaWiki 站点使用的 wiki 语法）
- 纯文本（`.txt`）

也可以按 `Ctrl/Cmd+P` 打开命令面板并搜索对应格式。导出使用当前编辑状态；不必为了导出而先保存 Markdown。

还可以右键当前文档标签或工作区中的 Markdown 文件，打开“导出”子菜单，直接选择 Word、EPUB、LaTeX、OpenDocument、富文本或纯文本。子菜单靠近窗口边缘时会自动换向，支持方向键和 Enter 操作。

若当前文件已经保存在磁盘上，QuillMD 会把文件所在目录作为 Pandoc 的资源目录，使相对图片路径能够按原文档位置解析。转换完成后会弹出“导出完成”提示，显示文件名和所在文件夹：点“打开文件”（或直接按 Enter）用系统默认程序打开，点“在文件夹中显示”在文件管理器中定位它，点“关闭”或按 Esc 什么都不打开。如果电脑上没有能打开这种格式的程序，提示框会说明原因，可以改用“在文件夹中显示”。

保存对话框同样默认打开当前 Markdown 所在文件夹，并按文件记住用户另选的目录；不同文档之间不会串用保存位置。

保存时请保留所选格式的扩展名。例如导出 Word 请选用 `.docx`，不要选中正在编辑的源文档。转换会先写入临时文件，只有成功后才替换目标文件。请确保目标文件夹有足够的空间。

## 导出 Word 表格

QuillMD 使用标准 Markdown 管道表格（GFM）保存行列和文字。编辑器里的合并区域另存为 `quillmd-table` 注释。Pandoc 导出 Word 时会按原始网格生成表格，**不会把这条注释转换成 Word 的原生合并单元格**。例如，编辑时合并了两行两列，导出后仍会看到这四个单元格和各自的文字。

在 Windows x64 上使用 Pandoc 3.15 验证过普通表格、两块相邻的合并区域和一块完整的合并区域。三份示例均从包含中文和空格的路径导出，每份表格的四行四列都保留了原文，包括中文、数字和转义的竖线（`\|`）。

如果交付的是可编辑的 Word 文档，请先核对行列与文字，再按需要在 Word 中合并单元格。若重点是保留视觉布局，可先导出 PDF 并检查版面。请保留原始 Markdown，以便继续编辑表格。

## 使用边界

导出 Word、OpenDocument、EPUB、RTF 和 LaTeX 时，Mermaid 图表、```` ```svg ```` 代码块、单独成段的 `<svg>` 和本地 `.svg` 图片会先由 QuillMD 画成清晰的 PNG（2 倍分辨率，显示尺寸与原图一致），再交给 Pandoc，所以这些格式里看到的是图，不是源码，也不需要另外安装 `rsvg-convert`。Word、OpenDocument、EPUB、RTF 的图片直接嵌入文件；LaTeX 的图片保存在 `.tex` 旁边的 `<文件名>-figures` 文件夹里。如果已有同名文件夹，QuillMD 会为本次导出创建带后缀的新文件夹，保留原有内容。移动或分享 `.tex` 时，请一并带上对应的图片文件夹，保持相对路径不变。语法有误、画不出来的图表保留源码。MediaWiki 和纯文本是文字格式，保持原文。源文档本身不会被修改。

Pandoc 的输出规则和 QuillMD 富文本预览并不完全相同：自定义 CSS、部分 HTML 和特定 Markdown 扩展不一定能进入目标格式；RTF 不支持公式（按原文写入）；LaTeX 文件需要用 XeLaTeX 并设置中文字体才能编译中文。需要与 QuillMD 预览完全一致的版面时，优先使用 HTML 或 PDF 导出。QuillMD 会保留 Pandoc 的完整提示信息，不会把有警告的转换伪装成完全一致的导出。

QuillMD 只允许预设的目标格式，并以独立进程、固定参数和两分钟超时运行 Pandoc，不通过 shell 拼接命令。错误信息来自 Pandoc 本身，可据此检查语法、图片路径或安装环境。

::: info 移动端
Pandoc 是桌面命令行工具，因此该导出入口不在 iOS 和 Android 中显示。
:::
