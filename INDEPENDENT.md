# 独立维护说明

本项目基于 杨庭毅 的 HorseMD（MIT 协议）独立维护，保留原作者版权与许可证声明；独立管理版本、更新源与发布权限。可以逐项引入上游功能，经本地回归检查后合入。

## 2026-12-30 上游兼容性记录

本次比对 `BND-1/horseMD` 的 `main` 快照 `24c33cc18bc333630e1405973429e1463d83f152`。本地初始导入没有可验证的共同祖先，以相近的 `62d3078` 作为参考，三方试合并出现 61 个文件冲突。

- 已适配 `9d19844` 的代码块自动换行、`ab895fb` 的工具提示及 `559e1ba` 的表格列对齐，保留自有 Word 导出和离线限制。
- 已接入正文滚轮缩放、段落自动方向和文档方向声明、工作区内笔记链接和 HTML 导出中心的 PNG 分片保存。已参照 [HorseMD 的笔记链接跳转逻辑](https://github.com/BND-1/horseMD/blob/24c33cc18bc333630e1405973429e1463d83f152/src/renderer/src/components/editor-dom-content.js#L53-L80) 补齐跨文档标题定位，继续限制到工作区和已打开的 Markdown 文件。
- 桌面界面缩放沿用 [54757fc](https://github.com/BND-1/horseMD/commit/54757fc) 的 80%–200% 档位、首屏加载和菜单键位，参考 [f746e75](https://github.com/BND-1/horseMD/commit/f746e75) 补偿文档字号、宽度与图片尺寸。QuillMD 另行适配纸张视图和图片拖动。设置仍在主窗口标签中，同源偏好变更只接收缩放值，离线开关由主进程管理。
- 手动文字方向参考 [方向解析](https://github.com/BND-1/horseMD/blob/24c33cc18bc333630e1405973429e1463d83f152/src/renderer/src/lib/text-direction.js#L54-L136)和[编辑器插件](https://github.com/BND-1/horseMD/blob/24c33cc18bc333630e1405973429e1463d83f152/src/renderer/src/components/editor-text-direction.js#L63-L109)。本项目通过桌面排版、右键菜单和移动端更多菜单操作。偏好保存在本机，Pandoc 仍使用原文。
- 桌面外部主题参考 [主题枚举](https://github.com/BND-1/horseMD/blob/24c33cc18bc333630e1405973429e1463d83f152/src/main/theme-list.js)、[相对资源加载](https://github.com/BND-1/horseMD/blob/24c33cc18bc333630e1405973429e1463d83f152/src/main/theme-css.js)和[文档样式缩放](https://github.com/BND-1/horseMD/blob/24c33cc18bc333630e1405973429e1463d83f152/src/renderer/src/customThemes.js)。本项目实现本地导入、隔离存放、资源校验和受控移除。
- 回归入口为 `npm run test:ui-layout`、`npm run test:text-direction`。桌面构建后可运行 `npm run test:ui-zoom-ui`、`npm run test:text-direction-ui`。独立设置窗口、独立图片导出窗口及多文档窗口仍待分别评估，现有隐藏导出窗口不参与编辑界面缩放。
- 桌面大纲的反向引用是本地扩展。参照 [HorseMD 的文字节点处理及同名路径解析](https://github.com/BND-1/horseMD/blob/24c33cc18bc333630e1405973429e1463d83f152/src/renderer/src/lib/wiki-links.js) 与[工作区范围](https://github.com/BND-1/horseMD/blob/24c33cc18bc333630e1405973429e1463d83f152/src/renderer/src/lib/wiki-files.js)，仅在用户展开后查找，未启用工作区外的相邻目录扫描。键盘、焦点和触控尺寸参考 [UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/tree/c5bf3c9af7498dd38ffc0cf74b3c244208d42ea6)。通过 `npm run test:filesystem`、`npm run test:editor-input` 核对文件和链接解析，桌面构建后运行 `npm run test:wiki-ui` 验证跳转与原文保护。
- 上游使用 Electron 45，本地基于 Electron 34。升级运行时、引入终端、账号或加密同步之前，需单独验证原生模块打包、权限、严格离线和已有云端数据兼容性。此次未合入这些功能。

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
