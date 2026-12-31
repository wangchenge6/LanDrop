<div align="center">

<img src="desktop/icons/128x128.png" width="96" alt="LanDrop" />

# LanDrop

**零配置的局域网聊天与文件快传工具**

不用服务器、不联网、不注册账号：同一局域网内的 Windows / Linux / Android 设备自动互相发现，直接聊天和传文件。

[![Release](https://img.shields.io/github/v/release/wangchenge6/LanDrop?label=release)](https://github.com/wangchenge6/LanDrop/releases/latest)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20Linux%20%7C%20Android-2f6fed)](#下载)
[![License](https://img.shields.io/badge/license-GPLv3-blue)](LICENSE)

[下载](#下载) · [功能](#功能特性) · [命令行](#命令行cli与-ai-自动化) · [协议与端口](#通信协议与端口) · [构建](#从源码构建) · [常见问题](#常见问题) · [官网](https://landrop.wcg678.ccwu.cc)

</div>

---

## 下载

最新版本 **v0.4.7**，全部产物托管在 [GitHub Releases](https://github.com/wangchenge6/LanDrop/releases/latest)。

| 平台 | 文件 | 大小 | 说明 |
| --- | --- | --- | --- |
| **Windows 10 / 11 x64** | [`LanDrop-0.4.7-x64.exe`](https://github.com/wangchenge6/LanDrop/releases/latest/download/LanDrop-0.4.7-x64.exe) | 4.4 MB | 单文件免安装，双击即用 |
| **Linux x64（deb，推荐）** | [`LanDrop-0.4.7-amd64.deb`](https://github.com/wangchenge6/LanDrop/releases/latest/download/LanDrop-0.4.7-amd64.deb) | 1.9 MB | `sudo apt install ./LanDrop-0.4.7-amd64.deb`，依赖自动补齐，进应用菜单 |
| **Linux x64（AppImage）** | [`LanDrop-0.4.7-amd64.AppImage`](https://github.com/wangchenge6/LanDrop/releases/latest/download/LanDrop-0.4.7-amd64.AppImage) | 3.3 MB | `chmod +x` 后双击运行，不打包 WebKit，3 MB 左右 |
| **Android 8.0+** | [`LanDrop-0.4.7-universal.apk`](https://github.com/wangchenge6/LanDrop/releases/latest/download/LanDrop-0.4.7-universal.apk) | 2.7 MB | 通用签名 APK，覆盖安装可保留数据 |

每个发行版页面都附有 SHA-256 校验值，下载后可自行比对。三端协议一致，可以互相发现、互相传输。

> **应用内更新**：桌面端右上角、安卓端右上角有更新按钮，发现新版本时亮起红点，点开先看更新内容再决定是否更新；桌面端更新会直接覆盖原文件所在位置，安卓端下载后走系统安装器。不做强制弹窗。

---

## 功能特性

| | 能力 |
| --- | --- |
| 🔍 **零配置发现** | UDP 组播 + 子网/全局广播自动发现同网段设备，也能手动输入 `IP:端口` 直连（跨网段、组播被交换机拦掉时用） |
| 🌐 **多网卡切换** | 自动模式扫描全部活跃网卡；指定某块网卡后只显示同网段设备，笔记本插拔网线/VPN 不再串台 |
| 💬 **聊天与群组** | 一对一单聊、给全部在线设备群发、自定义群组（建组、拉人、成员同步、退出），消息带送达状态 |
| 📁 **文件与文件夹** | 任意大小文件、完整目录结构（含空目录）流式传输，不落临时文件、不占双倍磁盘；支持多选、拖拽、`Ctrl+V` 粘贴截图/文件/文件夹，实时进度与速度、可随时取消 |
| 🖥 **桌面端** | 系统托盘常驻、开机自启（`--autostart` 静默进托盘）、单实例（重复启动只唤醒已有窗口）、系统通知、一键打开/定位接收目录 |
| 📱 **安卓端** | 底部三标签 + 触控抽屉、前台服务保活（MulticastLock / WifiLock / WakeLock）、接收文件存到 `Download/LanDrop`、**支持从系统文件管理器/相册「分享到 LanDrop」直接发文件** |
| 🎨 **外观** | 浅色 / 深色 / 跟随系统，中英文界面即时切换并本地记忆 |
| 🤖 **CLI / AI 自动化** | 内置 `LanDrop cli`，设备发现、发消息、发文件/文件夹、监听接收全部可脚本化，管道场景自动输出 JSON |

---

## 命令行（CLI）与 AI 自动化

桌面端可执行文件内置 CLI（Windows 为 `LanDrop-0.4.7-x64.exe`，Linux 为 AppImage 内的 `LanDrop`，用法一致）：

```bash
LanDrop cli --help                      # 完整用法
LanDrop cli self --json                 # 本机信息 + 在线设备数
LanDrop cli peers --json --wait 5       # 列出在线设备（等待 5 秒发现）
LanDrop cli groups --json               # 本地群组
LanDrop cli send-text "Alice" "hello"   # 给设备 / 群组 / 全部设备发消息
LanDrop cli send "Alice" ./report.pdf   # 发文件或文件夹（目录自动递归扫描）
LanDrop cli send Alice ./demo.zip --no-wait --json
LanDrop cli listen --once --timeout 120 --dir ./received --json
```

- **输出模式**：终端里是人类可读文本；被管道或子进程捕获时自动输出 JSON，也可用 `--json` / `--human` 强制指定。单次命令输出 `{"ok":true,...}`，失败输出 `{"ok":false,"error":"..."}`。
- **目标选择器**：设备 id、设备名（精确或唯一子串）、IP；`all` / `*` / `__all__` 表示全部在线设备；`group:<群组 id 或群组名>` 表示群组。
- **传输等待**：`send` 默认等到传输结束（`--timeout` 默认 300 秒，`0` 表示一直等），`--no-wait` 立即返回传输 id。返回的 `transfers` 含 `id`、`status`、`transferred`、`file_size`、`save_path`。
- **listen**：GUI 未运行时自动拉起 headless 节点（默认自动接收，`--dir` 指定接收目录，`--once` 收到第一条即退出，`--timeout 0` 常驻）；GUI 正在运行时通过本地 IPC 复用在线设备与传输。JSON 模式为 NDJSON：`{"event":"chat-message"|"transfer-update","data":{...}}`。
- **退出码**：`0` 成功，`1` 失败/超时，`2` 参数错误。

给 AI 调用的最小示例（Python）：

```python
import json, subprocess

def landrop(*args, timeout=330):
    out = subprocess.check_output(["LanDrop-0.4.7-x64.exe", "cli", *args, "--json"],
                                  text=True, encoding="utf-8", timeout=timeout)
    return json.loads(out)

peers = landrop("peers", "--wait", "5")
if peers["count"]:
    target = peers["peers"][0]["id"]
    print(landrop("send-text", target, "hello from AI"))
    print(landrop("send", target, r"C:\work\report.pdf"))
```

---

## 通信协议与端口

| 用途 | 协议 / 端口 | 说明 |
| --- | --- | --- |
| 设备发现 | **UDP 45454** | 组播 `239.255.77.88:45454` 为主，子网广播与全局广播兜底 |
| 消息与文件传输 | **TCP 45455** | 4 字节小端长度前缀 + UTF-8 JSON 帧，文件/文件夹载荷紧随原始字节流 |

要在设备之间放行的话，只需要两个端口：

```bash
# Linux（ufw）
sudo ufw allow 45454/udp
sudo ufw allow 45455/tcp

# Windows（PowerShell，管理员）
New-NetFirewallRule -DisplayName "LanDrop" -Direction Inbound -Protocol UDP -LocalPort 45454 -Action Allow -Profile Private
New-NetFirewallRule -DisplayName "LanDrop" -Direction Inbound -Protocol TCP -LocalPort 45455 -Action Allow -Profile Private
```

> Windows 首次运行会弹防火墙授权，**务必勾选「专用网络」**。如果当前网络被系统识别为「公用网络」，即使程序在跑，入站也会被拦——表现就是「别人看不到我，或者我收不到对方消息」，把网络改成「专用」即可。

---

## 系统要求

| 平台 | 最低要求 |
| --- | --- |
| Windows | Windows 10 / 11 x64（WebView2 运行时，Win11 自带） |
| Linux | glibc ≥ 2.34 的发行版（Ubuntu 22.04+ / Debian 12+ / Fedora 36+），需要 `libwebkit2gtk-4.1-0` |
| Android | 8.0（API 26）及以上，targetSdk 34 |

---

## 从源码构建

```text
LanDrop/
├── desktop/            # 桌面端：Tauri 2 + Rust + 原生 HTML/CSS/JS
│   ├── src/            #   Rust：网络、协议、传输、状态、CLI、更新
│   ├── ui/             #   前端界面
│   └── packaging/      #   linux/（AppImage + deb）、windows/ 打包脚本
└── android/            # 安卓端：Kotlin + 系统 WebView
```

### 桌面端（Windows）

```bash
cd desktop
cargo test --lib
cargo build --release            # 产物：desktop/target/release/LanDrop.exe
# 或者走打包脚本，自动带版本与架构后缀：
pwsh ./packaging/windows/build-windows.ps1     # 产物：dist/LanDrop-<版本>-x64.exe
```

### 桌面端（Linux：AppImage + deb）

**必须在 Ubuntu 22.04（glibc 2.35）上构建**——在 24.04 上编出来的包拿到 22.04 上会因为 glibc 版本过高而双击没反应；反过来 22.04 的包向上兼容 24.04 及更新系统。

```bash
sudo apt install -y build-essential pkg-config libssl-dev libgtk-3-dev \
     libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev libxdo-dev
./desktop/packaging/linux/build-linux.sh        # 产物：dist/LanDrop-<版本>-amd64.AppImage 与 .deb
```

AppImage **不打包 WebKit**，只带你自己的二进制（3 MB 左右），运行时用系统的 WebKitGTK 4.1。代价是必须装 `libwebkit2gtk-4.1-0`（Ubuntu 22.04 及以上默认可装），收益是体积小、跟系统安全更新同步。

### 安卓端

需要 JDK 17、Gradle 8.7、Android SDK 34（`build-tools;34.0.0`、`platforms;android-34`）。发布签名包时把自有密钥放到 `android/keystore/landrop-release.jks`（已在 `.gitignore` 中排除），签名信息可用环境变量 `LANDROP_STORE_PASS`、`LANDROP_KEY_ALIAS`、`LANDROP_KEY_PASS` 传入。

```bash
cd android
gradle --no-daemon testDebugUnitTest
gradle --no-daemon assembleRelease    # 产物：app/build/outputs/apk/release/app-release.apk
```

### 产物命名规则

| 平台 | 命名 |
| --- | --- |
| Windows | `LanDrop-<版本>-x64.exe` |
| Linux | `LanDrop-<版本>-amd64.AppImage` / `LanDrop-<版本>-amd64.deb` |
| Android | `LanDrop-<版本>-universal.apk` |

版本号需同步修改：`desktop/tauri.conf.json`、`desktop/Cargo.toml`、`android/app/build.gradle.kts`（`versionName` + `versionCode`）、`android/.../Protocol.kt` 的 `APP_VERSION`、两端 `ui/index.html` 的页脚版本号、`desktop/packaging/linux/lan-drop.desktop`。

---

## Linux 使用与排障

- **首选 `.deb`**：`sudo apt install ./LanDrop-0.4.7-amd64.deb`，依赖由 apt 自动补齐，装完在应用菜单里直接启动。
- **AppImage**：`chmod +x LanDrop-0.4.7-amd64.AppImage` 后双击。内嵌静态 runtime，没装 `libfuse2` 也能跑。
- **黑屏防护**：Linux 上默认 `WEBKIT_DISABLE_DMABUF_RENDERER=1`（虚拟机、老核显、NVIDIA 专有驱动都容易因 DMA-BUF 渲染黑屏），检测到虚拟化 / 无 `/dev/drm` / NVIDIA 时再叠加 `WEBKIT_DISABLE_COMPOSITING_MODE=1`。想要硬件加速用 `LANDROP_GPU=1 LanDrop`，想强制最保守渲染用 `LANDROP_SAFE_RENDER=1`。默认还设了 `NO_AT_BRIDGE=1` 关掉 GTK 无障碍桥，避免输入框聚焦时卡界面。
- **托盘库缺失不崩**：没有 `libayatana-appindicator3` 时自动降级为普通窗口模式，而不是启动即退出。
- **首次启动**会在应用菜单和桌面写入 `LanDrop.desktop` 图标，指向当前 AppImage 的实际路径。

## 常见问题

**Q：能看到对方，但对方发的消息我收不到？**
先确认 Windows 网络类型是「专用」而不是「公用」（公用网络下入站全被拦）；再确认 TCP 45455 未被安全软件拦截。组播被交换机/AP 隔离拦掉时，用「输入 IP 直连」可绕过发现阶段。

**Q：两端互相看不到？**
检查是否在同一网段；Wi-Fi 开启 AP 隔离、企业网络禁用组播都会导致发现失败，此时改用 IP 直连。多网卡机器可手动指定网卡再看。

**Q：Linux 上双击 AppImage 没反应？**
`chmod +x` 了吗；系统是否有 `libwebkit2gtk-4.1-0`（Ubuntu 20.04 及更早没有 4.1，请升级系统或改用更新版本发行版）。终端里直接跑一次能看到具体报错。

**Q：传输大文件会不会占双倍磁盘？**
不会。文件按块流式落盘，接收端边收边写，内存占用与文件大小无关。

**Q：需要联网吗？**
不需要。除了应用内更新检查会访问 GitHub API，其余功能全在局域网内完成，不出网也能用。

---

## 开源协议

本项目采用 [GNU General Public License v3.0](LICENSE)（GPL-3.0）开源：可以自由使用、修改和分发，但基于本项目的衍生作品也必须以 GPL-3.0 开源并提供完整源代码。

## 说明

- 官网源码位于 [`website/`](website/)，基于 Cloudflare Workers + Workers Assets 部署：`cd website && npm install && npm run deploy`。
- 官网：<https://landrop.wcg678.ccwu.cc> · 发布记录：<https://github.com/wangchenge6/LanDrop/releases>