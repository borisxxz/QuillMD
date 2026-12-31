# Windows 安装路径和旧版升级保护

本页说明开发分支的 x64 离线 NSIS 安装器。已发布的 v0.0.1 至 v0.0.6 安装包和电脑上已有的卸载器不会随源码修复而改变。

**升级或卸载旧版前，请先确认安装目录，把个人文件独立备份到目录外，并确认备份可读。** 这六版的卸载脚本会按扩展名清理安装目录中的 TXT、HTML、JSON 等文件，并递归清理 `locales`、`resources` 和 `swiftshader`。旧安装包在覆盖安装时也可能运行旧卸载器。请勿在混有个人文件的目录中运行旧卸载器，或用旧安装包尝试修复、迁移。

## 指定目录

首次安装请选专用的空目录，尽量用短路径。需要命令行指定时，将 `/D=` 放在最后。下例仅演示参数格式，实际安装会写入系统。

```text
QuillMD-Setup-<版本>.exe /D=D:\Applications\QuillMD
QuillMD-Setup-<版本>.exe /D=D:\My Applications\QuillMD
```

[HorseMD 的相关改动](https://github.com/BND-1/horseMD/commit/125dc68e909e6e614ec98b26e49e9cd331de4474) 涉及手动指定安装目录。QuillMD 锁定的 [electron-builder 25.1.8 模板](https://github.com/electron-userland/electron-builder/blob/v25.1.8/packages/app-builder-lib/templates/nsis/multiUser.nsh) 在当前用户和全机模式下均通过 StdUtils 重读 `/D=`，会将未加引号的带空格路径截短。新脚本从完整参数读取最后一个目录值，也接受 `/D="D:\My Applications\QuillMD"` 和 `"/D=D:\My Applications\QuillMD"`。不要追加其他开关。

未指定 `/D=` 时，仍使用原先的注册安装路径或系统默认位置。应用内更新继续使用 `--updated /S --force-run`。脚本不会按字符串推测、重命名或搬迁历史目录。安装器会拒绝盘符根目录、相对路径、UNC 路径、点段、重复开关、保留设备名、过长的路径段和无法安全解析的路径。安装目录加反斜杠和最长的新文件相对路径须少于 260 个 UTF-16 代码单元，旧文件路径也逐一检查。

## 何时能原地升级

- 没有相关旧安装记录时，只接受不存在的目录或可确认的空目录。
- 已注册安装只允许原路径、同一安装范围的完整官方文件集或与本次安装包完全相同的文件集。安装目录、卸载命令、版本、逐层目录项数和逐件 SHA-256 都要匹配。全机安装另查当前用户的旧记录。遇到冲突、重解析点、无法识别的版本、缺件、修改过的同名文件或额外日志、文档、文件夹就停止。
- 在检查运行中的应用前验证一次，解包前再验证一次。两处原本会调用旧卸载器的分支都由验证替代。新安装器不会执行旧卸载器。
- 写入后校验本次包的全部文件，包含两个图标和卸载器。只有复核成功才处理上一个已识别版本独有的文件，例如旧版 canvas 组件或更名的模块。清理前会重新检查路径和内容。子目录只在为空时移除。
- 新卸载器先核对自身副本，只按编译时清单清理内容相符的文件。额外文件和内容变更的同名文件保留。请继续把工作区放在程序目录之外，安装或卸载过程中不要并发修改程序目录。

| 进程退出码 | 含义与处理 |
| --- | --- |
| `87` | 指定路径无效。检查盘符、路径段、引号和开关顺序。 |
| `1638` | 安装目录、旧安装记录或文件集无法确认，或卸载器与目标不一致。先备份核查，不要强行运行旧卸载器。存在遗留记录时，更换目标目录不能绕过保护。可以先在独立空目录使用便携 ZIP。 |
| `1603` | 新文件写入后校验失败。旧版特有项不会被清理，已写入的文件和注册项可能已改变。安装没有整体回滚，请核查文件状态。 |

以上是保护逻辑主动返回的错误码。静默模式不弹出确认框。应用内更新由独立安装进程执行，发起更新不能保证安装成功。关闭应用、磁盘空间不足、锁定的文件、权限变化和其他程序并发写入仍可能影响结果。

## 构建与发布前维护

继续按 [SOP](../SOP.md) 使用原有补丁步骤。`scripts/ci/patch-nsis-multiuser.mjs` 保留 Windows 11 已知文件夹修复，在 `installer.nsi` 和 `installSection.nsh` 中插入预检，并在 `include/installUtil.nsh` 中排除四个仅供旧卸载流程使用的函数。三个文件按 LF 规范化后核对锁定版本的 SHA-256。编译继续使用 `-WX`，漏打保护补丁会导致编译失败。修改 electron-builder、文件关联、架构或资源布局时应复查模板和实际落盘文件。

`scripts/ci/nsis-payload.mjs` 在 makensis 两次编译期间从实际内嵌的 `APP_64` 读取内容，使用项目锁定的 7zip-bin 和 Node 22 流式核对成员边界、CRC 与 SHA-256。此时已包括 `resources/elevate.exe`。另计文件关联图标 `resources/icon.ico`、`uninstallerIcon.ico` 和单独注入的 `Uninstall QuillMD.exe`。发现额外的 `customFiles_x64`、不支持的架构组合或无法安全表示的成员名时停止构建。不会读取用户电脑上的安装目录来生成删除清单。

每次准备下一版前，按以下步骤将上一个正式版本加入升级范围。

1. 从自有正式发布页获取对应的 Windows Setup EXE，以发布资产的 SHA-256 核对整包。保留来源和校验结果。便携 ZIP 不能独自证明安装器额外写入的文件。
2. 静态提取安装器内嵌的 `app-64.7z` 及单独写入的两个图标和卸载器。只纳入安装到应用目录的文件，排除临时插件与安装程序本身。逐件核对文件路径和字节摘要，不运行历史安装器。
3. 在 `build/nsis-history/<版本>.json` 存放与现有清单同结构的 `version` 和 `files`，相对路径使用 `/`，每项值为 SHA-256 十六进制串。按 UTF-8 无 BOM、CRLF 换行计算清单摘要，复核后在 `scripts/ci/nsis-payload.mjs` 的 `reviewed` 中登记。未收录的版本无法自动原地迁移。
4. 执行下方离线检查，复查两次 NSIS 编译与新增、变更、淘汰文件的处理，再按原有流程验证安装包。

| 正式发布 | 文件数 | Windows Setup EXE 的 SHA-256 |
| --- | ---: | --- |
| [v0.0.1](https://github.com/borisxxz/QuillMD/releases/tag/v0.0.1) | 83 | `8d21a87d68b5825527105652c796db98206b90bc0fe9b359e4ddba1261d5c41b` |
| [v0.0.2](https://github.com/borisxxz/QuillMD/releases/tag/v0.0.2) | 83 | `300ac5da07a2b88deb8a8b2312499c513e340f6fc8170228cd0e09575eaac36b` |
| [v0.0.3](https://github.com/borisxxz/QuillMD/releases/tag/v0.0.3) | 83 | `968921dd488438d946dec40d158263a60b38472129ed9c3b7991b7f98e9879d8` |
| [v0.0.4](https://github.com/borisxxz/QuillMD/releases/tag/v0.0.4) | 83 | `af2bc4da2daa9ed2c3aa4c1e2c45b1e157dff40582ace8e1b9a89a4433114628` |
| [v0.0.5](https://github.com/borisxxz/QuillMD/releases/tag/v0.0.5) | 83 | `8d39e96c2be2b229d0692e6414d41121133e0d340af823c5c009be5713fd6750` |
| [v0.0.6](https://github.com/borisxxz/QuillMD/releases/tag/v0.0.6) | 80 | `4568cc60b73c0df7144375d88e352961c3508242723666c048ab9ac2e64c8f1b` |

## 离线检查

`npm run test:nsis-install-path` 检查锁定模板、补丁顺序和幂等性、清单完整性、路径和精确清理约束。默认无需安装 NSIS。Windows 上可另用已准备好的 NSIS 3.0.4.1、nsis-resources 3.4.1 的 x86-unicode 插件和独立的短路径临时目录运行以下检查。

```powershell
node scripts/test-nsis-install-path.mjs --native "<NSIS 根目录>" "<插件目录>\x86-unicode" "<已有临时目录>"
```

可选检查在临时目录新建 `quill-echo-*`，留下输入、回显程序和 `results.json`。回显程序只运行参数解析和合成路径检查，不读写安装注册项，不执行安装、升级或卸载。它不能替代真实 Windows 安装、提权、关联菜单或直接运行已发布卸载器的验收。
