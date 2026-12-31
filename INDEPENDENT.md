# 独立维护说明

本项目基于 杨庭毅 的 HorseMD（MIT 协议）独立维护，保留原作者版权与许可证声明；独立管理版本、更新源与发布权限。可以逐项引入上游功能，经本地回归检查后合入。

## 2026-12-31 桌面本机问答

基于 QuillMD `e9819be`，继续对照 HorseMD [3e797a5 的聊天服务](https://github.com/BND-1/horseMD/blob/3e797a544bc32d32083139957f35464deb1e3fee/src/main/ai/ai-service.js)和[聊天说明](https://github.com/BND-1/horseMD/blob/3e797a544bc32d32083139957f35464deb1e3fee/guide/ai/chat.md)，沿用原 MIT 许可和来源。下面记录的“本地对话整理”是上一阶段的手工整理功能，桌面开发版现已加入可选的本机问答。版本号、Electron 34、更新通道及发布流程保持原状。

- 打开对话整理或加入选区不会发起请求。用户填写端口与模型 ID，逐条预览本轮文字，再在系统对话框确认。本轮默认只发末条用户问题。历史、主动加入的选区和手写摘要需另行勾选，选区与摘要按 `user` 发送。回复只作为纯文本加入当前标签的内存对话。
- 仅主窗口主框架可申请。主进程按白名单重建快照，确认前后核对窗口、框架和离线状态。原生对话框默认取消，列明完整目标、模型、条数、长度和本机服务可能记录或转发内容的风险。对应 [Electron 34.5.8 对话框](https://github.com/electron/electron/blob/v34.5.8/docs/api/dialog.md)与[发送者校验](https://www.electronjs.org/docs/latest/tutorial/security)。
- 只接受用户指定的整数端口 1024–65535。传输使用 [Node HTTP](https://nodejs.org/docs/latest-v20.x/api/http.html#httprequestoptions-callback) 单次直连固定的 `127.0.0.1`，避开应用网络会话的代理和 Cookie。只向 `/v1/chat/completions` 提交模型 ID、纯文本消息及 `stream: false`，采用 [Chat Completions 兼容格式](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create)。拒绝重定向，不探测端口、不重试、不读取密钥。请求和响应正文各限 1 MiB，发送后最多等待 120 秒。严格离线既阻止开始也会中止正在等待的确认或答复。
- 当前无内置推理运行时、远端服务、账号、自动读取正文、附件、工具调用、自动摘要或文档写回。对话不跨标签共享，关闭标签清除。用户可参照[命令面板](./guide/productivity/command-palette.md)进行配置。

`npm run test:local-chat` 仅使用进程内桩及测试进程创建的随机回环端口，覆盖确认、快照、拒绝跳转、超限、取消与严格离线。`npm run test:ai-core` 同时覆盖渲染层的草稿与预览。桌面构建后可运行 `npm run test:local-ai-context-ui` 复核离线界面，不需要真实模型。

## 2026-12-31 第二次适配

基于 QuillMD `0314c52` 继续核对 HorseMD 的 [3e797a5](https://github.com/BND-1/horseMD/commit/3e797a544bc32d32083139957f35464deb1e3fee)。保留原有 MIT 许可与来源。在本地沿用 Electron 34、既有版本号、更新通道和发布流程。

- **长代码查找**参考上游的[文档匹配](https://github.com/BND-1/horseMD/blob/3e797a544bc32d32083139957f35464deb1e3fee/src/renderer/src/lib/document-find.js)和[代码高亮](https://github.com/BND-1/horseMD/blob/3e797a544bc32d32083139957f35464deb1e3fee/src/renderer/src/components/editor-find.js)。围栏代码使用 ProseMirror 文档中的完整文本，CodeMirror 按需绘制高亮。普通段落继续使用原有的跨格式和跨段落查找。两部分共用本地的大小写、整词、正则、Unicode 和替换模板处理。替换按同一文档快照生成事务，避免用过时的位置写入。在 CRLF 文档中，源码和编辑器的代码位置需要逐行对齐。要跨越代码块边界查找，请用源码视图。
- **Markmap**参考上游的[渲染器](https://github.com/BND-1/horseMD/blob/3e797a544bc32d32083139957f35464deb1e3fee/src/renderer/src/lib/markmap.js)和[编辑器预览](https://github.com/BND-1/horseMD/blob/3e797a544bc32d32083139957f35464deb1e3fee/src/renderer/src/components/editor-markmap.js)。锁定 `@markmap/parse`、`@markmap/render` 1.1.2，按需加载并在本地绘图。新增包的[许可原文](./src/renderer/public/markmap-licenses.txt)随渲染产物提供。仅接受布局参数和受限颜色，禁用图中外部图片和导航。手动折叠仅影响预览，导出展开全部分支。过大或无效的图保留代码。
- **双链补查**参考上游的[笔记查找](https://github.com/BND-1/horseMD/blob/3e797a544bc32d32083139957f35464deb1e3fee/src/main/note-folder.js)。本地保留用户选择的工作区边界，不向父目录寻找笔记库。点击链接时才按名称补查，最多 16 个工作区、12 层子目录、512 个目录、20,000 个目录项、128 个候选，时间预算为 1.5 秒。未完成时显示提示。已打开文档可直接复用。读取新文件要求主窗口身份和有效工作区，拒绝越界、目录别名和超限内容。
- **本地对话整理**参考上游的 [Token 估算](https://github.com/BND-1/horseMD/blob/3e797a544bc32d32083139957f35464deb1e3fee/src/shared/ai/tokens.js)。问题、回答和摘要由用户填写，导入选区需显式操作。草稿按文档标签短暂保存在内存中。没有模型请求、凭据管理、自动摘要或自动写回。仍未接入上游[在线聊天](https://github.com/BND-1/horseMD/blob/3e797a544bc32d32083139957f35464deb1e3fee/guide/ai/chat.md)和能力探测。

运行 `npm run test:core` 可检查以上四项的本地逻辑。桌面构建后，使用 `test:rich-code-find-ui`、`test:source-find -- --mode-switch`、`test:markmap-ui`、`test:wiki-workspace-ui` 和 `test:local-ai-context-ui` 脚本验证界面。

## 2026-12-31 第一次适配

本轮在 QuillMD `599be36` 上核对 HorseMD [24c33cc 到 3e797a5 的两个提交](https://github.com/BND-1/horseMD/compare/24c33cc18bc333630e1405973429e1463d83f152...3e797a544bc32d32083139957f35464deb1e3fee)。上游有 83 项文件变更。旧文件中，只有 `useGlobalSearch.js` 与本地基线字节相同，而它依赖新的编辑器查找接口。以下按功能适配，沿用 QuillMD 的应用版本、Electron 34、依赖锁、更新来源和发布流程。

### 本地适配

- [Windows 安装路径](https://github.com/BND-1/horseMD/commit/125dc68e909e6e614ec98b26e49e9cd331de4474)涉及 electron-builder 再次读取 `/D=` 时截掉空格后的内容。QuillMD 旧版自动更新不传这个参数，显式指定安装路径时仍受影响。开发版单独处理命令行路径。没有迁移或删除历史目录的步骤。安装、覆盖和卸载的限制见 [Windows 安装路径说明](./docs/windows-install-path.md)。
- QuillMD v0.0.1 至 v0.0.6 的 Windows 清理脚本会通配删除若干类型的文件，并递归清理部分子目录。开发版从安装载荷生成清单，原地升级前按历史清单核实文件，写入后再校验。新卸载器按文件路径及内容清理并保留额外文件。用户直接运行已装的旧卸载器仍会执行旧逻辑，需先独立备份并移出个人文件。
- [导出控件与窗口拖动区域](https://github.com/BND-1/horseMD/blob/3e797a544bc32d32083139957f35464deb1e3fee/src/renderer/src/styles/app.css#L657-L669)对应上游 #220。主窗口内的 PDF、HTML 导出中心以及盖住活动栏的弹窗、菜单和编辑工具明确排除窗口拖动。导出中心标题栏仍能拖窗。独立 PNG 预览拥有自己的窗口和资源，继续单独验收。
- [段内连续换行](https://github.com/BND-1/horseMD/blob/3e797a544bc32d32083139957f35464deb1e3fee/src/renderer/src/components/editor-empty-line-breaks.js)按本次编辑触及的范围处理。空行上的反斜线需与本地序列化风格和原文保护兼容。打开文件、切换模式和程序恢复文档不能批量重写旧内容。表格与标题继续使用本地的专用输入规则。
- 本地回归入口为 `npm run test:nsis-install-path` 和 `npm run test:empty-line-breaks`。桌面构建后运行 `npm run test:empty-line-breaks-ui`、`npm run test:export-switch-ui` 和 `npm run test:image-preview-ui`。CDP 发送的点击会绕过系统的拖窗判断，导出测试同时检查控件位置上的拖动区域。

### 第一次适配后的差距

以下是 `0314c52` 时的记录。当前开发进度见上文第二次适配。

- [整篇文档查找](https://github.com/BND-1/horseMD/blob/3e797a544bc32d32083139957f35464deb1e3fee/src/renderer/src/lib/document-find.js)能定位尚未渲染的代码行。当前富文本查找只覆盖已渲染的代码。在 400 行合成代码块中，第 270 行的唯一关键词在富文本中显示 `0/0`，切到源码后显示 `1/1`。可保留查找栏，按 `Ctrl/Cmd+/` 切换源码，替换前重新确认范围。未来接入需要把模型位置与本地匹配的起止位置互相映射，同时覆盖选区、跨段、全字、大小写、Unicode 大小写展开、正则捕获组、过期结果和长代码滚动定位。直接套用固定长度匹配会使替换位置偏移。
- [笔记库查找](https://github.com/BND-1/horseMD/blob/3e797a544bc32d32083139957f35464deb1e3fee/src/main/note-folder.js)会识别祖先目录中的笔记库标记，必要时遍历上级目录。本地只在已打开标签和用户加入的工作区内解析双链。扩展范围前需明确用户授权、网络卷和遍历上限。
- [Markmap](https://github.com/BND-1/horseMD/blob/3e797a544bc32d32083139957f35464deb1e3fee/src/renderer/src/lib/markmap.js)涉及新增解析和渲染依赖、节点交互、SVG 安全处理与多种导出格式。当前仍作为代码块处理，待完成离线资源、长文性能及 PDF、HTML、图片和 Word 一致性检查后再接入。
- [AI 聊天](https://github.com/BND-1/horseMD/blob/3e797a544bc32d32083139957f35464deb1e3fee/guide/ai/chat.md#L91-L132)的推理强度、模型能力查询、上下文用量及手动或自动 `/compact` 依赖上游的聊天界面和服务。本地保留请求约定、选区快照与改写提案校验。接入前须隔离凭据，明确文档和附件的发送范围，保证主进程严格离线与取消生效，并核对摘要额外请求及草稿恢复。本轮未增加 AI 服务或外发请求。

## 2026-12-30 上游兼容性记录

本次比对 `BND-1/horseMD` 的 `main` 快照 `24c33cc18bc333630e1405973429e1463d83f152`。本地初始导入没有可验证的共同祖先，以相近的 `62d3078` 作为参考，三方试合并出现 61 个文件冲突。

- 已适配 `9d19844` 的代码块自动换行、`ab895fb` 的工具提示及 `559e1ba` 的表格列对齐，保留自有 Word 导出和离线限制。
- 已接入正文滚轮缩放、段落自动方向和文档方向声明、工作区内笔记链接和 HTML 导出中心的 PNG 分片保存。已参照 [HorseMD 的笔记链接跳转逻辑](https://github.com/BND-1/horseMD/blob/24c33cc18bc333630e1405973429e1463d83f152/src/renderer/src/components/editor-dom-content.js#L53-L80) 补齐跨文档标题定位，继续限制到工作区和已打开的 Markdown 文件。
- 桌面界面缩放沿用 [54757fc](https://github.com/BND-1/horseMD/commit/54757fc) 的 80%–200% 档位、首屏加载和菜单键位，参考 [f746e75](https://github.com/BND-1/horseMD/commit/f746e75) 补偿文档字号、宽度与图片尺寸。QuillMD 另行适配纸张视图和图片拖动。编辑器与独立设置窗口共享界面缩放，隐藏导出窗口按导出参数排版。
- 手动文字方向参考 [方向解析](https://github.com/BND-1/horseMD/blob/24c33cc18bc333630e1405973429e1463d83f152/src/renderer/src/lib/text-direction.js#L54-L136)和[编辑器插件](https://github.com/BND-1/horseMD/blob/24c33cc18bc333630e1405973429e1463d83f152/src/renderer/src/components/editor-text-direction.js#L63-L109)。本项目通过桌面排版、右键菜单和移动端更多菜单操作。偏好保存在本机，Pandoc 仍使用原文。
- 桌面外部主题参考 [主题枚举](https://github.com/BND-1/horseMD/blob/24c33cc18bc333630e1405973429e1463d83f152/src/main/theme-list.js)、[相对资源加载](https://github.com/BND-1/horseMD/blob/24c33cc18bc333630e1405973429e1463d83f152/src/main/theme-css.js)和[文档样式缩放](https://github.com/BND-1/horseMD/blob/24c33cc18bc333630e1405973429e1463d83f152/src/renderer/src/customThemes.js)。本项目实现本地导入、隔离存放、资源校验和受控移除。
- 桌面设置参考 [窗口管理](https://github.com/BND-1/horseMD/blob/24c33cc18bc333630e1405973429e1463d83f152/src/main/windows.js)、[设置界面](https://github.com/BND-1/horseMD/blob/24c33cc18bc333630e1405973429e1463d83f152/src/renderer/src/SettingsWindowApp.jsx)、[共享偏好](https://github.com/BND-1/horseMD/blob/24c33cc18bc333630e1405973429e1463d83f152/src/renderer/src/hooks/useSharedPrefs.js)和[窗口通信](https://github.com/BND-1/horseMD/blob/24c33cc18bc333630e1405973429e1463d83f152/src/renderer/src/lib/settings-window-channel.js)。本项目复用一个非模态设置窗口，以独立预加载脚本限制宿主接口。初始化失败会回退到主窗口标签，按住 Shift 点击齿轮也可直接使用原设置页。移动端保留原设置页。
- 两个窗口共用同源 `localStorage`。偏好同步只处理约定字段，按改动合并设置和键位，保留原有设置格式。主题、语言另存 `quillmd.appearance.v1`，设置窗口无需加载文档会话。跨窗编辑同一项时以最后写入为准。离线状态由主进程通知，上传命令、云同步配置、清理历史与更新操作交由主窗口处理。
- 设置的[命令定义](https://github.com/BND-1/horseMD/blob/24c33cc18bc333630e1405973429e1463d83f152/src/renderer/src/lib/commands/command-definitions.js#L310-L319)与[原生菜单快捷键](https://github.com/BND-1/horseMD/blob/24c33cc18bc333630e1405973429e1463d83f152/src/main/menu-keybindings.js)沿用上游的 `app.settings`。旧配置中已占用同一组合键的命令优先，避免打开设置时触发另一个动作。
- 图片导出沿用上游 [HTML 导出流程](https://github.com/BND-1/horseMD/blob/24c33cc18bc333630e1405973429e1463d83f152/src/renderer/src/hooks/useHtmlExport.js)、[预览界面](https://github.com/BND-1/horseMD/blob/24c33cc18bc333630e1405973429e1463d83f152/src/renderer/src/components/html-export/HtmlExportStudio.jsx)、[分片计划](https://github.com/BND-1/horseMD/blob/24c33cc18bc333630e1405973429e1463d83f152/src/shared/export/image-export-plan.js)和[截图流程](https://github.com/BND-1/horseMD/blob/24c33cc18bc333630e1405973429e1463d83f152/src/main/image-export.js)。独立预览窗口、专用预加载脚本、固定来源快照、本地图片读取范围和分片文件写入校验由本项目实现。原 HTML 导出中心仍可保存 PNG。
- 多文档窗口参考上游的[标签转移入口](https://github.com/BND-1/horseMD/blob/24c33cc18bc333630e1405973429e1463d83f152/src/renderer/src/App.jsx#L1436-L1465)和[主进程窗口分发](https://github.com/BND-1/horseMD/blob/24c33cc18bc333630e1405973429e1463d83f152/src/main/windows.js#L742-L760)。QuillMD 先实现独立只读对照窗口，主窗口保留文档编辑、保存、文件监听和会话恢复的唯一权限。每个标签可有一个对照窗口，用标签标识区分同名文件和草稿。将来支持跨窗移动可编辑标签，还需验证写入权限转移、冲突处理和崩溃恢复。
- 每个对照窗口使用单独的临时会话与预加载脚本，只接收文字快照和显示所需的少量字段。原始文本按 UTF-8 限制为 16 MiB，超出时拒绝打开或更新，不会截断原文。阅读模式只排版有限的 Markdown 元素，链接和附件均不会打开。文档标签关闭后，旧快照可读但不能再关联到其他文档。主窗口重载或退出时回收对照窗口。菜单的关闭、查找和缩放操作只发往当前窗口。
- 回归入口为 `npm run test:ui-layout`、`npm run test:compare`、`npm run test:update-runtime-compat` 和 `npm run test:text-direction`。桌面构建后可运行 `npm run test:compare-window-ui`、`npm run test:settings-window-ui`、`npm run test:image-preview-ui`、`npm run test:ui-zoom-ui`、`npm run test:text-direction-ui`。
- 桌面大纲的反向引用是本地扩展。参照 [HorseMD 的文字节点处理及同名路径解析](https://github.com/BND-1/horseMD/blob/24c33cc18bc333630e1405973429e1463d83f152/src/renderer/src/lib/wiki-links.js) 与[工作区范围](https://github.com/BND-1/horseMD/blob/24c33cc18bc333630e1405973429e1463d83f152/src/renderer/src/lib/wiki-files.js)，仅在用户展开后查找，未启用工作区外的相邻目录扫描。键盘、焦点和触控尺寸参考 [UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/tree/c5bf3c9af7498dd38ffc0cf74b3c244208d42ea6)。通过 `npm run test:filesystem`、`npm run test:editor-input` 核对文件和链接解析，桌面构建后运行 `npm run test:wiki-ui` 验证跳转与原文保护。
- 本轮保留 Electron 34、应用版本和原更新通道。终端、账号或加密同步仍需单独评估权限、严格离线和已有云端数据兼容性。

### Electron 45 升级限制

[Electron 45.8.3 的平台说明](https://github.com/electron/electron/blob/v45.8.3/README.md#platform-support)要求 macOS 13 Ventura 或更高版本。独立验证已在 Windows 上完成候选运行时的安装、构建与离线窗口启动。该结果只覆盖验证环境，尚未完成跨平台更新验收。

QuillMD 0.0.6 的 [更新器](./src/main/updater.js)把架构与应用目录可写状态 `macWritable` 交给[更新包选择逻辑](./src/main/update-core.js)。它不会先检查 macOS 版本。旧客户端可能跳过中间版本，直接选择基于 Electron 45 的新包。在包中声明 `minimumSystemVersion` 或只在中间版本增加拦截，仍有可能让旧系统替换掉原本能运行的应用。

开发版已为新旧 macOS 安装包划分不同的文件名。更新器按架构、macOS 产品版本和 Darwin 内核版本分别判断兼容性，并在替换前核对应用包的系统要求。默认更新通道及现有清单格式保持不变。详见[macOS 更新兼容说明](./docs/macos-update-compatibility.md)。

切换实际发布包前仍需要完成以下验证。

1. 为仍支持旧系统的安装包与新运行时安装包分流，确保旧客户端按原有规则只能取得可用版本。覆盖从 0.0.6 跳过中间版本直接更新的路径。
2. 在下载和替换前校验最低系统版本。无法确认兼容时拒绝安装，保留原应用并提供兼容版本入口。验证启动失败后的回退、用户数据和未保存文档恢复。
3. 验证开发和构建环境。Electron 45.8.3 要求 Node.js 22.12.0 或更高版本。全新安装依赖后，桌面启动与 Windows 核心测试需要预先准备运行时，跳过的平台测试也要避免隐式下载。
4. 分别在 macOS、Windows 和 Linux 验证原生模块、安装包、在线更新、严格离线和失败恢复。macOS 覆盖最低系统版本上下两侧、Intel 与 Apple Silicon，以及可写和只读应用目录。

## 独立仓库与发布关系

- 本仓库已与原上游 `BND-1/horseMD` 脱离，现独立托管于双远程：
  - `github`：`git@github.com:borisxxz/QuillMD.git`（CI 与三平台安装包构建源）
  - `cnb`：`https://cnb.cool/boris007/QuillMD`（国内镜像源与应用内更新源）
- 已移除 `package.json` 的原上游 repository/homepage/bugs 与 `electron-builder` GitHub 自动发布配置。
- **应用内更新**：在非离线模式下默认连接 CNB 公开 refs 与 Release `latest*.yml` 检查更新（SHA-512 校验）；开启「严格离线模式」后所有联网行为（更新、云同步、图床、外链、导出抓图、Pandoc 代理）全部拦截。
- **Release workflow**：`electron-builder` 使用 `--publish never` 生成产物，经校验与 SHA-512 小写 hex 归一化后先上传至 GitHub Draft Release，由 `sync-cnb` 镜像到 CNB（先 draft 上传校验后公开），全部通过后由 `publish-release` 统一公开。
- 官网、教程、设置页、状态栏、诊断报告不再打开原作者仓库、站点、Issue、微信或统计脚本。
- `LICENSE` 原样保留；`docs/` 中的历史链接仅作为来源记录。

## GitHub 网页上的 Fork 标签

GitHub 的 “forked from” 是服务器端关系，修改本地 git remote 不能清除它。如需网页上也不显示 Fork，请在 GitHub 仓库 Settings → Danger Zone 中脱离 fork 网络，或把代码导入新建的独立仓库；这两步需要仓库管理员操作，且会影响 star/fork/Issue 关系。

## 名称与图标

- 产品名：QuillMD；包名 `quillmd`；appId `com.quillmd.app`。
- 图标为自绘 QuillMD 羽毛笔标识（暖纸底 + 墨色 + 陶土笔尖），不使用原项目马/马头品牌元素。
- 云同步远端前缀 `HorseMD/` 是历史数据协议标识，为兼容既有云端工作区保留，不作为品牌露出。
