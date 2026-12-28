# LanDrop

去中心化局域网聊天与文件快传工具（v0.4.3），支持设备自动发现、实时聊天、任意文件与文件夹流式传输、自定义群组、网卡切换过滤及多端互通。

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
- **命令行与 AI 自动化（CLI）**：`LanDrop cli` 提供设备发现、文本消息、文件/文件夹发送与监听接收；非终端环境默认输出 JSON，可直接被 AI 大模型 / 脚本调用（GUI 运行时经本地 IPC 复用在线设备与传输，未运行时自动启动 headless 节点）
- **安卓端特性**：底部三标签与触控抽屉、自定义卡片式网卡选择弹窗、前台服务常驻保活（`MulticastLock` / `WifiLock` / `WakeLock`）、接收保存至 `Download/LanDrop`

## 命令行（CLI）与 AI 使用

桌面端可执行文件内置 CLI（Windows 为 `LanDrop.exe`，Linux 为 AppImage 内的 `LanDrop`，用法相同）：

```bash
LanDrop cli --help                     # 查看完整用法
LanDrop cli self --json                # 本机信息 + 在线设备数
LanDrop cli peers --json               # 列出在线设备（--wait 5 可等待发现）
LanDrop cli groups --json              # 列出本地群组
LanDrop cli send-text "Alice" "hello"  # 给设备/群组/全部设备发消息
LanDrop cli send "Alice" ./report.pdf  # 发送文件或文件夹（目录自动扫描）
LanDrop cli send Alice ./demo.zip --no-wait --json
LanDrop cli listen --once --timeout 120 --dir ./received --json
```

- **输出模式**：终端下默认人类可读文本；被管道 / 子进程捕获时自动输出 JSON，也可用 `--json` / `--human` 强制指定。单次命令输出 `{"ok":true,...}`，错误输出 `{"ok":false,"error":"..."}`。
- **目标选择器**：设备 id、设备名（精确或唯一子串）、IP；`all` / `*` / `__all__` 为广播全部在线设备；`group:<群组 id 或群组名>` 为群组。
- **传输等待**：`send` 默认等待传输结束（`--timeout` 默认 300 秒，`0` 为一直等）；`--no-wait` 立即返回传输 id。返回的 `transfers` 含每个传输的 `id`、`status`、`transferred`、`file_size`、`save_path` 等字段。
- **listen**：GUI 未运行时启动 headless 节点（默认自动接收文件，`--dir` 可指定接收目录，`--once` 收到第一条入站消息或完成的文件后退出，`--timeout 0` 常驻）；GUI 正在运行时通过本地 IPC 订阅 GUI 的入站事件，文件保存到 GUI 接收目录。JSON 模式为 NDJSON：`{"event":"chat-message"|"transfer-update","data":{...}}`。
- **退出码**：`0` 成功；`1` 执行失败 / 传输失败 / 超时；`2` 参数错误。

AI 调用示例（Python）：

```python
import json, subprocess

def landrop(*args, timeout=330):
    out = subprocess.check_output(["LanDrop.exe", "cli", *args, "--json"], text=True, encoding="utf-8", timeout=timeout)
    return json.loads(out)

peers = landrop("peers", "--wait", "5")
if peers["count"]:
    target = peers["peers"][0]["id"]
    print(landrop("send-text", target, "hello from AI"))
    print(landrop("send", target, r"C:\work\report.pdf"))
```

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

Linux 发行包（AppImage + deb）用打包脚本生成，**必须在 Ubuntu 22.04 上构建**：更老的 glibc 才能向上兼容，在 24.04 上构建出的 AppImage 拿到 22.04 上双击会毫无反应。

```bash
sudo apt install -y build-essential pkg-config libssl-dev libgtk-3-dev \
     libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev libxdo-dev
./desktop/packaging/linux/build-linux.sh    # 产物输出到 dist/
```

### Linux 使用说明

- **首选 `.deb`**：`sudo apt install ./LanDrop-<版本>-x86_64.deb`，依赖由 apt 自动补齐，装完在应用菜单直接启动。
- **AppImage**：双击即可运行，启动器会先做运行库自检；缺少 WebKitGTK 4.1 时弹窗给出 `apt install` 命令，而不是静默退出。运行时使用静态 runtime，未装 `libfuse2` 也能挂载。
- **系统要求**：Ubuntu 22.04 / 24.04 及更新的发行版（需要 `libwebkit2gtk-4.1-0`）。Ubuntu 20.04 及更早版本没有 WebKitGTK 4.1，请升级系统。
- **黑屏防护**：Linux 上默认设置 `WEBKIT_DISABLE_DMABUF_RENDERER=1`（虚拟机、老核显、NVIDIA 专有驱动都可能因 DMA-BUF 渲染黑屏），虚拟机 / 无 DRM 设备 / NVIDIA 环境再额外设置 `WEBKIT_DISABLE_COMPOSITING_MODE=1`。需要硬件加速时用 `LANDROP_GPU=1 LanDrop` 启动，也可用 `LANDROP_SAFE_RENDER=1` 强制最保守渲染。默认设置 `NO_AT_BRIDGE=1` 关闭 GTK at-spi 无障碍桥，避免输入框 focus 时卡死界面。
- **托盘库缺失不影响启动**：缺少 `libayatana-appindicator3` 时自动降级为普通窗口模式（不再 panic 退出）。
- 首次启动会自动在应用菜单和桌面写入 `LanDrop.desktop` 图标（指向当前 AppImage）。

### 安卓端（Android）

需要 JDK 17、Gradle 8.7、Android SDK 34（`build-tools;34.0.0`、`platforms;android-34`）。打包发布签名包前请将自有签名文件放到 `android/keystore/landrop-release.jks`（不要提交到 Git），并按需通过环境变量 `LANDROP_STORE_PASS`、`LANDROP_KEY_ALIAS`、`LANDROP_KEY_PASS` 传入签名信息。

```bash
cd android
gradle --no-daemon testDebugUnitTest
gradle --no-daemon assembleRelease
```

> 说明：编译产物（`*.exe`、`*.apk`、`*.AppImage`）和签名密钥（`*.jks`）均已通过 `.gitignore` 排除，不纳入版本控制。
