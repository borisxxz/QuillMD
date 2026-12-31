# Windows 安装路径和旧版升级保护

本页说明开发分支的 x64 离线 NSIS 安装器。已发布的 v0.0.1 至 v0.0.6 安装包和电脑上已有的卸载器不会随源码修复而改变。

**升级或卸载旧版前，请先确认安装目录，把个人文件独立备份到目录外，并确认备份可读。** 这六版的卸载脚本会按扩展名清理安装目录中的 TXT、HTML、JSON 等文件，并递归清理 `locales`、`resources` 和 `swiftshader`。旧安装包在覆盖安装时也可能运行旧卸载器。请勿在混有个人文件的目录中运行旧卸载器，或用旧安装包尝试修复、迁移。

## 升级或卸载前，逐个核对旧目录

1. 保存工作，记下“设置 › 关于”的版本号，再退出程序。核对快捷方式指向的程序路径和 Windows 的安装记录。若装过多个版本、改过位置或切换过当前用户和全机安装，逐个确认原目录。不能凭目录名、一个同名 EXE 或新安装向导的目标位置判定旧目录。
2. 把个人文档、图片、附件以及归属不明的内容备份到**所有安装目录之外**。保留相对路径，从备份打开文档并核对引用的附件。无法确认归属时保留原件，先暂停安装和卸载。
3. 可用下方脚本逐个比较**已确认版本**的安装目录与发行清单。确认备份可用后，再把个人文件移至独立工作区。不要通过删除差异项让检查通过。便携版、自建包、混装目录和未知版本请另行人工核对。

请从可信仓库取得完整源码，放到本机固定磁盘上的独立目录。不要从共享目录或安装目录运行脚本。以普通用户在源码根目录使用 Windows PowerShell 5.1，无需安装依赖。把示例目录和版本换成实际值，每次只检查一个目录。请使用常规本地 NTFS 目录，完整路径末尾不带反斜杠。源码、工作目录和系统临时目录都应在被查目录之外。PowerShell 可能在临时目录编译只读检查所用的辅助代码。若系统阻止运行，请改为人工核对，保留系统保护。

```powershell
powershell.exe -NoProfile -NonInteractive -File ".\scripts\check-legacy-windows.ps1" -InstallDir "D:\My Applications\QuillMD" -Version "0.0.6"
$LASTEXITCODE
```

默认输出匹配文件数和各类差异计数。如需在本机定位差异，可在命令末尾加 `-ShowNames`，每类最多显示 100 个相对路径。它们可能含个人信息，请勿公开输出、命令历史或截图。

| 脚本退出码 | 如何处理 |
| --- | --- |
| 0 | 指定目录在本次检查时与该版静态清单一致。仍需核对备份、其他目录和实际安装记录。切勿据此运行旧卸载器。 |
| 1 | 参数、检查环境或清单不可用。核对确切版本、完整路径和源码来源，保留原目录。 |
| 2 | 存在额外项、缺项、内容差异或无法确认的路径。暂停覆盖安装和卸载。先独立备份，再逐项核对来源。 |

脚本校验源码内固定的清单摘要，只对清单内的普通文件计算 SHA-256。未列入清单的文件只计目录项，额外目录只计一项，不进入其内部。缺少整个目录时只列该目录。遇到访问受限、文件占用或检查中断，结果可能仅覆盖部分目录。检查期间请勿并发修改文件。脚本不启动安装目录里的程序，不读写注册表，不自动搜索、迁移、修复或删除文件。它无法确认 Windows 实际将启动哪个卸载器，也无法判断文件是否包含个人内容。

目录必须使用固定本地盘符。拒绝 UNC、替代盘符、通配符、相对路径、含点段或不明确的路径。逐层检查目录和清单文件，遇到重解析点、硬链接文件、命名数据流（包括下载标记）、离线占位文件或无法检查的项目，均不能判为匹配。单目录超过 4096 项、清单文件超过 1 GiB 或路径过长也会停止相应检查。实现依据见 Microsoft 的[盘符映射](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-querydosdevicew)、[打开文件与目录](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-createfilew)、[文件链接数](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/ns-fileapi-by_handle_file_information)和[数据流枚举](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-findfirststreamw)。

如果升级已中断，先保留原目录和独立备份，核对快捷方式和安装记录，再决定后续处理。若个人文件已经缺失，停止向受影响的磁盘写入，优先从独立备份或已有版本历史恢复到其他位置。只恢复确认过的个人内容，不要把旧 EXE 或卸载器复制到新目录。清单只能用于比对，无法恢复已删除的内容。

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

默认检查也会核对只读工具固定的六份清单。若要在 Windows 上单独验证工具，可提供专用的本地 NTFS 临时目录。以下测试在新建的 `quill-check-*` 中使用文本模拟程序文件，并在测试副本中固定合成清单摘要。夹具保留供复核，不需要真实安装。

```powershell
node scripts/test-legacy-windows.mjs --native "<已有测试临时目录>"
```
