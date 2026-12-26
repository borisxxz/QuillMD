---
title: 下载正确的版本
description: 根据平台（Windows、macOS、Linux、Android）选择 QuillMD 安装包。
---

# 下载正确的版本

<span class="version-badge">适用于 QuillMD v0.0.4</span>

打开 [GitHub Releases](https://github.com/borisxxz/QuillMD/releases/tag/v0.0.4) 或 [CNB Releases](https://cnb.cool/boris007/QuillMD/-/releases/tag/v0.0.4)。Release 页面中还会出现校验文件、源码压缩包和更新描述文件，普通用户只需要下载下表中的安装文件。

| 你的设备 | 下载文件 | 不要选错 |
| --- | --- | --- |
| Windows 10/11，64 位 | `QuillMD-Setup-0.0.4.exe` | 不要下载 `.blockmap` |
| Apple M1/M2/M3/M4 等芯片 | `QuillMD-0.0.4-arm64.dmg` | 文件名必须包含 `arm64` |
| Intel 芯片 Mac | `QuillMD-0.0.4-x64.dmg` | 文件名包含 `x64` |
| Linux（Ubuntu/Debian，64 位） | `quillmd_0.0.4_amd64.deb` | 其他发行版见 Linux 安装页 |
| Linux（Arch / Manjaro，64 位） | `quillmd-0.0.4-x86_64.pkg.tar.xz` | 见 Linux 安装页 |
| Windows 64 位便携版 | `QuillMD-0.0.4-win-x64-portable.zip` | 先完整解压，再启动 QuillMD.exe |

请始终以 GitHub Releases 或 CNB Releases 中最新正式版本为准。不要把 Windows 或 macOS 安装包下载到手机上。

v0.0.4 提供上述桌面包，不提供 Android 安装包。本版修复 Intel Mac 磁盘镜像和 Arch Linux 更新条目的识别。遇到校验失败时请停止安装，重新从正式发布页下载对应架构的文件。

## 查看 Mac 芯片

点击屏幕左上角的苹果菜单，选择“关于本机”：

- “芯片”显示 Apple M1、M2、M3、M4 或更新型号：下载 `arm64.dmg`。
- “处理器”显示 Intel：下载不带 `arm64` 的 `.dmg`。

下载错误架构通常不会损坏文件，但应用可能无法启动，或者系统提示与设备不兼容。

## 识别 Release 中的其他文件

`.blockmap` 和 `latest.yml` 是桌面更新机制使用的元数据，不是安装包。`Source code` 是 GitHub 自动生成的源代码压缩包，也不能直接安装。

::: tip 始终使用 latest 页面
收藏 自有发布渠道，它会自动跳转到最新正式版本，避免误装旧版本或测试构建。
:::

下载完成后，继续阅读 [Windows 安装](/getting-started/install-windows)、[macOS 安装](/getting-started/install-macos)、[Linux 安装](/getting-started/install-linux) 或 [Android 安装](/getting-started/install-android)。
