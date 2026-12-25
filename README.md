# LanDrop

去中心化局域网聊天与文件快传工具（v0.4.1），支持设备自动发现、实时聊天、任意文件与文件夹流式传输、自定义群组、网卡切换过滤及多端互通。

## 仓库结构

```text
LanDrop/
├── desktop/   # 桌面端：Tauri 2 + Rust（Windows 单 EXE / Linux）
└── android/   # 安卓端：Kotlin + 系统 WebView（Android 8.0+ / API 26–34）
```

## 主要功能

- **自动发现与手动直连**：局域网内自动发现设备，支持手动输入 IP:端口直连
- **网卡切换与过滤**：自动模式扫描全部活跃网卡在线设备；指定网卡后仅显示匹配网段的在线设备
- **聊天与群组**：支持单聊、全部在线设备群发、自定义群组（创建、管理、成员同步、退出）
- **文件与文件夹传输**：支持任意大小文件、完整目录结构（含空目录）流式传输、手动确认或自动接收、进度/速度显示及取消
- **外观与语言**：桌面端与安卓端均支持浅色 / 深色 / 自动（跟随系统）外观与中 / 英文界面切换，即时生效并本地记忆
- **桌面端特性**：系统托盘、开机自启（`--autostart` 静默收进托盘）、`Ctrl+V` 粘贴文本/图片/文件/文件夹、Windows 系统通知、准确打开/定位接收目录
- **安卓端特性**：底部三标签与触控抽屉、自定义卡片式网卡选择弹窗、前台服务常驻保活（`MulticastLock` / `WifiLock` / `WakeLock`）、接收保存至 `Download/LanDrop`

## 通信协议

- **设备发现**：UDP 组播 `239.255.77.88:45454` + 子网/全局广播
- **消息与文件传输**：TCP `45455`，4 字节小端序长度前缀 + UTF-8 JSON 帧，文件/文件夹载荷紧随原始字节流

## 构建说明

### 桌面端（Windows / Linux）

需要 Rust 工具链及对应平台 Tauri 2 构建依赖：

```bash
cd desktop
cargo test --lib
cargo build --release
```

### 安卓端（Android）

需要 JDK 17、Gradle 8.7、Android SDK 34（`build-tools;34.0.0`、`platforms;android-34`）。打包发布签名包前请将自有签名文件放到 `android/keystore/landrop-release.jks`（不要提交到 Git），并按需通过环境变量 `LANDROP_STORE_PASS`、`LANDROP_KEY_ALIAS`、`LANDROP_KEY_PASS` 传入签名信息。

```bash
cd android
gradle --no-daemon testDebugUnitTest
gradle --no-daemon assembleRelease
```

> 说明：编译产物（`*.exe`、`*.apk`、`*.AppImage`）和签名密钥（`*.jks`）均已通过 `.gitignore` 排除，不纳入版本控制。
