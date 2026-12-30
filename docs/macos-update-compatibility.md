# macOS 更新包兼容性

QuillMD 0.0.6 继续使用 Electron 34 和现有更新渠道。本次增加选包与分发前检查，不切换运行时、不更改发布工作流，也不会自动生成新版安装包。已安装的旧客户端不会因本仓库代码变化获得新判断逻辑。

## 为什么要区分文件名

0.0.1 至 0.0.6 的客户端按版本、处理器架构与扩展名选包，忽略最低系统字段。即使清单声明需要 macOS 13，旧客户端仍会下载匹配旧名称的文件。提高系统要求时，ZIP、DMG 均需新名称。不能把高要求的文件复制、重命名或重定向到任何旧版地址。

| 用途 | ARM 示例 | Intel 示例 |
| --- | --- | --- |
| 现有兼容包 | `QuillMD-1.2.3-arm64.zip` | `QuillMD-1.2.3-x64.dmg` |
| 将来要求 macOS 13 或以上的包 | `QuillMD-1.2.3-mac13plus-arm64.zip` | `QuillMD-1.2.3-mac13plus-x64.dmg` |

每一组都需同时提供 arm64 和 x64 的 ZIP、DMG 四项。若旧版仍需更新，必须提供独立构建、适用于旧系统的四项旧名称文件。仅有新包时，旧版无法在应用内选包，仍可查看发布页。网页手工下载、其他软件或人工替换不受这个客户端检查保护。不能仅依赖用户先升级某个过渡版本，因为仍在运行的老版本可能直接发现最新标签。

## 清单字段与来源

生产客户端沿用 CNB 公共 Git 标签引用和对应标签的 `latest-mac.yml`。布局仍使用电子构建工具生成的 `version`、`files`、`url`、`sha512`、`size`、`path` 等字段。摘要及发布日期放在 `files` 之前，避免 0.0.1 至 0.0.3 把尾部摘要误写入最后一项。以下片段只展示单个文件的约束，省略内容校验和其他文件，不能直接发布。

```yaml
version: 1.2.3
files:
  - url: QuillMD-1.2.3-mac13plus-arm64.zip
    arch: arm64
    minimumMacOSVersion: 13.0.1
    minimumSystemVersion: 22.1.0
```

| 字段 | 值与比较来源 |
| --- | --- |
| `minimumMacOSVersion` | QuillMD 的 macOS 产品版本字段，与主进程 `process.getSystemVersion()` 比较。新包必须显式声明且不低于 13。 |
| `minimumSystemVersion` | 更新清单的 Darwin 内核版本，与 `os.release()` 比较。不能用产品版本代填。 |
| `arch` | 可选，须与 `process.arch` 和文件名相符。只支持 `arm64` 和 `x64`，包括在 Apple Silicon 上运行的 Intel 进程。 |

最低版本允许一至三段十进制数字。清单顶层约束适用于所有文件，文件级约束与它同时生效。混合清单要把高要求放在新文件上，确保不会限制兼容包。产品版本与内核版本相互独立，声明哪一种就需要可靠获得相应的主机版本。无要求的合法旧文件继续有效。缺字段的新名称、未知架构、重复文件名、重复约束、空值或无法识别的版本不会被选中。解析器只处理现有生成器的简单逐行格式，不支持完整 YAML 语法。

字段语义依据锁定的 [builder-util-runtime 9.2.10](https://registry.npmjs.org/builder-util-runtime/-/builder-util-runtime-9.2.10.tgz) 的 `src/updateInfo.ts`，以及 [app-builder-lib 25.1.8](https://registry.npmjs.org/app-builder-lib/-/app-builder-lib-25.1.8.tgz) 的 `src/options/macOptions.ts` 和 `out/macPackager.js`。后者的 **构建配置** `mac.minimumSystemVersion` 写入应用 `Info.plist` 的 `LSMinimumSystemVersion`，使用 macOS 产品版本。二者同名但单位不同。宿主系统版本见 [Electron 的 process.getSystemVersion](https://www.electronjs.org/docs/latest/api/process#processgetsystemversion)。[Electron 44 移除了 macOS 12 支持](https://github.com/electron/electron/blob/v45.8.3/docs/breaking-changes.md#removed-macos-12-support)。

GitHub 用于构建与发布校验。普通 GitHub Release 的 `assets` 列表不提供本项目扩展的 `minimumMacOSVersion`。测试使用的 GitHub 形状数据可以显式携带约束，仅收到不含约束的资产列表时，新名称不会被自动选用。不得把测试入口当成生产回退源。

## 选包、安装与回退

1. 仅在当前标签指定版本内匹配同架构的精确文件名。先尝试满足要求的新组，再尝试兼容组。可替换的应用优先该组 ZIP，缺少可选 ZIP 时打开 DMG。挂载镜像、只读或路径隔离的应用只选 DMG。找不到候选时清单仍可显示，应用内直接下载不可用，不回查旧标签、不自动降级。
2. 保留现有可信摘要来源和逐字节校验。下载完成、复用已下载文件、显示、请求安装和退出交换前重新比较版本、文件名、模式、摘要算法与规范化值。相同 SHA-512 的十六进制和 Base64 编码可互认。若清单内容更换或条件不符，旧缓存不得继续使用。校验失败不会改用较旧的包来绕过校验。
3. 已校验的 ZIP 解压后仍需核对 `CFBundleShortVersionString`，并检查 XML 中声明的 `LSMinimumSystemVersion` 及 `LSMinimumSystemVersionByArchitecture`。Intel 键为 `x86_64`，Apple Silicon 键为 `arm64`。架构字典须能可靠读出当前键，缺项、重复、错型和过高要求均停止安装。DMG 只在通过清单和摘要检查后打开，客户端不会挂载解析其中的应用。安装脚本保留原有交换失败时恢复旧目录的行为。

## 将来的生成和发布验证

`scripts/ci/release-feeds.mjs` 的 `feedTargets(version, options)`、`prepareFeed(dir, feed, version, options)` 和 `verifyReleaseAssets(version, github, cnb, options)` 使用同一组可选参数。现有调用不传参数，仍要求原来的清单和包集合。仅新包可传 `{ minimumMacOSVersion: '13.0.1' }`，混合分发另加 `includeLegacyMac: true`。生成器会把产品最低版本写在新版文件上，拒绝低于配置要求的声明、错误架构、缺失或额外文件、同摘要新旧别名，以及只应给新系统的旧名包。旧名称要求不能高于现有 Electron 34 支持的 macOS 11 和 Darwin 20。混合清单的摘要路径必须指向兼容组。

这套函数只验证已有文件及声明，不能证明一个改过内容、标签不实的程序可在老系统运行。正式启用前还需分别调整并复核 `package.json` 的构建命名、`scripts/ci/verify-mac-architectures.py` 的固定路径、`prepare-update-feed.mjs` 和 `sync-cnb-release.mjs` 对上述显式参数的传递、发布产物及 blockmap 清单。当前发布任务未开启这些参数，会拒绝意外的新包。须在每个目标架构上验证 DMG 和 ZIP 内实际的最低系统要求、运行时、签名与回退，并用旧客户端验收。回退时应发布新版本号的兼容构建，不覆盖相同版本的旧文件。

`npm run test:update-runtime-compat` 使用合成清单和临时字节检查新旧包、最低版本、架构、别名及校验身份。`npm run test:update-core` 同时验证其他平台和现有摘要流程。测试不发布、不安装，也不接触用户文档。
