# QuillMD 路线图 / Roadmap

> 这里记录 QuillMD 的产品方向与大致优先级，具体顺序会根据稳定性、用户反馈和维护成本调整。
> 想法与问题请提交到 [GitHub Issues](https://github.com/borisxxz/QuillMD/issues)。

## 当前阶段

QuillMD 已具备 Windows、macOS、Android 和 iOS 共用的 Markdown 编辑器内核。当前重点是：

- 保持富文本、源码、大纲、查找和 Review 等核心编辑链路稳定。
- 完善多文件、多根工作区和大文档体验。
- 新功能继续使用聚焦模块，不把逻辑重新堆回 `App.jsx` 或 `Editor.jsx`。
- 桌面与移动端共用 renderer；平台专属能力通过 `window.api.capabilities` 隔离。

## QuillMD 独立版本

### v0.0.6 已发布（2026-12-28）

[GitHub](https://github.com/borisxxz/QuillMD/releases/tag/v0.0.6) 和 [CNB](https://cnb.cool/boris007/QuillMD/-/releases) 的 `v0.0.6` 标签均指向 `c2f6641`。发布后从两站各回读 16 项附件，文件名、大小和 SHA-256 逐项一致。三份更新清单覆盖的 7 个安装或更新包均已核对 SHA-512。

[三平台预检](https://github.com/borisxxz/QuillMD/actions/runs/52139016608)和[正式发布](https://github.com/borisxxz/QuillMD/actions/runs/52140457407)均已通过。后续发布保留 Windows 安装器首窗检查、macOS 两种架构 ZIP 与 DMG 的主程序和原生模块检查、Linux 软件包检查及 Arch 容器安装启动测试。更新来源见[独立维护说明](./INDEPENDENT.md)，镜像校验与公开顺序见[发布流程](./SOP.md#6-release--cnb-同步)。

### Word 导出与桌面验收

Windows x64 已用 Pandoc 3.15 和 Word 16.0 对合成文档执行导出、编辑副本、保存和重开。前后均保留 3 张图片、题注、公式、单元格换行、手动分页及跨页表格中的 216 个编号。Windows 解包版的 PDF 预览和工作线程也已实测。

- **待验证 macOS 真机。** 在 Apple 芯片和 Intel Mac 上分别启动对应安装包中的应用，打开 PDF 预览，再用[同一组合成样例](./docs/development.md#在-windows-上复测-word-合并单元格)导出 DOCX。用 Mac 版 Word 编辑副本后保存、关闭并重开，核对上述内容和编号顺序。记录系统、芯片、Word 和 Pandoc 版本，按架构分别记录结果。Windows 脚本可生成样例，Mac 端需手动复测。
- **版式边界。** 图片对齐、环绕、圆角、边框及阴影可能随 Word 排版变化，百分比宽度可能使 Pandoc 重算高度。复测时用固定像素宽高作对照，分别记录外观差异与内容缺失。缺图时核对替代文字、题注和导出提示，详见[图片与分页](./guide/output/export-pandoc.md#图片与分页)。

表格合并的验收原则是只吸收完整的相邻区域。遇到只重叠一部分的合并单元格时，保留原布局，先拆分再操作。通过 `npm run test:word-studio` 验证向右、向下合并和元数据保存回读，再用 `npm run test:core` 与 `npm run build` 检查整体兼容。

## 历史功能基线（原项目 0.6.x）

- **飞书式斜杠菜单**：支持中文、英文、别名、拼音和拼音首字母匹配；输入语言名可直接创建对应语言的代码块。
- **单一多根工作区**：一个工作区可添加多个文件夹路径，可独立展开、移除和监听，不再用后加入的文件夹替换原目录。
- **大纲默认层级优化**：默认保留前两层实际目录可见；只有一级标题的扁平文档不会被折叠成一个条目。
- **源码/富文本切换稳定性**：强化表格、行内代码、代码块、重复文本和大图文档中的双向光标与阅读位置恢复。
- **源码查找体验**：`Ctrl/Cmd+F` 可跳转、居中并高亮当前匹配；跨富文本/源码切换时重建正确的搜索结果。
- **移动端文本选择**：双击或长按选中文本时只保留系统菜单，避免 QuillMD 工具栏与复制/粘贴菜单重叠。
- **安全与质量基础**：限制外部协议和本地字体权限，主进程按领域拆分，并把核心回归脚本接入 CI。

## 近期计划

- 持续处理已确认的 Issue 和真实文档兼容问题。
- 完善 Windows、macOS 与移动端安装、更新和发布流程。
- 在 Ubuntu 或 Debian x64 桌面按[安装说明](./guide/getting-started/install-linux.md)复测正式 `.deb`，记录菜单启动、双击 Markdown 文件、窗口控制和卸载结果。发布流水线已检查包结构及沙箱安装脚本，桌面集成仍需实机确认。
- 继续补充自动化测试，优先覆盖保存/dirty、模式切换、查找、Review、工作区和大文档。
- 新 AI / 新开发者接手时，先按 [docs/ai-handoff.md](./docs/ai-handoff.md) 建立项目上下文，再开始修改代码。

## 历史 Issue 分流记录（原项目，2026-07-21）

以下状态以公开 Issue 和当前 `main` 的提交为准，避免把已完成的修复、待产品决策的需求和平台专项混在同一个开发队列里。

### 已完成，等待随下一版本交付

- **#80**：收紧代码块上下留白。
- **#81**：自定义 CSS 片段、局部预览与元素检查入口。
- **#83**：桌面右侧悬浮章节导航；点击章节后鼠标离开即收起，不再要求点击正文才关闭（`4d76cd0`）。
- **#85**：字体选择器搜索体验。
- **#86**：表格编辑、保存回读、宽表横向滚动、行列操作与长按实时列宽拖动。

### 已部分完成，继续保持边界

- **#63 自定义快捷键**：第一期命令注册、设置录制、冲突校验和首批应用/块命令已可用。H5/H6 会保留用户原有大小写（`2b31d93`）。粗体、公式、表格和 CodeMirror 内部快捷键仍不开放自定义：先为每一个命令建立稳定 API 和专门回归，再逐项加入，不能用全局 `keydown` 覆盖编辑器生命周期。

### 近期需要先复现或确定方案

1. **#62 Command Palette 悬停闪屏**：报告来自 Windows `0.6.0`。已根据录屏移除 Windows 专属的全屏 `backdrop-filter` 合成层，并以命令面板 UI 回归保护悬停、键盘选择与命令执行；仍须在 Windows 实机以独立 profile 确认，记录显卡、缩放、主题及滚轮路径后再关闭 Issue。macOS/Linux 的通过不能替代此验收。
2. **#65 注释大纲**：先决定它是普通大纲中的 Review 筛选、独立的“批注”侧栏，还是文档内跳转列表。需要同时覆盖 CriticMarkup 卡片、折叠标题、搜索、源码模式和移动端，不先在现有大纲中临时插入一组条目。

### 原生平台项目

- **#76 移动端 WebDAV/S3**：桌面手动同步已独立闭环；移动端保持关闭，直到完成 Keychain/Keystore 凭据存储、原生 HTTP、Capacitor 文件适配器、后台/网络失败语义和真机 WebDAV/S3 回归。详见 [移动端同步架构](./docs/mobile-cloud-sync-architecture.md)。
- **#23 Android 外部目录**：需要 Android Storage Access Framework（SAF）目录授权和持久 URI 权限，不能用当前 app-private 文件系统伪装为“打开文件夹”。

### 产品与远期探索

- **#46 AI**：Phase 0 已落实请求、上下文快照、revision 与 Review-first 变更提案合同；下一步先做桌面只读 Provider，再实现经确认的写作动作。
- **#44 用户交流渠道**：属于社区运营，不应阻塞编辑器代码计划。

## 自定义快捷键（第一版已落地）

自定义快捷键来自历史 Issue #63。第一版已经建立统一命令系统，不再向各组件继续追加零散 `keydown` 判断：

1. **统一命令注册表**：为应用命令和首批编辑器块命令定义稳定 ID、默认快捷键、作用域与执行入口。
2. **设置页录制**：直接按键录入组合键，支持清除、单项恢复和全部恢复默认。
3. **冲突与保留键校验**：阻止重复绑定以及覆盖普通文本输入、复制、粘贴、撤销、退出等系统关键组合。
4. **跨平台显示**：同一配置在 macOS 显示 `Cmd`，在 Windows/Linux 显示 `Ctrl`；菜单提示、工具栏和命令面板同步更新。
5. **首批可配置动作**：文件操作、命令面板、PDF、查找/替换、侧边栏、大纲、源码模式、主题、标签切换、Review 命令和标题/正文块切换。
6. **双层分发**：应用级快捷键与 Electron 菜单保持单一触发；设置页显示时阻断后台文档命令，避免保存、查找或侧边栏误触发。

后续仍保守冻结：粗体、斜体、高亮、代码、行内代码、公式、表格结构键、CodeMirror 结构键和输入法相关键。它们直接参与 ProseMirror/CodeMirror 和第三方插件生命周期，后续必须逐项迁移并配套表格、代码块、中文输入法、大文档和模式切换回归，不能只在设置页里先开放。

详细设计与执行入口：

- [设置中心与自定义快捷键架构](./docs/custom-shortcuts-architecture.md)
- [设置中心与自定义快捷键实施清单](./docs/custom-shortcuts-implementation-checklist.md)

> #63 中 H5/H6 强制大写、标题公式转义属于独立编辑器问题，不并入快捷键 Roadmap，应分别修复和测试。

## AI 能力（Phase 0 已完成）

`0.12.48` 已加入无 UI、无网络、无密钥的 AI Phase 0 纯模块与测试。它只建立后续功能必须遵守的边界，不代表用户已经能调用模型。当前方向是：

1. **原生 AI 写作体验**：选区润色、改写、翻译、总结、当前文档问答和工作区上下文由 QuillMD 提供统一 UI。
2. **可插拔 Provider**：通过内部稳定合同适配 OpenAI、Anthropic、OpenAI-compatible 和本地模型，不让上层界面绑定单一厂商协议。
3. **桌面 Agent 模式**：评估 Codex、Claude Code/Agent SDK 等适配器，用于多文档和工作区任务；读取、写入、命令执行必须有明确权限。
4. **Review-first 修改**：AI 不直接静默覆盖正文，优先复用现有 Review/CriticMarkup 展示差异，由用户接受或拒绝。
5. **插件扩展后置**：先稳定 AI session、context、provider、tool 和权限合同，再评估允许插件注册模型、命令、上下文来源和工具；不先建设完整插件市场。
6. **隐私与跨平台**：API Key 不进入 renderer；用户能看到发送了哪些文档；移动端首期只考虑 API 助手，本地 Agent 作为桌面能力隔离。

下一阶段只做桌面只读助手：Provider、流式响应、停止/重试、显式上下文范围和复制结果；不直接写文档。已完成的方案见 [AI 产品与架构方案](./docs/ai-product-architecture.md)、[VMark 参考调研](./docs/vmark-reference-review.md) 与 [分阶段实施计划](./docs/ai-vmark-phase-plan.md)。

## 远期方向

- Android Storage Access Framework 外部目录工作区，让用户选择并原地管理设备上的 Markdown 文件（Issue #23）。
- 桌面与移动端文档同步、外部目录镜像/备份，以及 WebDAV 等可自托管存储方案。
- 更完善的导出、发布和跨应用内容工作流；后续可在已落地的 HTML Studio 上增加结构化模板，在 Pandoc 白名单上逐项评估 reference-doc 等高级选项。
- 在安全模型与 API 稳定后评估通用插件机制。
- **源码优先 Live Preview（独立架构项目）**：远期评估以 CodeMirror Markdown 文本为唯一数据模型、以编辑器 decorations 呈现格式化内容的方案。目标是从架构上消除富文本 serializer 改写未编辑源码的风险；它会牵动表格、代码块、Mermaid、图片、Review、PDF、移动端和全部编辑器插件，不能作为当前 Crepe 模式切换的临时重构。当前原文保真合同见 [docs/markdown-source-preservation.md](./docs/markdown-source-preservation.md)。

## 已完成的主要能力

- 标签式多文件编辑、分屏、文件树、多根工作区、命令面板和会话恢复。
- Milkdown Crepe 富文本与源码模式、查找替换、大纲、Review/CriticMarkup。
- Mermaid、LaTeX、表格、代码块、图片持久化、图床、自定义主题与字体。
- PDF 与 HTML 预览导出、Pandoc 多格式转换、附件插入、外部文件变更监听和大文件快速打开。
- Windows、macOS、Android、iOS 共用 renderer 与平台能力适配。

变更记录见 [CHANGELOG.md](./CHANGELOG.md)。
