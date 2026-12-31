(() => {
  const I18N = {
    zh: {
      "brand.tagline": "局域网快传",
      "nav.features": "功能特性",
      "nav.screens": "界面预览",
      "nav.download": "下载",
      "nav.start": "快速上手",
      "nav.protocol": "协议与安全",
      "nav.faq": "常见问题",
      "theme.title": "切换外观模式",
      "theme.light": "浅色",
      "theme.dark": "深色",
      "theme.auto": "自动",
      "lang.title": "Switch language",
      "toast.copied": "SHA-256 已复制到剪贴板",
      "hero.badge": "v{v} 现已发布 · 立即下载体验",
      "hero.title": "局域网零配置<br/><span class=\"grad\">聊天与文件快传</span>",
      "hero.lead": "LanDrop 让同一 Wi-Fi 下的 Windows、Linux 与安卓设备自动发现、即时聊天，并以局域网直连速度传输任意大小文件与完整文件夹——无需服务器、不经外网、无需注册。",
      "hero.winBtn": "下载 Windows 版",
      "hero.winSub": "单文件 EXE · 4.3 MB",
      "hero.linuxBtn": "下载 Linux 版",
      "hero.linuxSub": "deb / AppImage · 1.8 / 3.2 MB",
      "hero.androidBtn": "下载 Android 版",
      "hero.androidSub": "APK · 2.7 MB · Android 8.0+",
      "hero.chip1": "无需注册",
      "hero.chip2": "不经外网",
      "hero.chip3": "局域网直连",
      "hero.chip4": "开源可查",
      "dlm.winTitle": "下载 Windows 版",
      "dlm.winMeta": "Windows 10 / 11 x64",
      "dlm.linuxTitle": "下载 Linux 版",
      "dlm.linuxMeta": "Linux x64 · AppImage 免安装",
      "dlm.debTitle": "下载 Linux 版",
      "dlm.debMeta": "Linux x64 · deb 安装包",
      "dlm.androidTitle": "下载 Android 版",
      "dlm.androidMeta": "Android 8.0+ · APK",
      "dlm.macTitle": "下载 Windows 版",
      "dlm.macSub": "暂无 macOS 版 · 可在下拉里选其他平台",
      "dlm.current": "当前系统",
      "hero.floatA": "已自动发现 3 台设备",
      "hero.floatASub": "同一局域网 · 零配置",
      "hero.floatB": "12.0 MB/s",
      "hero.floatBSub": "局域网直传 · 不进云端",
      "stats.platforms": "端平台互通 · Windows / Linux / Android",
      "stats.server": "服务器依赖 · 纯局域网直连",
      "stats.file": "个单文件即开即用 · 免安装",
      "stats.version": "最新稳定版本 · 持续更新",
      "features.eyebrow": "功能特性",
      "features.title": "为局域网协作而生",
      "features.subtitle": "把文件传输、群组聊天与设备发现装进一个轻量工具里。",
      "feature.discover.title": "自动发现设备",
      "feature.discover.desc": "同一网段自动上线，基于 UDP 广播 / 组播 <code>239.255.77.88:45454</code> 零配置发现，无需输入地址。",
      "feature.nic.title": "多网卡与 VPN 适配",
      "feature.nic.desc": "自动扫描全部活跃网卡，也可锁定指定网卡，只显示同网段设备，避免虚拟网卡与 VPN 干扰。",
      "feature.groups.title": "全员广播与自定义群组",
      "feature.groups.desc": "支持全员群发、创建专属群组、成员自动同步与退出群组，消息与文件精准投递到群内每一台设备。",
      "feature.files.title": "任意文件与完整文件夹",
      "feature.files.desc": "超大文件与整个目录流式传输，保留目录结构与空目录；实时显示进度与速度，支持取消与确认接收。",
      "feature.clipboard.title": "拖拽与剪贴板直达",
      "feature.clipboard.desc": "桌面端支持拖入任意文件与文件夹，<code>Ctrl+V</code> 粘贴文字、截图、文件与文件夹，一步发送。",
      "feature.tray.title": "系统托盘与消息通知",
      "feature.tray.desc": "关闭到系统托盘后台常驻，支持开机自启；新消息与文件到达时弹出系统通知，不打扰、不漏接。",
      "feature.cross.title": "全平台协议互通",
      "feature.cross.desc": "桌面端基于 Tauri 2（Windows 单文件 EXE / Linux deb 与 AppImage），安卓端 Kotlin + 系统 WebView，与桌面端同协议互通。",
      "feature.privacy.title": "私密直连，不进云端",
      "feature.privacy.desc": "没有中心服务器与账号体系，文字、文件与文件夹只在局域网设备之间点对点传输，不收集任何数据。",
      "screens.eyebrow": "界面预览",
      "screens.title": "看看它有多顺手",
      "screens.subtitle": "实际界面一览：单聊、群组、文件与文件夹传输、网卡切换都在一个窗口里完成。",
      "screens.desktopLight": "桌面端 · 聊天与文件传输",
      "screens.desktopDark": "桌面端 · 文件与文件夹进度",
      "screens.mobileLight": "安卓端 · 移动聊天与接收",
      "screens.mobileDark": "安卓端 · 文件传输列表",
      "download.eyebrow": "下载",
      "download.title": "下载 LanDrop v{v}",
      "download.subtitle": "选择一个平台开始使用。桌面端单文件免安装；Linux 提供 deb 与 AppImage 两种安装包；所有文件均托管于 GitHub Release。",
      "download.recommend": "推荐",
      "download.recommendLinux": "Linux 首选",
      "download.win.os": "Windows x64",
      "download.win.req": "Windows 10 / 11 · 单文件免安装",
      "download.win.size": "4.3 MB",
      "download.win.btn": "下载 Windows 版",
      "download.android.os": "Android 8.0+",
      "download.android.req": "通用签名 APK · API 26+",
      "download.android.size": "2.7 MB",
      "download.android.btn": "下载 Android 版",
      "download.deb.os": "Linux x64 · deb",
      "download.deb.req": "Ubuntu 22.04+ / Debian 12+ · 依赖自动补齐",
      "download.deb.size": "1.8 MB",
      "download.deb.btn": "下载 deb 安装包",
      "download.linux.os": "Linux x64 · AppImage",
      "download.linux.req": "免安装 · 赋予执行权限即可运行",
      "download.linux.size": "3.2 MB",
      "download.linux.btn": "下载 AppImage",
      "download.note": "核验文件完整性：下载后请将文件 SHA-256 与卡片上的值比对；Linux 安装 deb 用 sudo apt install ./LanDrop-0.4.7-amd64.deb，AppImage 首次运行需 chmod +x。",
      "download.allReleases": "查看全部版本与发布说明",
      "copy.title": "复制",
      "start.eyebrow": "快速上手",
      "start.title": "三步开始传输",
      "start.subtitle": "无需注册、无需配置服务器，打开即用。",
      "start.step1.title": "运行 LanDrop",
      "start.step1.desc": "在同一局域网的多台设备上运行 LanDrop。Windows 下载单文件 EXE 直接打开，Linux 装 deb 或运行 AppImage；安卓端安装 APK 即可。",
      "start.step2.title": "自动发现或手动直连",
      "start.step2.desc": "设备会自动出现在列表中；若路由器开启了 AP 隔离，点击「+」输入对方 IP 与端口 45455 即可直连。",
      "start.step3.title": "发消息与文件",
      "start.step3.desc": "选择设备或群组，输入文字、拖入文件 / 文件夹或按 Ctrl+V 粘贴，接收方确认后立即开始传输。",
      "start.tip": "首次运行请允许 Windows 防火墙或安卓网络权限，确保 UDP 45454（发现）与 TCP 45455（传输）可通行。",
      "protocol.eyebrow": "协议与安全",
      "protocol.title": "只做局域网内的事",
      "protocol.subtitle": "LanDrop 不依赖任何云端服务：发现、直连、传输全部发生在你的局域网中。",
      "proto.tech.title": "通信协议",
      "proto.tech.k1": "设备发现",
      "proto.tech.v1": "UDP 组播 <code>239.255.77.88:45454</code> + 子网 / 全局广播",
      "proto.tech.k2": "消息与文件",
      "proto.tech.v2": "TCP <code>45455</code>：4 字节小端长度前缀 + UTF-8 JSON 帧，文件载荷紧随原始字节流",
      "proto.tech.k3": "网卡过滤",
      "proto.tech.v3": "自动模式扫描全部活跃网段；锁定网卡后仅显示同网段设备",
      "proto.tech.k4": "平台互通",
      "proto.tech.v4": "Windows / Linux / Android 共用同一套通信协议",
      "proto.sec.title": "隐私与安全",
      "proto.sec.k1": "无中心服务器",
      "proto.sec.v1": "不依赖云端与中继，设备之间点对点直传。",
      "proto.sec.k2": "不经外网",
      "proto.sec.v2": "数据只在同一局域网流动，断网环境同样可用。",
      "proto.sec.k3": "不收集数据",
      "proto.sec.v3": "无账号、无遥测、无广告；所有偏好仅保存在本机。",
      "proto.sec.k4": "路径安全校验",
      "proto.sec.v4": "文件名与相对路径净化、目录边界校验，拒绝路径穿越。",
      "proto.sec.k5": "开源可审计",
      "proto.sec.k5v": "完整源码托管在 GitHub，可自行审查与构建。",
      "faq.eyebrow": "常见问题",
      "faq.title": "你可能想知道",
      "faq.subtitle": "关于发现、传输与隐私的几个高频问题。",
      "faq.q1": "为什么看不到同一局域网的设备？",
      "faq.a1": "请确认两台设备连接同一网段 / Wi-Fi，并关闭路由器的 AP 隔离；首次运行需在防火墙中允许 LanDrop 通过 UDP 45454 与 TCP 45455。若仍无法发现，可点击「+」手动输入对方显示的 <code>IP:45455</code> 直连。",
      "faq.q2": "LanDrop 会把文件上传到服务器吗？",
      "faq.a2": "不会。LanDrop 没有中心服务器，也没有账号体系，所有聊天消息与文件只在局域网设备之间直接传输，数据不离开你的局域网。",
      "faq.q3": "支持多大的文件和文件夹？",
      "faq.a3": "支持任意大小的单个文件与完整文件夹（含多层子目录与空目录）。传输采用流式读写，不会将整个文件一次性载入内存。",
      "faq.q4": "支持哪些操作系统？",
      "faq.a4": "桌面端支持 Windows 10 / 11 x64（单文件 EXE）与 Linux x64（deb 包或免安装 AppImage，需要 glibc 2.34+，即 Ubuntu 22.04 / Debian 12 及更新发行版）；移动端支持 Android 8.0 及以上（APK）。三端使用同一套协议，可互相发现与传输。",
      "faq.q5": "桌面端和安卓端可以互相传输吗？",
      "faq.a5": "可以。桌面端与安卓端使用同一套通信协议（UDP 45454 发现 + TCP 45455 传输），在同一局域网内可自动发现并互传消息、文件与文件夹；无法自动发现时也可手动输入对方 IP 直连。",
      "footer.desc": "去中心化局域网聊天与文件快传工具",
      "footer.releases": "发布记录",
      "footer.version": "v{v}",
    },
    en: {
      "brand.tagline": "LAN Transfer",
      "nav.features": "Features",
      "nav.screens": "Preview",
      "nav.download": "Download",
      "nav.start": "Quick Start",
      "nav.protocol": "Protocol & Security",
      "nav.faq": "FAQ",
      "theme.title": "Switch appearance",
      "theme.light": "Light",
      "theme.dark": "Dark",
      "theme.auto": "Auto",
      "lang.title": "切换语言",
      "toast.copied": "SHA-256 copied to clipboard",
      "hero.badge": "v{v} out now · Download the latest release",
      "hero.title": "Zero-config<br/><span class=\"grad\">LAN chat & file transfer</span>",
      "hero.lead": "LanDrop lets Windows, Linux and Android devices on the same Wi-Fi discover each other automatically, chat instantly, and transfer files of any size and whole folders at direct LAN speed — no server, no internet, no sign-up.",
      "hero.winBtn": "Download for Windows",
      "hero.winSub": "Single EXE · 4.3 MB",
      "hero.linuxBtn": "Download for Linux",
      "hero.linuxSub": "deb / AppImage · 1.8 / 3.2 MB",
      "hero.androidBtn": "Download for Android",
      "hero.androidSub": "APK · 2.7 MB · Android 8.0+",
      "hero.chip1": "No sign-up",
      "hero.chip2": "No internet needed",
      "hero.chip3": "Direct LAN",
      "hero.chip4": "Open source",
      "dlm.winTitle": "Download for Windows",
      "dlm.winMeta": "Windows 10 / 11 x64",
      "dlm.linuxTitle": "Download for Linux",
      "dlm.linuxMeta": "Linux x64 · portable AppImage",
      "dlm.debTitle": "Download for Linux",
      "dlm.debMeta": "Linux x64 · deb package",
      "dlm.androidTitle": "Download for Android",
      "dlm.androidMeta": "Android 8.0+ · APK",
      "dlm.macTitle": "Download for Windows",
      "dlm.macSub": "No macOS build yet · pick another platform in the dropdown",
      "dlm.current": "Your system",
      "hero.floatA": "3 devices discovered",
      "hero.floatASub": "Same LAN · zero config",
      "hero.floatB": "12.0 MB/s",
      "hero.floatBSub": "Direct LAN · never in the cloud",
      "stats.platforms": "Platforms · Windows / Linux / Android",
      "stats.server": "Servers required · pure LAN direct",
      "stats.file": "Single portable file · no install",
      "stats.version": "Latest stable release · actively updated",
      "features.eyebrow": "Features",
      "features.title": "Built for LAN collaboration",
      "features.subtitle": "Device discovery, group chat and file transfer in one lightweight tool.",
      "feature.discover.title": "Automatic discovery",
      "feature.discover.desc": "Devices on the same subnet appear automatically via UDP broadcast / multicast <code>239.255.77.88:45454</code> — zero configuration.",
      "feature.nic.title": "Multi-NIC & VPN aware",
      "feature.nic.desc": "Scan all active adapters automatically or lock one adapter to show only devices on that subnet, keeping virtual NICs and VPNs out of the way.",
      "feature.groups.title": "Broadcast & custom groups",
      "feature.groups.desc": "Broadcast to everyone, create private groups with automatic member sync, and leave groups anytime — messages and files go exactly where intended.",
      "feature.files.title": "Any file, whole folders",
      "feature.files.desc": "Stream huge files and entire directories while preserving structure and empty folders, with live progress, speed, cancel and accept confirmation.",
      "feature.clipboard.title": "Drag, drop & paste",
      "feature.clipboard.desc": "On desktop drag in any files or folders, or press <code>Ctrl+V</code> to paste text, screenshots, files and folders in one step.",
      "feature.tray.title": "System tray & notifications",
      "feature.tray.desc": "Stay running in the system tray, start automatically on login, and get system notifications when new messages or files arrive — never miss a transfer.",
      "feature.cross.title": "Cross-platform protocol",
      "feature.cross.desc": "Desktop built on Tauri 2 (Windows portable EXE, Linux deb and AppImage) and Android built with Kotlin + WebView — they speak the same protocol and interoperate.",
      "feature.privacy.title": "Private direct transfer",
      "feature.privacy.desc": "No central server or accounts. Messages, files and folders travel peer-to-peer inside your LAN, and no data is collected.",
      "screens.eyebrow": "Preview",
      "screens.title": "See how it feels",
      "screens.subtitle": "A look at the real interface: one-on-one chat, groups, file & folder transfer and adapter switching in one window.",
      "screens.desktopLight": "Desktop · Chat & file transfer",
      "screens.desktopDark": "Desktop · Files & folder progress",
      "screens.mobileLight": "Android · Chat & receive on the go",
      "screens.mobileDark": "Android · File transfer list",
      "download.eyebrow": "Download",
      "download.title": "Download LanDrop v{v}",
      "download.subtitle": "Pick a platform to get started. The desktop app is a single portable file; Linux ships both a deb package and an AppImage; all files are hosted on GitHub Releases.",
      "download.recommend": "Recommended",
      "download.recommendLinux": "Best on Linux",
      "download.win.os": "Windows x64",
      "download.win.req": "Windows 10 / 11 · portable single file",
      "download.win.size": "4.3 MB",
      "download.win.btn": "Download for Windows",
      "download.android.os": "Android 8.0+",
      "download.android.req": "Signed universal APK · API 26+",
      "download.android.size": "2.7 MB",
      "download.android.btn": "Download for Android",
      "download.deb.os": "Linux x64 · deb",
      "download.deb.req": "Ubuntu 22.04+ / Debian 12+ · dependencies resolved by apt",
      "download.deb.size": "1.8 MB",
      "download.deb.btn": "Download deb package",
      "download.linux.os": "Linux x64 · AppImage",
      "download.linux.req": "Portable · just chmod +x and run",
      "download.linux.size": "3.2 MB",
      "download.linux.btn": "Download AppImage",
      "download.note": "Verify integrity: compare the downloaded file's SHA-256 with the value on its card; on Linux install the deb with sudo apt install ./LanDrop-0.4.7-amd64.deb, or chmod +x the AppImage before first launch.",
      "download.allReleases": "View all releases & release notes",
      "copy.title": "Copy",
      "start.eyebrow": "Quick Start",
      "start.title": "Start transferring in 3 steps",
      "start.subtitle": "No sign-up, no server setup — just open and go.",
      "start.step1.title": "Run LanDrop",
      "start.step1.desc": "Launch LanDrop on devices in the same LAN. On Windows open the single EXE, on Linux install the deb or run the AppImage, on Android install the APK.",
      "start.step2.title": "Discover or connect directly",
      "start.step2.desc": "Devices appear in the list automatically. If the router enables AP isolation, click “+” and enter the other device's IP with port 45455.",
      "start.step3.title": "Send messages & files",
      "start.step3.desc": "Pick a device or group, type a message, drag files / folders or press Ctrl+V — the receiver confirms and the transfer begins.",
      "start.tip": "On first launch, allow LanDrop through Windows Firewall or Android network permissions so UDP 45454 (discovery) and TCP 45455 (transfer) can pass.",
      "protocol.eyebrow": "Protocol & Security",
      "protocol.title": "It only does LAN — by design",
      "protocol.subtitle": "LanDrop relies on no cloud service: discovery, connections and transfers all stay inside your LAN.",
      "proto.tech.title": "Protocol",
      "proto.tech.k1": "Discovery",
      "proto.tech.v1": "UDP multicast <code>239.255.77.88:45454</code> + subnet / global broadcast",
      "proto.tech.k2": "Messages & files",
      "proto.tech.v2": "TCP <code>45455</code>: 4-byte little-endian length prefix + UTF-8 JSON frames, raw file bytes follow the frame",
      "proto.tech.k3": "Adapter filter",
      "proto.tech.v3": "Auto mode scans all active subnets; a locked adapter shows only devices on that subnet",
      "proto.tech.k4": "Interoperability",
      "proto.tech.v4": "Windows / Linux / Android share the same wire protocol",
      "proto.sec.title": "Privacy & Security",
      "proto.sec.k1": "No central server",
      "proto.sec.v1": "No cloud or relay — devices connect and transfer peer-to-peer.",
      "proto.sec.k2": "No internet involved",
      "proto.sec.v2": "Data stays inside your LAN and works even without internet access.",
      "proto.sec.k3": "No data collection",
      "proto.sec.v3": "No accounts, no telemetry, no ads; all preferences stay on this device.",
      "proto.sec.k4": "Path safety",
      "proto.sec.v4": "File names and relative paths are sanitized with directory boundary checks to block traversal.",
      "proto.sec.k5": "Open source",
      "proto.sec.k5v": "Full source is hosted on GitHub for you to audit and build.",
      "faq.eyebrow": "FAQ",
      "faq.title": "Good to know",
      "faq.subtitle": "Common questions about discovery, transfer and privacy.",
      "faq.q1": "Why can't I see devices on the same LAN?",
      "faq.a1": "Make sure both devices are on the same subnet / Wi-Fi and AP isolation is off. On first launch, allow LanDrop through the firewall for UDP 45454 and TCP 45455. If discovery still fails, click “+” and enter the other device's <code>IP:45455</code> to connect directly.",
      "faq.q2": "Does LanDrop upload files to a server?",
      "faq.a2": "No. LanDrop has no central server and no accounts. Chats and files travel directly between devices in your LAN and never leave it.",
      "faq.q3": "How large can files and folders be?",
      "faq.a3": "Any file size and whole folders — including nested subdirectories and empty folders — are supported. Transfers are streamed and never load the entire file into memory.",
      "faq.q4": "Which operating systems are supported?",
      "faq.a4": "Desktop: Windows 10 / 11 x64 (single EXE) and Linux x64 (deb package or portable AppImage, glibc 2.34+ — Ubuntu 22.04 / Debian 12 or newer). Mobile: Android 8.0+ (APK). All three platforms speak the same protocol and can discover and transfer to each other.",
      "faq.q5": "Can desktop and Android devices transfer to each other?",
      "faq.a5": "Yes. Desktop and Android share the same wire protocol (UDP 45454 discovery + TCP 45455 transfer), so they auto-discover and exchange messages, files and folders on the same LAN — or connect directly by IP when discovery is unavailable.",
      "footer.desc": "Decentralized LAN chat & file transfer",
      "footer.releases": "Releases",
      "footer.version": "v{v}",
    },
  };

  const latest = {
    tag: "0.4.7",
    htmlUrl: "https://github.com/wangchenge6/LanDrop/releases/latest",
    assets: {
      exe: { name: "LanDrop-0.4.7-x64.exe", size: 4433920, url: "https://github.com/wangchenge6/LanDrop/releases/latest/download/LanDrop-0.4.7-x64.exe", sha256: "03ff46e5b5c1e80125ef3e89c5e67c8e33f4ea5eebc84cabbd26fd109e4d56a2" },
      apk: { name: "LanDrop-0.4.7-universal.apk", size: 2741016, url: "https://github.com/wangchenge6/LanDrop/releases/latest/download/LanDrop-0.4.7-universal.apk", sha256: "a2454d6edc39eb3ecde18290428e36e066aa092782199436cd46c5f86b9ed921" },
      deb: { name: "LanDrop-0.4.7-amd64.deb", size: 1900168, url: "https://github.com/wangchenge6/LanDrop/releases/latest/download/LanDrop-0.4.7-amd64.deb", sha256: "0dc79ca580cfd80c07eb57b3bc7c84db8e39e21e79d74208df6013165caf5d09" },
      appimage: { name: "LanDrop-0.4.7-amd64.AppImage", size: 3262968, url: "https://github.com/wangchenge6/LanDrop/releases/latest/download/LanDrop-0.4.7-amd64.AppImage", sha256: "13d5a047ddd0a59b21628e0706e93118823aee84b1cd069d8c9f3db042636f83" },
    },
  };

  function fmtSize(bytes) {
    const n = Number(bytes) || 0;
    return (n / 1e6).toFixed(1) + " MB";
  }

  // ---------- 智能下载按钮：自动识别当前系统，右侧箭头展开全部平台 ----------
  const DL_PLATFORMS = {
    windows: { asset: "exe", icon: "win", titleKey: "dlm.winTitle", metaKey: "dlm.winMeta" },
    "linux-appimage": { asset: "appimage", icon: "linux", titleKey: "dlm.linuxTitle", metaKey: "dlm.linuxMeta" },
    "linux-deb": { asset: "deb", icon: "linux", titleKey: "dlm.debTitle", metaKey: "dlm.debMeta" },
    android: { asset: "apk", icon: "android", titleKey: "dlm.androidTitle", metaKey: "dlm.androidMeta" },
  };
  const DL_ICONS = {
    win: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 5.5 10.2 4.5v7H3v-6zM11.3 4.3 21 3v8.5h-9.7V4.3zM3 12.5h7.2v7L3 18.5v-6zM11.3 12.5H21V21l-9.7-1.3v-7.2z"/></svg>',
    linux: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2c2.2 0 3.7 1.8 3.7 4.3 0 1.2-.3 2-.3 2.9.4.7 1.1 1.4 1.8 2.5 1.1 1.7 1.7 2.8 2 4.4.2 1 .1 1.8-.6 2.3-.5.3-1.2.3-2 .2-.7.9-2.2 1.4-4.6 1.4s-3.9-.5-4.6-1.4c-.8.1-1.5.1-2-.2-.7-.5-.8-1.3-.6-2.3.3-1.6.9-2.7 2-4.4.7-1.1 1.4-1.8 1.8-2.5 0-.9-.3-1.7-.3-2.9C8.3 3.8 9.8 2 12 2zm-2.4 4.1c-.5 0-.9.5-.9 1.1s.4 1.1.9 1.1.9-.5.9-1.1-.4-1.1-.9-1.1zm4.8 0c-.5 0-.9.5-.9 1.1s.4 1.1.9 1.1.9-.5.9-1.1-.4-1.1-.9-1.1zM12 9.2c-.9 0-1.8.4-1.8.8 0 .3.7.6 1.8.6s1.8-.3 1.8-.6c0-.4-.9-.8-1.8-.8zm-2.7 8.4c-.3 1.1-.8 1.9-1.5 2.4-.3.2-.2.5.2.4 1-.2 1.9-.8 2.5-1.7l.3-.5-1.5-.6zm5.4 0-.1.6 2.2 1c.5.2.6-.1.3-.4-.6-.5-1.1-1.3-1.4-2.2l-1 1z"/></svg>',
    android: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7.2 3.7 8.5 6a6.6 6.6 0 0 1 7 0l1.3-2.3a.6.6 0 0 1 .8-.2.6.6 0 0 1 .2.8l-1.2 2.2A6.2 6.2 0 0 1 19 11H5a6.2 6.2 0 0 1 2.4-4.5L6.2 4.3a.6.6 0 0 1 .2-.8.6.6 0 0 1 .8.2zM8.5 19.5a1 1 0 0 1-1-1v-6h9v6a1 1 0 0 1-1 1H14v1.8a1 1 0 0 1-2 0v-1.8h-1v1.8a1 1 0 0 1-2 0v-1.8h-.5zM7 11.5a.8.8 0 1 0 0 1.6.8.8 0 0 0 0-1.6zm10 0a.8.8 0 1 0 0 1.6.8.8 0 0 0 0-1.6zM5 11.8a.6.6 0 0 1 .6.6v4.2a.6.6 0 0 1-1.2 0v-4.2a.6.6 0 0 1 .6-.6zm14 0a.6.6 0 0 1 .6.6v4.2a.6.6 0 0 1-1.2 0v-4.2a.6.6 0 0 1 .6-.6z"/></svg>',
  };

  function detectPlatformKey() {
    const ua = navigator.userAgent || "";
    const platform = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || "";
    if (/android/i.test(ua)) return "android";
    if (/win/i.test(platform) || /windows/i.test(ua)) return "windows";
    if (/mac/i.test(platform) || /mac os x|macintosh/i.test(ua)) return "mac";
    if (/linux|x11|ubuntu|fedora|debian/i.test(platform + " " + ua)) return "linux-appimage";
    return "windows";
  }

  let detectedPlatform = "";

  function updateDownloadButton() {
    const main = document.getElementById("dlMain");
    if (!main) return;
    if (!detectedPlatform) detectedPlatform = detectPlatformKey();
    const isMac = detectedPlatform === "mac";
    const key = isMac ? "windows" : detectedPlatform;
    const conf = DL_PLATFORMS[key] || DL_PLATFORMS.windows;
    const info = latest.assets[conf.asset] || {};

    main.setAttribute("data-download", conf.asset);
    if (info.url) main.href = info.url;

    const titleEl = document.getElementById("dlMainTitle");
    if (titleEl) titleEl.textContent = isMac ? t("dlm.macTitle") : t(conf.titleKey);

    const subEl = document.getElementById("dlMainSub");
    if (subEl) {
      const size = info.size > 0 ? fmtSize(info.size) : "";
      subEl.textContent = isMac
        ? t("dlm.macSub")
        : [t(conf.metaKey), size].filter(Boolean).join(" · ");
    }

    const iconEl = document.getElementById("dlMainIcon");
    if (iconEl) iconEl.innerHTML = DL_ICONS[conf.icon] || DL_ICONS.win;

    document.querySelectorAll("[data-dl-item]").forEach((el) => {
      const chip = el.querySelector(".dl-menu-current");
      if (chip) chip.classList.toggle("show", !isMac && el.dataset.dlItem === key);
    });
  }

  function setDlMenu(open) {
    const menu = document.getElementById("dlMenu");
    const toggle = document.getElementById("dlToggle");
    if (!menu || !toggle) return;
    menu.classList.toggle("open", open);
    toggle.setAttribute("aria-expanded", String(open));
  }

  (function initDownloadSplit() {
    const toggle = document.getElementById("dlToggle");
    const menu = document.getElementById("dlMenu");
    if (!toggle || !menu) return;
    toggle.addEventListener("click", (e) => {
      e.stopPropagation();
      setDlMenu(!menu.classList.contains("open"));
    });
    menu.querySelectorAll(".dl-menu-item").forEach((a) => {
      a.addEventListener("click", () => setDlMenu(false));
    });
    document.addEventListener("click", (e) => {
      if (!menu.classList.contains("open")) return;
      if (menu.contains(e.target) || toggle.contains(e.target)) return;
      setDlMenu(false);
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") setDlMenu(false);
    });
  })();

  function applyLatest() {
    document.querySelectorAll("[data-latest-tag]").forEach((node) => {
      node.textContent = "v" + latest.tag;
    });
    const badge = document.getElementById("releaseBadge");
    if (badge) badge.href = latest.htmlUrl || ("https://github.com/wangchenge6/LanDrop/releases/tag/v" + latest.tag);
    for (const key of Object.keys(latest.assets)) {
      const info = latest.assets[key];
      document.querySelectorAll(`[data-download="${key}"]`).forEach((a) => { if (info.url) a.href = info.url; });
      document.querySelectorAll(`[data-asset-file="${key}"]`).forEach((n) => { if (info.name) n.textContent = info.name; });
      document.querySelectorAll(`[data-asset-size="${key}"]`).forEach((n) => { n.textContent = info.size > 0 ? fmtSize(info.size) : "—"; });
      document.querySelectorAll(`[data-asset-sha="${key}"]`).forEach((n) => {
        const row = n.closest(".hash-row");
        if (info.sha256) {
          n.textContent = info.sha256;
          if (row) row.style.display = "";
          document.querySelectorAll(`[data-copy-for="${key}"]`).forEach((b) => { b.dataset.copy = info.sha256; });
        } else if (row) {
          row.style.display = "none";
        }
      });
    }
    updateDownloadButton();
  }

  async function loadLatest() {
    try {
      const res = await fetch("/api/latest", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (!data || !data.tag || !Array.isArray(data.assets)) return;
      const pick = (re) => data.assets.find((a) => re.test(a.name || ""));
      latest.tag = String(data.tag).replace(/^v/i, "");
      if (data.htmlUrl) latest.htmlUrl = data.htmlUrl;
      document.documentElement.dataset.latest = latest.tag;
      const exe = pick(/\.exe$/i);
      const apk = pick(/\.apk$/i);
      const deb = pick(/\.deb$/i);
      const appimage = pick(/\.AppImage$/i);
      if (exe) latest.assets.exe = exe;
      if (apk) latest.assets.apk = apk;
      if (deb) latest.assets.deb = deb;
      if (appimage) latest.assets.appimage = appimage;
      applyStaticI18n();
    } catch {}
  }

  const THEME_KEY = "landrop.site.theme";
  const LANG_KEY = "landrop.site.lang";
  const THEME_VALUES = ["light", "dark", "auto"];
  const LANG_VALUES = ["zh", "en"];

  function readPref(key, values, fallback) {
    try {
      const v = localStorage.getItem(key);
      if (v && values.includes(v)) return v;
    } catch {}
    return fallback;
  }

  let themePref = readPref(THEME_KEY, THEME_VALUES, "auto");
  let lang = readPref(LANG_KEY, LANG_VALUES, ((navigator.language || "zh").toLowerCase().startsWith("zh") ? "zh" : "en"));
  const darkMedia = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;

  function t(key) {
    const dict = I18N[lang] || I18N.zh;
    let s = dict[key];
    if (s === undefined) s = I18N.zh[key] !== undefined ? I18N.zh[key] : key;
    return s.replace(/{v}/g, latest.tag);
  }

  function resolvedTheme() {
    if (themePref === "auto") return darkMedia && darkMedia.matches ? "dark" : "light";
    return themePref;
  }

  function applyTheme() {
    const resolved = resolvedTheme();
    document.documentElement.dataset.theme = resolved;
    document.documentElement.style.colorScheme = resolved;
    const btn = document.getElementById("themeBtn");
    if (btn) {
      btn.dataset.pref = themePref;
      const label = document.getElementById("themeLabel");
      if (label) label.textContent = t("theme." + themePref);
      btn.title = `${t("theme.title")} (${t("theme." + themePref)})`;
      btn.setAttribute("aria-label", t("theme.title"));
    }
    const heroShot = document.getElementById("heroShot");
    if (heroShot) {
      const nextSrc = resolved === "dark" ? "img/app-desktop-dark.jpg" : "img/app-desktop-light.jpg";
      if (!heroShot.getAttribute("src") || !heroShot.getAttribute("src").endsWith(nextSrc)) {
        heroShot.setAttribute("src", nextSrc);
      }
    }
  }

  function applyStaticI18n() {
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
    document.title = lang === "zh" ? "LanDrop · 局域网零配置快传" : "LanDrop · Zero-config LAN Transfer";
    document.querySelectorAll("[data-i18n]").forEach((node) => {
      node.textContent = t(node.dataset.i18n);
    });
    document.querySelectorAll("[data-i18n-html]").forEach((node) => {
      node.innerHTML = t(node.dataset.i18nHtml);
    });
    document.querySelectorAll("[data-i18n-title]").forEach((node) => {
      node.title = t(node.dataset.i18nTitle);
    });
    const langBtn = document.getElementById("langBtn");
    if (langBtn) {
      langBtn.textContent = lang === "zh" ? "EN" : "中文";
      langBtn.title = t("lang.title");
      langBtn.setAttribute("aria-label", t("lang.title"));
    }
    applyTheme();
    applyLatest();
  }

  function setThemePref(next) {
    if (!THEME_VALUES.includes(next)) return;
    themePref = next;
    try { localStorage.setItem(THEME_KEY, next); } catch {}
    applyTheme();
  }

  function setLanguage(next) {
    if (!LANG_VALUES.includes(next)) return;
    lang = next;
    try { localStorage.setItem(LANG_KEY, next); } catch {}
    applyStaticI18n();
  }

  // Theme button cycles light → dark → auto
  document.getElementById("themeBtn").addEventListener("click", () => {
    const next = themePref === "light" ? "dark" : themePref === "dark" ? "auto" : "light";
    setThemePref(next);
  });

  // Language toggle
  document.getElementById("langBtn").addEventListener("click", () => {
    setLanguage(lang === "zh" ? "en" : "zh");
  });

  if (darkMedia) {
    const onSchemeChange = () => { if (themePref === "auto") applyTheme(); };
    if (darkMedia.addEventListener) darkMedia.addEventListener("change", onSchemeChange);
    else if (darkMedia.addListener) darkMedia.addListener(onSchemeChange);
  }

  // Header shadow on scroll
  const header = document.getElementById("siteHeader");
  const onScroll = () => header.classList.toggle("scrolled", window.scrollY > 8);
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  // Mobile menu
  const menuBtn = document.getElementById("menuBtn");
  const nav = document.getElementById("siteNav");
  menuBtn.addEventListener("click", () => {
    const open = nav.classList.toggle("open");
    menuBtn.setAttribute("aria-expanded", open ? "true" : "false");
  });
  nav.querySelectorAll("a").forEach((a) => a.addEventListener("click", () => {
    nav.classList.remove("open");
    menuBtn.setAttribute("aria-expanded", "false");
  }));
  document.addEventListener("click", (e) => {
    if (!nav.classList.contains("open")) return;
    if (nav.contains(e.target) || menuBtn.contains(e.target)) return;
    nav.classList.remove("open");
    menuBtn.setAttribute("aria-expanded", "false");
  });

  // Copy SHA-256
  let toastTimer = null;
  function showToast(msg) {
    const toast = document.getElementById("toast");
    toast.textContent = msg;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 1800);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand("copy"); } catch {}
      ta.remove();
      return ok;
    }
  }

  document.querySelectorAll(".copy-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const ok = await copyText(btn.dataset.copy || "");
      if (ok) showToast(t("toast.copied"));
    });
  });

  // Scroll reveal
  const revealNodes = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("visible");
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });
    revealNodes.forEach((n) => io.observe(n));
  } else {
    revealNodes.forEach((n) => n.classList.add("visible"));
  }

  applyStaticI18n();
  loadLatest();
})();
