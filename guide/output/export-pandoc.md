---
title: 使用 Pandoc 导出
description: 安装并连接 Pandoc，将 Markdown 导出为 Word、LaTeX、EPUB 等格式。
---

# 使用 Pandoc 导出

<span class="version-badge">适用于 QuillMD v0.0.5</span>

QuillMD 不会在安装包中捆绑 Pandoc。你可以自行安装官方 Pandoc，然后由 QuillMD 调用本机工具完成格式转换。

## 安装和检测

1. 打开“设置 → 文件与图片 → 文档工具”，点击“安装指南”查看 [Pandoc 官方安装说明](https://pandoc.org/installing.html)。
2. Windows 用户可从 [Pandoc 官方发布页](https://github.com/jgm/pandoc/releases/latest)下载适合本机的 MSI 安装包。如果使用 Windows x64 便携版，请下载文件名以 `windows-x86_64.zip` 结尾的压缩包，完整解压到准备长期保留的文件夹。
3. 安装后回到 QuillMD，点击“重新检测”。使用便携版或未能自动检测时，点击“选择 Pandoc”，选中解压后的 `pandoc.exe`。macOS 和 Linux 用户选择 `pandoc` 可执行文件。
4. 确认页面显示“Pandoc 可用”，核对版本和路径。以后若移动了便携版文件夹，请重新选择程序。

程序路径保存在本机，转换过程直接调用本机的 Pandoc。

建议使用 [Pandoc 2.14](https://pandoc.org/releases.html#pandoc-2.14-2021-05-28) 或更新版本，以便将合并单元格导出到 Word。低于 2.11 的版本还无法识别 `$…$` 和 `$$…$$` 公式，公式会按原文写入文档。设置页和导出结果会提示升级。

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

从 QuillMD v0.0.5 起，选择“文件 → 使用 Pandoc 导出 → Word”时，表头的横向合并和正文的横向、纵向或矩形合并会成为 **Word 中可编辑的合并单元格**。两块相邻的区域分别保留。

合并区域内的内容按从左到右、从上到下的顺序分段排列。例如，第一行是“001”和“铝合金”，第二行是“002”和“铜片”。合并这四格后，Word 中的同一格会依次显示这四段内容，**包括编辑器里暂时隐藏的文字**。分享前请检查这些文字是否都需要保留。

如需拆分后恢复每格原文，请保留源 Markdown，在 QuillMD 中拆分后重新导出。Word 自身的“拆分单元格”不会自动把各段文字分回原来的位置。导出不会改写源文件中的表格和 `quillmd-table` 注释。

如果导出完成后提示“部分表格按原始网格导出”，先核对 Pandoc 版本，再检查合并范围是否重叠、越界或跨越表头与正文。任一区域无效时，该表会保留原始网格。文档太大、中间转换结果超过 8 MiB 或转换器无法处理合并时，也会尝试按普通表格导出。普通表格不需要添加任何注释。

已用 Windows x64 和 Pandoc 3.15 验证中文路径、相邻合并、整块合并、表头和异常回退。表格的底纹、边框、列宽等样式仍取决于 Word 和 Pandoc 的排版规则。

## 使用边界

导出 Word、OpenDocument、EPUB、RTF 和 LaTeX 时，Mermaid 图表、```` ```svg ```` 代码块、单独成段的 `<svg>` 和本地 `.svg` 图片会先由 QuillMD 画成清晰的 PNG（2 倍分辨率，显示尺寸与原图一致），再交给 Pandoc，所以这些格式里看到的是图，不是源码，也不需要另外安装 `rsvg-convert`。Word、OpenDocument、EPUB、RTF 的图片直接嵌入文件；LaTeX 的图片保存在 `.tex` 旁边的 `<文件名>-figures` 文件夹里。如果已有同名文件夹，QuillMD 会为本次导出创建带后缀的新文件夹，保留原有内容。移动或分享 `.tex` 时，请一并带上对应的图片文件夹，保持相对路径不变。语法有误、画不出来的图表保留源码。MediaWiki 和纯文本是文字格式，保持原文。源文档本身不会被修改。

Pandoc 的输出规则和 QuillMD 富文本预览并不完全相同：自定义 CSS、部分 HTML 和特定 Markdown 扩展不一定能进入目标格式；RTF 不支持公式（按原文写入）；LaTeX 文件需要用 XeLaTeX 并设置中文字体才能编译中文。需要与 QuillMD 预览完全一致的版面时，优先使用 HTML 或 PDF 导出。QuillMD 会保留 Pandoc 的完整提示信息，不会把有警告的转换伪装成完全一致的导出。

QuillMD 只允许预设的目标格式，并以独立进程、固定参数和两分钟超时运行 Pandoc，不通过 shell 拼接命令。错误信息来自 Pandoc 本身，可据此检查语法、图片路径或安装环境。

::: info 移动端
Pandoc 是桌面命令行工具，因此该导出入口不在 iOS 和 Android 中显示。
:::
