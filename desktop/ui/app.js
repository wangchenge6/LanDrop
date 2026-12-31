(() => {
  const { invoke } = window.__TAURI__.core;
  const { listen } = window.__TAURI__.event;

  const GROUP_ALL_ID = "__all__";
  const GROUP_PREFIX = "group:";
  const AVATAR_COLORS = [
    "#2563eb", "#0891b2", "#059669", "#7c3aed",
    "#db2777", "#ea580c", "#4f46e5", "#0d9488",
  ];
  const STATUS_RANK = {
    pending: 1,
    transferring: 2,
    completed: 3,
    declined: 3,
    cancelled: 3,
    failed: 3,
  };

  const I18N = {
    zh: {
      "app.title": "LanDrop - 局域网快传",
      "brand.sub": "局域网快传",
      "status.online": "在线",
      "status.onlineTitle": "正在通过局域网 UDP 广播/组播自动发现",
      "self.dblclickRename": "双击修改本机名称",
      "self.multi": "多开",
      "self.multiTitle": "检测到本机已运行主实例，当前为独立会话",
      "self.rename": "修改本机名称",
      "self.namePlaceholder": "输入设备名称",
      "self.copyAddrTitle": "点击复制本机地址",
      "self.addrTitle": "点击复制地址\n{mode}\n本机 IP: {ips}\nTCP 端口: {port} · UDP 发现端口: {dport}",
      "nic.rowTitle": "多网卡或连接 VPN 时，可切换并锁定双方共同所在的局域网网卡",
      "nic.selectAria": "选择网卡",
      "nic.autoAll": "自动（全部网卡）",
      "nic.autoAllN": "自动（全部网卡 · {n}）",
      "nic.virtualTag": " [虚拟]",
      "nic.vpnTag": " [虚拟网络]",
      "nic.lockedMode": "已锁定网卡: {nic}",
      "nic.autoMode": "网卡模式: 自动（全部网卡）",
      "list.title": "会话与设备",
      "list.createGroupTitle": "创建群组",
      "list.addPeerTitle": "手动输入 IP 添加设备",
      "list.refreshTitle": "立即重新扫描局域网",
      "footer.saveDir": "接收目录",
      "footer.saveDirTitle": "打开接收目录",
      "footer.settings": "设置",
      "footer.settingsTitle": "打开设置",
      "common.save": "保存",
      "common.saveEnter": "保存 (Enter)",
      "common.cancel": "取消",
      "common.cancelEsc": "取消 (Esc)",
      "common.close": "关闭",
      "common.clear": "清空",
      "common.remove": "移除",
      "common.thisDevice": "本机",
      "common.offlineDevice": "离线设备",
      "common.group": "群组",
      "common.device": "设备",
      "common.online": "在线",
      "common.offline": "已离线",
      "welcome.title": "局域网零配置快传",
      "welcome.descHtml": "无需服务器、不经外网。在同一局域网的其他 Windows / Linux 电脑上运行 <strong>LanDrop</strong>，即可自动发现、建群聊天并高速互传任意文件与文件夹。",
      "welcome.tip1Title": "1. 文件与文件夹",
      "welcome.tip1Desc": "支持多选、整夹流式传输、拖拽与 Ctrl+V 粘贴截图/文件",
      "welcome.tip2Title": "2. 自由建群",
      "welcome.tip2Desc": "支持单聊、全员广播或创建自定义群组并自动同步成员",
      "welcome.tip3Title": "3. 多网卡与托盘",
      "welcome.tip3Desc": "支持手动切换网卡、后台托盘常驻与消息提醒",
      "welcome.manualIp": "手动输入 IP",
      "welcome.openDir": "打开接收目录",
      "chat.sendFile": "发文件",
      "chat.sendFileTitle": "选择文件发送",
      "chat.sendFolder": "发文件夹",
      "chat.sendFolderTitle": "选择文件夹发送",
      "chat.manageGroup": "群管理",
      "chat.manageGroupTitle": "管理群组名称与成员",
      "chat.clear": "清空",
      "chat.clearTitle": "清空当前会话显示记录（不会删除已保存文件）",
      "chat.emptyLine1": "还没有消息记录",
      "chat.emptyLine2": "输入文字开始聊天，可直接 Ctrl+V 粘贴截图/文件，或拖入任意文件与文件夹",
      "chat.attachTitle": "选择文件（支持多选）",
      "chat.attachAria": "选择文件",
      "chat.attachFolderTitle": "选择文件夹（支持多选）",
      "chat.attachFolderAria": "选择文件夹",
      "chat.send": "发送",
      "chat.inputPlaceholder": "输入消息，Enter 发送，Ctrl+V 粘贴文字/截图/文件",
      "chat.waitOnline": "等待其他设备上线后即可群发",
      "chat.groupNoOnline": "群内暂无其他在线成员",
      "chat.peerOffline": "对方已离线，无法发送新消息或文件",
      "chat.peerOfflineDesc": "设备当前离线，仅可查看历史记录或打开已接收文件",
      "allRoom.name": "全部在线设备",
      "allRoom.preview": "群发消息或文件给所有人",
      "allRoom.subtitle": "发送的消息、文件与文件夹将同时投递给当前所有在线设备",
      "allRoom.onlineTag": "{n} 台在线",
      "allRoom.noDevices": "暂无设备",
      "groups.mine": "我的群组 ({n})",
      "groups.summary": "{total} 位成员 · {online} 人在线",
      "groups.onlineTag": "{a}/{b} 在线",
      "groups.memberPrefix": "成员：{names}",
      "groups.sep": "、",
      "online.title": "在线设备 ({n})",
      "online.searching": "正在搜索局域网设备...",
      "online.searchingDesc": "请在另一台电脑运行 LanDrop，并在防火墙弹窗中点击“允许访问”。",
      "online.addManual": "手动输入 IP 添加",
      "offline.title": "离线会话",
      "peer.manualTag": "直连",
      "peer.manualTitle": "手动添加或 TCP 直连发现",
      "peer.removeTitle": "移除设备",
      "peer.direct": "直连",
      "peer.unknown": "未知设备",
      "peer.ipTitle": "当前使用: {ip}\n全部候选 IP: {ips}",
      "count.devices": "{n} 台",
      "preview.folder": "文件夹",
      "preview.file": "文件",
      "badge.pendingTitle": "{n} 个待接收",
      "dir.openTitle": "打开接收目录\n{dir}",
      "file.emptyFolder": "空文件夹",
      "file.filesCount": "{n} 个文件",
      "file.dirTransferring": "{count} 个文件 · {transferred} / {total}",
      "file.dirSize": "{count} 个文件 · {size}",
      "file.statusWaitingPeer": "等待对方确认接收...",
      "file.statusWaitingFolder": "等待你确认接收文件夹",
      "file.statusWaiting": "等待你确认接收",
      "file.statusSending": "发送中",
      "file.statusReceiving": "接收中",
      "file.statusSent": "发送完成",
      "file.statusReceived": "接收完成",
      "file.statusDeclinedPeer": "对方已拒绝",
      "file.statusDeclined": "已拒绝",
      "file.statusCancelled": "已取消",
      "file.statusFailed": "传输失败",
      "file.progress": "{state} · {pct}%",
      "file.decline": "拒绝",
      "file.accept": "接收",
      "file.cancel": "取消",
      "file.openFolder": "打开文件夹",
      "file.openFile": "打开文件",
      "file.openLocation": "打开位置",
      "msg.sentTo": "发送给 {name}",
      "msg.unknownDevice": "未知设备",
      "msg.delivered": "已送达",
      "msg.deliveredCount": "已送达 {n}",
      "msg.deliveredPartial": "已送达 {d}/{t}",
      "msg.deliveredOffline": "已送达 {n}（{offline} 人离线）",
      "msg.deliveredPartialOffline": "已送达 {d}/{t}（{offline} 人离线）",
      "msg.failed": "发送失败",
      "bundle.titleFiles": "{n} 个文件",
      "bundle.titleFolders": "{n} 个文件夹",
      "bundle.titleMixed": "{f} 个文件 · {d} 个文件夹",
      "bundle.moreFiles": "还有 {n} 项...",
      "bundle.acceptAll": "一键接收",
      "bundle.acceptAllLong": "一键接收全部",
      "bundle.declineAll": "全部拒绝",
      "bundle.cancelAll": "全部取消",
      "bundle.viewDetails": "查看详情",
      "bundle.openDir": "打开目录",
      "bundle.waitingPeer": "等待对方确认 · {n} 项",
      "bundle.waitingPeerGroup": "等待对方确认 · {d}/{t}",
      "bundle.waitingIn": "等待你接收 · {n} 项",
      "bundle.sending": "发送中 · {pct}%",
      "bundle.receiving": "接收中 · {pct}%",
      "bundle.sentAll": "已发送 · {c}/{t} 项",
      "bundle.receivedAll": "已接收 · {c}/{t} 项",
      "bundle.partialSent": "部分完成 · {c}/{t} 项",
      "bundle.partialReceived": "部分接收 · {c}/{t} 项",
      "bundle.declinedAll": "已全部拒绝",
      "bundle.declinedPeer": "对方已全部拒绝",
      "bundle.cancelledAll": "已全部取消",
      "bundle.failedAll": "传输失败",
      "bundle.clickHint": "点击查看列表",
      "bundle.itemCount": "共 {n} 项 · {size}",
      "bundle.itemSending": "发送中 {pct}%",
      "bundle.itemReceiving": "接收中 {pct}%",
      "bundle.itemWaiting": "等待接收",
      "bundle.itemWaitingPeer": "等待确认",
      "bundle.itemSent": "已发送",
      "bundle.itemReceived": "已接收",
      "bundle.itemDeclined": "已拒绝",
      "bundle.itemDeclinedPeer": "对方已拒绝",
      "bundle.itemCancelled": "已取消",
      "bundle.itemFailed": "失败",
      "settings.about": "关于",
      "settings.website": "官网",
      "settings.github": "GitHub",
      "settings.visit": "访问",
      "notif.receivedBatchTitle": "{name} 发来 {n} 个项目",
      "notif.receivedBatchDetail": "点击卡片可查看详情或一键接收",
      "notif.autoBatchTitle": "已自动接收 {n} 个项目",
      "notif.autoBatchDetail": "{name} 发来的文件已保存到接收目录",
      "toast.targetUnavailable": "当前目标不可发送（设备离线或暂无在线成员）",
      "toast.selectTargetFirst": "请先在左侧选择目标设备或群组",
      "toast.nameEmpty": "设备名称不能为空",
      "toast.nameChanged": "设备名称已改为「{name}」",
      "toast.addrCopied": "已复制地址：{addr}",
      "toast.sendFailed": "发送失败",
      "toast.nicSwitched": "已切换网卡：{nic}",
      "toast.nicAuto": "已切换为自动（全部网卡）",
      "toast.refreshed": "已重新发送局域网扫描请求",
      "toast.autoAcceptOn": "已开启自动接收文件",
      "toast.autoAcceptOff": "已切换为手动确认接收",
      "toast.notifyOn": "已开启消息通知",
      "toast.notifyOff": "已关闭消息通知",
      "toast.closeToTrayOn": "关闭窗口时将最小化到系统托盘",
      "toast.closeToTrayOff": "关闭窗口时将直接退出程序",
      "toast.autoStartOn": "已开启开机自启",
      "toast.autoStartOff": "已关闭开机自启",
      "toast.saveDirUpdated": "接收文件夹已更新",
      "toast.groupUpdated": "群组「{name}」已更新",
      "toast.groupCreated": "已创建群组「{name}」",
      "toast.groupLeft": "已退出群组",
      "toast.connected": "已连接「{name}」",
      "toast.initFailed": "初始化失败: {err}",
      "settings.title": "设置",
      "settings.nav.general": "通用",
      "settings.nav.transfer": "传输与存储",
      "settings.nav.network": "网络与组网",
      "settings.nav.about": "关于",
      "settings.nic": "网卡选择",
      "settings.nicDesc": "自动模式扫描全部物理网卡与虚拟网卡（VPN / WireGuard / ZeroTier / Tailscale 等）；锁定后仅与所选网段及路由互通",
      "settings.vpnTitle": "虚拟网络",
      "settings.vpnDesc": "虚拟网络（如 WireGuard / ZeroTier / Tailscale 等）的三层隧道会丢弃组播/广播，LanDrop 将自动通过 UDP 单播与 TCP 45455 探测对端并保持在线。",
      "settings.vpnActive": "已启用 · {n} 个虚拟网络",
      "settings.vpnIdle": "未检测到虚拟网络",
      "settings.vpnEmpty": "当前未检测到虚拟网络网卡（如 WireGuard / ZeroTier / Tailscale / OpenVPN 等）。连接后点“立即扫描”即可。",
      "settings.vpnRoutes": "路由：{routes}",
      "settings.vpnRescan": "立即扫描",
      "settings.fwTitle": "系统防火墙",
      "settings.fwDesc": "放行 TCP 45455 / UDP 45454 入站规则（覆盖公用/专用/虚拟网络），解决扫不到设备或无法连接的问题。",
      "settings.fwChecking": "检测中...",
      "settings.fwOk": "已放行",
      "settings.fwNeedsRepair": "需修复",
      "settings.fwInactive": "未开启",
      "settings.fwUnknown": "待确认",
      "settings.fwRecheck": "重新检测",
      "settings.fwRepair": "一键修复",
      "settings.fwRepairing": "修复中...",
      "settings.fwDetailPorts": "{backend} · TCP {tcp}：{tcpSt} · UDP {udp}：{udpSt}",
      "settings.fwDetailInactive": "{backend} · 防火墙当前未启用，无需放行",
      "settings.fwDetailBlock": "{backend} · 检测到公用网络拦截规则（Block），请点击“一键修复”清除并放行",
      "settings.fwDetailUnknown": "{backend} · 非管理员无法读取当前规则，若连接失败请点击“一键修复”",
      "settings.fwCopyCmd": "复制命令",
      "settings.fwAllowed": "已放行",
      "settings.fwBlocked": "未放行",
      "toast.fwRepaired": "防火墙规则已修复，正在重新扫描局域网",
      "toast.fwCancelled": "已取消管理员授权",
      "toast.fwNoPkexec": "未找到 pkexec，请复制下方命令在终端执行",
      "toast.fwCopied": "已复制修复命令",
      "settings.localIps": "本机地址",
      "settings.ports": "监听端口",
      "settings.configPathLabel": "配置文件路径",
      "settings.aboutTagline": "去中心化局域网与异地组网快传工具",
      "settings.theme": "外观模式",
      "settings.themeDesc": "浅色、深色或自动跟随系统外观",
      "settings.language": "显示语言",
      "settings.languageDesc": "切换界面显示语言",
      "theme.light": "浅色",
      "theme.dark": "深色",
      "theme.auto": "自动",
      "settings.autoAccept": "自动接收文件",
      "settings.autoAcceptDesc": "开启后收到文件或文件夹将直接保存，无需点击确认",
      "settings.notify": "消息通知",
      "settings.notifyDesc": "窗口在后台或托盘时，收到新消息/文件弹出系统通知与提示音",
      "settings.closeToTray": "关闭到托盘",
      "settings.closeToTrayDesc": "点击右上角关闭按钮时隐藏到系统托盘后台运行，右键托盘可退出",
      "settings.autoStart": "开机自启",
      "settings.autoStartDesc": "开机登录后自动启动 LanDrop（开启“关闭到托盘”时将静默在后台运行）",
      "settings.saveDir": "接收文件夹",
      "settings.open": "打开",
      "settings.change": "更改",
      "settings.configPath": "配置：{path}",
      "settings.done": "完成",
      "settings.update": "版本更新",
      "settings.updateDesc": "从 GitHub 检查是否有新版本",
      "settings.checkUpdate": "检查更新",
      "settings.checking": "检查中...",
      "settings.latest": "已是最新版本",
      "settings.newVersion": "发现新版本 v{ver}",
      "settings.updateFailed": "检查失败，请检查网络或代理后重试",
      "settings.download": "去下载",
      "settings.openReleases": "打开发布页",
      "settings.updateManual": "已是最新",
      "settings.changelog": "更新内容",
      "settings.changelogDesc": "查看所有版本的更新说明",
      "settings.viewChangelog": "查看",
      "toast.updateAvailable": "发现新版本 v{ver}，可在设置中查看",
      "toast.updateLatest": "当前已是最新版本",
      "toast.updateFailed": "无法连接 GitHub，请检查网络或代理后重试",
      "changelog.loading": "正在加载更新内容…",
      "changelog.empty": "暂无更新记录",
      "changelog.failed": "加载失败，请检查网络或代理后重试",
      "changelog.retry": "重试",
      "changelog.latest": "最新",
      "changelog.current": "当前版本",
      "update.title": "版本更新",
      "update.availableTitle": "发现新版本，点击查看更新内容",
      "update.now": "立即更新",
      "update.later": "稍后",
      "update.openReleases": "打开发布页",
      "update.noNotes": "本次更新没有填写更新说明",
      "update.downloading": "正在下载新版本，请保持网络畅通…",
      "update.downloadingShort": "下载中…",
      "update.restarting": "下载完成，正在重启到新版本…",
      "update.restartingShort": "正在重启…",
      "update.savedDeb": "已下载安装包到下载目录，双击后用系统安装即可完成更新",
      "update.noAsset": "该版本没有适用于当前系统的安装包，请到发布页手动下载",
      "update.failedPrefix": "更新失败：",
      "cardAction.share": "分享",
      "share.title": "分享给在线用户",
      "share.desc": "选择要分享到的在线用户（可多选）",
      "share.empty": "当前没有其他在线用户",
      "share.send": "发送",
      "share.sending": "发送中…",
      "share.sent": "已分享给 {n} 位在线用户",
      "share.failed": "分享失败：{err}",
      "share.noFile": "该文件已不在本机，无法分享",
      "share.filesSummary": "{n} 个文件",
      "group.createTitle": "创建群组",
      "group.editTitle": "管理群组",
      "group.createHint": "选择局域网设备创建专属群组，消息与文件仅发送给群内成员并自动同步到各端。",
      "group.editHint": "修改群名称或调整成员后，将自动同步给所有在线成员。",
      "group.nameLabel": "群组名称",
      "group.namePlaceholder": "例如：研发小组 / 办公室",
      "group.membersLabel": "选择成员（已自动包含本机）",
      "group.leave": "退出群组",
      "group.createBtn": "创建群组",
      "group.save": "保存修改",
      "group.errName": "请输入群组名称",
      "group.errMembers": "请至少选择 1 台其他设备",
      "group.memberOffline": "当前离线",
      "group.memberOfflineShort": "离线",
      "group.memberEmpty": "当前暂无其他在线设备，请先等对方上线或手动添加 IP",
      "addPeer.title": "手动添加局域网设备",
      "addPeer.hint": "若路由器屏蔽了 UDP 广播/组播，可直接输入对方左上角显示的 IP 地址进行直连。",
      "addPeer.ipLabel": "对方 IP 地址",
      "addPeer.ipPlaceholder": "例如 192.168.1.50",
      "addPeer.portLabel": "端口",
      "addPeer.confirm": "连接并添加",
      "addPeer.connecting": "连接中...",
      "addPeer.errIp": "请输入对方的局域网 IP 地址",
      "notif.newMessage": "新消息",
      "notif.member": "成员",
      "notif.device": "设备",
      "notif.allSuffix": "（全员）",
      "notif.group": "群组",
      "notif.nounFile": "文件",
      "notif.nounFolder": "文件夹",
      "notif.receivedTitle": "{name} 发来{noun}",
      "notif.detailFile": "{name} ({size}) · 点击查看",
      "notif.detailFolder": "{name} ({count} 个文件 · {size}) · 点击查看",
      "notif.autoReceivedTitle": "已自动接收{noun}",
      "notif.autoReceivedToast": "已自动接收「{name}」",
      "drop.title": "松开即可发送",
      "drop.sub": "支持任意文件与文件夹",
      "drop.ready": "松开即可发送 {count} 个项目",
      "drop.receiver": "接收方：{name}（支持文件与文件夹）",
      "drop.selectFirst": "请先选择接收对象",
      "drop.selectFirstSub": "在左侧点击目标设备或群组后再拖入",
      "drop.disabled": "当前目标不可发送",
      "drop.disabledSub": "对方已离线或群内暂无在线成员",
    },
    en: {
      "app.title": "LanDrop - LAN Transfer",
      "brand.sub": "LAN Transfer",
      "status.online": "Online",
      "status.onlineTitle": "Discovering devices automatically via LAN UDP broadcast/multicast",
      "self.dblclickRename": "Double-click to rename this device",
      "self.multi": "Multi",
      "self.multiTitle": "A primary instance is already running on this device; this is a separate session",
      "self.rename": "Rename this device",
      "self.namePlaceholder": "Enter device name",
      "self.copyAddrTitle": "Click to copy this device's address",
      "self.addrTitle": "Click to copy address\n{mode}\nLocal IP: {ips}\nTCP port: {port} · UDP discovery port: {dport}",
      "nic.rowTitle": "With multiple NICs or VPN, switch to and lock the LAN adapter both sides share",
      "nic.selectAria": "Select network interface",
      "nic.autoAll": "Auto (all adapters)",
      "nic.autoAllN": "Auto (all adapters · {n})",
      "nic.virtualTag": " [Virtual]",
      "nic.vpnTag": " [Virtual Net]",
      "nic.lockedMode": "Locked adapter: {nic}",
      "nic.autoMode": "Adapter mode: Auto (all adapters)",
      "list.title": "Chats & Devices",
      "list.createGroupTitle": "Create group",
      "list.addPeerTitle": "Add device by IP",
      "list.refreshTitle": "Rescan LAN now",
      "footer.saveDir": "Received",
      "footer.saveDirTitle": "Open received folder",
      "footer.settings": "Settings",
      "footer.settingsTitle": "Open settings",
      "common.save": "Save",
      "common.saveEnter": "Save (Enter)",
      "common.cancel": "Cancel",
      "common.cancelEsc": "Cancel (Esc)",
      "common.close": "Close",
      "common.clear": "Clear",
      "common.remove": "Remove",
      "common.thisDevice": "This device",
      "common.offlineDevice": "Offline device",
      "common.group": "Group",
      "common.device": "Device",
      "common.online": "Online",
      "common.offline": "Offline",
      "welcome.title": "Zero-config LAN transfer",
      "welcome.descHtml": "No server, no internet. Run <strong>LanDrop</strong> on other Windows / Linux PCs on the same LAN to auto-discover, chat in groups, and transfer any files or folders at high speed.",
      "welcome.tip1Title": "1. Files & folders",
      "welcome.tip1Desc": "Multi-select, streaming folder transfer, drag & drop, and Ctrl+V for screenshots/files",
      "welcome.tip2Title": "2. Flexible groups",
      "welcome.tip2Desc": "Chat one-to-one, broadcast to all, or create custom groups with automatic member sync",
      "welcome.tip3Title": "3. Multi-NIC & tray",
      "welcome.tip3Desc": "Switch adapters, stay in the system tray, and receive notifications",
      "welcome.manualIp": "Enter IP manually",
      "welcome.openDir": "Open received folder",
      "chat.sendFile": "Send file",
      "chat.sendFileTitle": "Choose files to send",
      "chat.sendFolder": "Send folder",
      "chat.sendFolderTitle": "Choose folders to send",
      "chat.manageGroup": "Manage",
      "chat.manageGroupTitle": "Manage group name and members",
      "chat.clear": "Clear",
      "chat.clearTitle": "Clear this chat's display (saved files are kept)",
      "chat.emptyLine1": "No messages yet",
      "chat.emptyLine2": "Type to chat, paste screenshots/files with Ctrl+V, or drag in any files or folders",
      "chat.attachTitle": "Choose files (multi-select)",
      "chat.attachAria": "Choose files",
      "chat.attachFolderTitle": "Choose folders (multi-select)",
      "chat.attachFolderAria": "Choose folders",
      "chat.send": "Send",
      "chat.inputPlaceholder": "Type a message · Enter to send · Ctrl+V to paste text/screenshots/files",
      "chat.waitOnline": "Wait for other devices to come online to broadcast",
      "chat.groupNoOnline": "No other online members in this group",
      "chat.peerOffline": "Device is offline. New messages or files can't be sent.",
      "chat.peerOfflineDesc": "Device is offline. You can only view history or open received files.",
      "allRoom.name": "All Online Devices",
      "allRoom.preview": "Broadcast messages or files to everyone",
      "allRoom.subtitle": "Messages, files, and folders are delivered to all online devices at once",
      "allRoom.onlineTag": "{n} online",
      "allRoom.noDevices": "No devices",
      "groups.mine": "My Groups ({n})",
      "groups.summary": "{total} members · {online} online",
      "groups.onlineTag": "{a}/{b} online",
      "groups.memberPrefix": "Members: {names}",
      "groups.sep": ", ",
      "online.title": "Online Devices ({n})",
      "online.searching": "Searching for LAN devices...",
      "online.searchingDesc": "Run LanDrop on another computer and click “Allow access” in its firewall prompt.",
      "online.addManual": "Add device by IP",
      "offline.title": "Offline Chats",
      "peer.manualTag": "Direct",
      "peer.manualTitle": "Added manually or discovered via direct TCP",
      "peer.removeTitle": "Remove device",
      "peer.direct": "Direct",
      "peer.unknown": "Unknown device",
      "peer.ipTitle": "Current: {ip}\nAll candidate IPs: {ips}",
      "count.devices": "{n} devices",
      "preview.folder": "Folder",
      "preview.file": "File",
      "badge.pendingTitle": "{n} pending",
      "dir.openTitle": "Open received folder\n{dir}",
      "file.emptyFolder": "Empty folder",
      "file.filesCount": "{n} files",
      "file.dirTransferring": "{count} files · {transferred} / {total}",
      "file.dirSize": "{count} files · {size}",
      "file.statusWaitingPeer": "Waiting for the other side to accept...",
      "file.statusWaitingFolder": "Waiting for you to accept the folder",
      "file.statusWaiting": "Waiting for you to accept",
      "file.statusSending": "Sending",
      "file.statusReceiving": "Receiving",
      "file.statusSent": "Sent",
      "file.statusReceived": "Received",
      "file.statusDeclinedPeer": "Declined by the other side",
      "file.statusDeclined": "Declined",
      "file.statusCancelled": "Cancelled",
      "file.statusFailed": "Transfer failed",
      "file.progress": "{state} · {pct}%",
      "file.decline": "Decline",
      "file.accept": "Accept",
      "file.cancel": "Cancel",
      "file.openFolder": "Open folder",
      "file.openFile": "Open file",
      "file.openLocation": "Open location",
      "msg.sentTo": "To {name}",
      "msg.unknownDevice": "Unknown device",
      "msg.delivered": "Delivered",
      "msg.deliveredCount": "Delivered {n}",
      "msg.deliveredPartial": "Delivered {d}/{t}",
      "msg.deliveredOffline": "Delivered {n} ({offline} offline)",
      "msg.deliveredPartialOffline": "Delivered {d}/{t} ({offline} offline)",
      "msg.failed": "Failed to send",
      "bundle.titleFiles": "{n} files",
      "bundle.titleFolders": "{n} folders",
      "bundle.titleMixed": "{f} files · {d} folders",
      "bundle.moreFiles": "+ {n} more...",
      "bundle.acceptAll": "Accept all",
      "bundle.acceptAllLong": "Accept all",
      "bundle.declineAll": "Decline all",
      "bundle.cancelAll": "Cancel all",
      "bundle.viewDetails": "Details",
      "bundle.openDir": "Open folder",
      "bundle.waitingPeer": "Waiting to accept · {n} items",
      "bundle.waitingPeerGroup": "Waiting · {d}/{t}",
      "bundle.waitingIn": "Waiting for you · {n} items",
      "bundle.sending": "Sending · {pct}%",
      "bundle.receiving": "Receiving · {pct}%",
      "bundle.sentAll": "Sent · {c}/{t}",
      "bundle.receivedAll": "Received · {c}/{t}",
      "bundle.partialSent": "Partial · {c}/{t}",
      "bundle.partialReceived": "Partial · {c}/{t}",
      "bundle.declinedAll": "All declined",
      "bundle.declinedPeer": "All declined by peer",
      "bundle.cancelledAll": "All cancelled",
      "bundle.failedAll": "Transfer failed",
      "bundle.clickHint": "Click to inspect",
      "bundle.itemCount": "{n} items · {size}",
      "bundle.itemSending": "Sending {pct}%",
      "bundle.itemReceiving": "Receiving {pct}%",
      "bundle.itemWaiting": "Pending",
      "bundle.itemWaitingPeer": "Waiting",
      "bundle.itemSent": "Sent",
      "bundle.itemReceived": "Received",
      "bundle.itemDeclined": "Declined",
      "bundle.itemDeclinedPeer": "Declined by peer",
      "bundle.itemCancelled": "Cancelled",
      "bundle.itemFailed": "Failed",
      "settings.about": "About",
      "settings.website": "Website",
      "settings.github": "GitHub",
      "settings.visit": "Open",
      "notif.receivedBatchTitle": "{name} sent {n} items",
      "notif.receivedBatchDetail": "Click to view details or accept all",
      "notif.autoBatchTitle": "Auto-received {n} items",
      "notif.autoBatchDetail": "Files from {name} have been saved",
      "toast.targetUnavailable": "Can't send: the target is offline or has no online members",
      "toast.selectTargetFirst": "Select a target device or group on the left first",
      "toast.nameEmpty": "Device name can't be empty",
      "toast.nameChanged": "Device renamed to “{name}”",
      "toast.addrCopied": "Address copied: {addr}",
      "toast.sendFailed": "Failed to send",
      "toast.nicSwitched": "Switched adapter to {nic}",
      "toast.nicAuto": "Switched to Auto (all adapters)",
      "toast.refreshed": "LAN scan request sent",
      "toast.autoAcceptOn": "Auto-accept enabled",
      "toast.autoAcceptOff": "Switched to manual confirmation",
      "toast.notifyOn": "Notifications enabled",
      "toast.notifyOff": "Notifications disabled",
      "toast.closeToTrayOn": "Closing the window will minimize to tray",
      "toast.closeToTrayOff": "Closing the window will quit the app",
      "toast.autoStartOn": "Start on login enabled",
      "toast.autoStartOff": "Start on login disabled",
      "toast.saveDirUpdated": "Received folder updated",
      "toast.groupUpdated": "Group “{name}” updated",
      "toast.groupCreated": "Group “{name}” created",
      "toast.groupLeft": "Left the group",
      "toast.connected": "Connected to “{name}”",
      "toast.initFailed": "Initialization failed: {err}",
      "settings.title": "Settings",
      "settings.nav.general": "General",
      "settings.nav.transfer": "Transfer",
      "settings.nav.network": "Network",
      "settings.nav.about": "About",
      "settings.nic": "Network adapter",
      "settings.nicDesc": "Auto scans all physical and virtual adapters (VPN / WireGuard / ZeroTier / Tailscale, etc.); locking filters peers to that subnet and its routes",
      "settings.vpnTitle": "Virtual Network",
      "settings.vpnDesc": "L3 tunnels of virtual networks (e.g. WireGuard / ZeroTier / Tailscale) drop multicast/broadcast. LanDrop automatically probes peers via UDP unicast and TCP 45455.",
      "settings.vpnActive": "Active · {n} virtual network(s)",
      "settings.vpnIdle": "No virtual network detected",
      "settings.vpnEmpty": "No virtual network adapter detected yet (e.g. WireGuard / ZeroTier / Tailscale / OpenVPN). Connect and click Rescan.",
      "settings.vpnRoutes": "Routes: {routes}",
      "settings.vpnRescan": "Rescan",
      "settings.fwTitle": "System Firewall",
      "settings.fwDesc": "Allow inbound TCP 45455 / UDP 45454 rules (Private/Public/Virtual network) when devices cannot be discovered or connected.",
      "settings.fwChecking": "Checking...",
      "settings.fwOk": "Allowed",
      "settings.fwNeedsRepair": "Needs repair",
      "settings.fwInactive": "Inactive",
      "settings.fwUnknown": "Unknown",
      "settings.fwRecheck": "Recheck",
      "settings.fwRepair": "Repair",
      "settings.fwRepairing": "Repairing...",
      "settings.fwDetailPorts": "{backend} · TCP {tcp}: {tcpSt} · UDP {udp}: {udpSt}",
      "settings.fwDetailInactive": "{backend} · Firewall is disabled, no rules needed",
      "settings.fwDetailBlock": "{backend} · Inbound Block rule detected (e.g. Public/VPN profile); click Repair to clear and allow",
      "settings.fwDetailUnknown": "{backend} · Cannot read rules without elevation; click Repair if connections fail",
      "settings.fwCopyCmd": "Copy cmd",
      "settings.fwAllowed": "allowed",
      "settings.fwBlocked": "missing",
      "toast.fwRepaired": "Firewall rules repaired; rescanning LAN",
      "toast.fwCancelled": "Administrator authorization cancelled",
      "toast.fwNoPkexec": "pkexec not found; copy the command below and run it in a terminal",
      "toast.fwCopied": "Repair command copied",
      "settings.localIps": "Local IPs",
      "settings.ports": "Ports",
      "settings.configPathLabel": "Config file path",
      "settings.aboutTagline": "Decentralized LAN & VPN fast file transfer",
      "settings.theme": "Appearance",
      "settings.themeDesc": "Light, dark, or automatically follow the system",
      "settings.language": "Language",
      "settings.languageDesc": "Change the interface language",
      "theme.light": "Light",
      "theme.dark": "Dark",
      "theme.auto": "Auto",
      "settings.autoAccept": "Auto-accept files",
      "settings.autoAcceptDesc": "Save incoming files and folders directly without confirmation",
      "settings.notify": "Notifications",
      "settings.notifyDesc": "Show system notifications and sound for new messages/files in background or tray",
      "settings.closeToTray": "Close to tray",
      "settings.closeToTrayDesc": "Hide to system tray when clicking close; right-click the tray icon to quit",
      "settings.autoStart": "Start on login",
      "settings.autoStartDesc": "Launch LanDrop automatically after login (silently in tray when Close to tray is on)",
      "settings.saveDir": "Received folder",
      "settings.open": "Open",
      "settings.change": "Change",
      "settings.configPath": "Config: {path}",
      "settings.done": "Done",
      "settings.update": "Updates",
      "settings.updateDesc": "Check GitHub for a newer release",
      "settings.checkUpdate": "Check",
      "settings.checking": "Checking...",
      "settings.latest": "You're on the latest version",
      "settings.newVersion": "New version v{ver} available",
      "settings.updateFailed": "Check failed — check your network or proxy and retry",
      "settings.download": "Download",
      "settings.openReleases": "Open releases",
      "settings.updateManual": "Up to date",
      "settings.changelog": "What's new",
      "settings.changelogDesc": "Browse release notes of all versions",
      "settings.viewChangelog": "View",
      "toast.updateAvailable": "New version v{ver} is available — see Settings",
      "toast.updateLatest": "You're already on the latest version",
      "toast.updateFailed": "Cannot reach GitHub — check your network or proxy and retry",
      "changelog.loading": "Loading release notes…",
      "changelog.empty": "No release history yet",
      "changelog.failed": "Failed to load — check your network or proxy and retry",
      "changelog.retry": "Retry",
      "changelog.latest": "Latest",
      "changelog.current": "Current",
      "update.title": "App update",
      "update.availableTitle": "New version available — click to see what's new",
      "update.now": "Update now",
      "update.later": "Later",
      "update.openReleases": "Open releases",
      "update.noNotes": "No release notes for this version",
      "update.downloading": "Downloading the new version, please keep the network on…",
      "update.downloadingShort": "Downloading…",
      "update.restarting": "Download finished, restarting into the new version…",
      "update.restartingShort": "Restarting…",
      "update.savedDeb": "Installer saved to your Downloads folder — double-click it to finish updating",
      "update.noAsset": "This release has no package for your system; please download it from the releases page",
      "update.failedPrefix": "Update failed: ",
      "cardAction.share": "Share",
      "share.title": "Share with online users",
      "share.desc": "Choose online users to share with (multiple allowed)",
      "share.empty": "No other users online right now",
      "share.send": "Send",
      "share.sending": "Sending…",
      "share.sent": "Shared with {n} online user(s)",
      "share.failed": "Share failed: {err}",
      "share.noFile": "This file is no longer on this device",
      "share.filesSummary": "{n} files",
      "group.createTitle": "Create Group",
      "group.editTitle": "Manage Group",
      "group.createHint": "Choose LAN devices to create a private group. Messages and files go only to members and sync automatically.",
      "group.editHint": "Changes to the group name or members will sync automatically to all online members.",
      "group.nameLabel": "Group name",
      "group.namePlaceholder": "e.g. Dev Team / Office",
      "group.membersLabel": "Select members (this device included)",
      "group.leave": "Leave Group",
      "group.createBtn": "Create Group",
      "group.save": "Save Changes",
      "group.errName": "Enter a group name",
      "group.errMembers": "Select at least one other device",
      "group.memberOffline": "Offline",
      "group.memberOfflineShort": "Offline",
      "group.memberEmpty": "No other online devices. Wait for them to come online or add an IP manually",
      "addPeer.title": "Add LAN Device Manually",
      "addPeer.hint": "If the router blocks UDP broadcast/multicast, enter the IP shown on the other device to connect directly.",
      "addPeer.ipLabel": "Device IP address",
      "addPeer.ipPlaceholder": "e.g. 192.168.1.50",
      "addPeer.portLabel": "Port",
      "addPeer.confirm": "Connect & Add",
      "addPeer.connecting": "Connecting...",
      "addPeer.errIp": "Enter the device's LAN IP address",
      "notif.newMessage": "New message",
      "notif.member": "Member",
      "notif.device": "Device",
      "notif.allSuffix": " (All)",
      "notif.group": "Group",
      "notif.nounFile": "a file",
      "notif.nounFolder": "a folder",
      "notif.receivedTitle": "{name} sent {noun}",
      "notif.detailFile": "{name} ({size}) · Click to view",
      "notif.detailFolder": "{name} ({count} files · {size}) · Click to view",
      "notif.autoReceivedTitle": "Auto-received {noun}",
      "notif.autoReceivedToast": "Auto-received “{name}”",
      "drop.title": "Release to send",
      "drop.sub": "Any files or folders supported",
      "drop.ready": "Release to send {count} items",
      "drop.receiver": "To: {name} (files and folders supported)",
      "drop.selectFirst": "Select a recipient first",
      "drop.selectFirstSub": "Click a target device or group on the left, then drop",
      "drop.disabled": "Can't send to this target",
      "drop.disabledSub": "The device is offline or the group has no online members",
    },
  };

  const THEME_KEY = "landrop.theme";
  const LANG_KEY = "landrop.lang";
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

  function t(key, params) {
    const dict = I18N[lang] || I18N.zh;
    let s = dict[key];
    if (s === undefined) s = I18N.zh[key];
    if (s === undefined) return key;
    if (params) {
      s = s.replace(/\{(\w+)\}/g, (_, name) => (params[name] !== undefined ? String(params[name]) : ""));
    }
    return s;
  }

  function resolvedTheme() {
    if (themePref === "auto") return darkMedia && darkMedia.matches ? "dark" : "light";
    return themePref;
  }

  function applyTheme() {
    const resolved = resolvedTheme();
    document.documentElement.dataset.theme = resolved;
    document.documentElement.style.colorScheme = resolved;
    updateSegUI();
  }

  function updateSegUI() {
    document.querySelectorAll("#themeSeg .seg-btn").forEach((btn) => {
      const active = btn.dataset.themeOpt === themePref;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-checked", active ? "true" : "false");
    });
    document.querySelectorAll("#langSeg .seg-btn").forEach((btn) => {
      const active = btn.dataset.langOpt === lang;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-checked", active ? "true" : "false");
    });
  }

  function applyStaticI18n() {
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
    document.title = t("app.title");
    document.querySelectorAll("[data-i18n]").forEach((node) => {
      node.textContent = t(node.dataset.i18n);
    });
    document.querySelectorAll("[data-i18n-html]").forEach((node) => {
      node.innerHTML = t(node.dataset.i18nHtml);
    });
    document.querySelectorAll("[data-i18n-title]").forEach((node) => {
      node.title = t(node.dataset.i18nTitle);
    });
    document.querySelectorAll("[data-i18n-placeholder]").forEach((node) => {
      node.placeholder = t(node.dataset.i18nPlaceholder);
    });
    document.querySelectorAll("[data-i18n-aria-label]").forEach((node) => {
      node.setAttribute("aria-label", t(node.dataset.i18nAriaLabel));
    });
  }

  function setThemePref(next) {
    if (!THEME_VALUES.includes(next)) return;
    themePref = next;
    try { localStorage.setItem(THEME_KEY, next); } catch {}
    applyTheme();
  }

  function setLanguage(next) {
    if (!LANG_VALUES.includes(next) || next === lang) {
      updateSegUI();
      return;
    }
    lang = next;
    try { localStorage.setItem(LANG_KEY, next); } catch {}
    refreshI18n();
  }

  function refreshI18n() {
    applyStaticI18n();
    updateSegUI();
    selectSettingsTab(state.settingsTab);
    renderSelf();
    renderFirewallStatus();
    renderPeers();
    if (state.activeId) {
      renderChatHeader();
      renderMessages(true);
    }
    renderStaged();
    if (!el.groupModal.classList.contains("hidden")) refreshGroupModalText();
    if (!el.btnConfirmAddPeer.disabled) el.btnConfirmAddPeer.textContent = t("addPeer.confirm");
    if (el.dropOverlay.classList.contains("hidden")) {
      el.dropTitle.textContent = t("drop.title");
      el.dropSub.textContent = t("drop.sub");
    }
  }

  if (darkMedia) {
    const onSchemeChange = () => { if (themePref === "auto") applyTheme(); };
    if (darkMedia.addEventListener) darkMedia.addEventListener("change", onSchemeChange);
    else if (darkMedia.addListener) darkMedia.addListener(onSchemeChange);
  }

  const state = {
    self: null,
    peers: new Map(),        // id -> PeerInfo (currently online / direct)
    knownPeers: new Map(),   // id -> { id, name, os, ip, tcp_port }
    groups: new Map(),       // groupId -> GroupInfo
    activeId: null,          // null | GROUP_ALL_ID | "group:<id>" | peerId
    rooms: new Map(),        // roomId -> { items: [], itemIndex: Map<id, obj>, unread: 0 }
    staged: [],              // [{ path, name, size, is_dir, previewUrl? }]
    hidden: false,
    windowFocused: typeof document !== "undefined" ? document.hasFocus() : true,
    activitySeq: 0,
    editingGroupId: null,    // null = create, string = edit
    settingsTab: "general",
    firewallStatus: null,
    updateInfo: null,        // { version, release } 最新版本信息
    notifiedBatches: new Set(),
    openBundleModal: null,   // { roomId, batchId }
  };

  function isWindowActive() {
    return !state.hidden && !document.hidden && state.windowFocused && document.hasFocus();
  }

  const $ = (id) => document.getElementById(id);
  const el = {
    selfAvatar: $("selfAvatar"),
    selfNameView: $("selfNameView"),
    selfName: $("selfName"),
    multiTag: $("multiTag"),
    btnEditName: $("btnEditName"),
    selfNameEdit: $("selfNameEdit"),
    selfNameInput: $("selfNameInput"),
    btnSaveName: $("btnSaveName"),
    btnCancelName: $("btnCancelName"),
    btnCopyAddr: $("btnCopyAddr"),
    selfAddr: $("selfAddr"),
    nicSelect: $("nicSelect"),
    peerCount: $("peerCount"),
    btnCreateGroup: $("btnCreateGroup"),
    btnAddPeer: $("btnAddPeer"),
    btnRefresh: $("btnRefresh"),
    peerList: $("peerList"),
    btnOpenSaveDirMain: $("btnOpenSaveDirMain"),
    btnOpenSettings: $("btnOpenSettings"),
    welcomeView: $("welcomeView"),
    welcomeQuick: $("welcomeQuick"),
    chatView: $("chatView"),
    chatAvatar: $("chatAvatar"),
    chatTitle: $("chatTitle"),
    chatStatusTag: $("chatStatusTag"),
    chatSubtitle: $("chatSubtitle"),
    btnSendFileTop: $("btnSendFileTop"),
    btnSendFolderTop: $("btnSendFolderTop"),
    btnManageGroup: $("btnManageGroup"),
    btnClearChat: $("btnClearChat"),
    messages: $("messages"),
    stagedBar: $("stagedBar"),
    stagedList: $("stagedList"),
    btnClearStaged: $("btnClearStaged"),
    btnAttach: $("btnAttach"),
    btnAttachFolder: $("btnAttachFolder"),
    msgInput: $("msgInput"),
    btnSend: $("btnSend"),
    dropOverlay: $("dropOverlay"),
    dropTitle: $("dropTitle"),
    dropSub: $("dropSub"),
    // Settings modal
    settingsModal: $("settingsModal"),
    settingsNavVer: $("settingsNavVer"),
    settingsPaneTitle: $("settingsPaneTitle"),
    settingsAboutDot: $("settingsAboutDot"),
    settingsNicSelect: $("settingsNicSelect"),
    settingsVpnBadge: $("settingsVpnBadge"),
    settingsVpnStatus: $("settingsVpnStatus"),
    btnSettingsRescan: $("btnSettingsRescan"),
    settingsFwCard: $("settingsFwCard"),
    settingsFwBadge: $("settingsFwBadge"),
    settingsFwDetail: $("settingsFwDetail"),
    btnFirewallCheck: $("btnFirewallCheck"),
    btnFirewallRepair: $("btnFirewallRepair"),
    settingsFwCmdRow: $("settingsFwCmdRow"),
    settingsFwCmd: $("settingsFwCmd"),
    btnCopyFwCmd: $("btnCopyFwCmd"),
    settingsLocalIps: $("settingsLocalIps"),
    settingsPorts: $("settingsPorts"),
    btnCloseSettings: $("btnCloseSettings"),
    btnDoneSettings: $("btnDoneSettings"),
    chkAutoAccept: $("chkAutoAccept"),
    chkNotify: $("chkNotify"),
    chkCloseToTray: $("chkCloseToTray"),
    chkAutoStart: $("chkAutoStart"),
    saveDirText: $("saveDirText"),
    btnOpenSaveDir: $("btnOpenSaveDir"),
    btnChangeSaveDir: $("btnChangeSaveDir"),
    configPathText: $("configPathText"),
    versionText: $("versionText"),
    updateDesc: $("updateDesc"),
    btnCheckUpdate: $("btnCheckUpdate"),
    btnAboutWebsite: $("btnAboutWebsite"),
    btnAboutGithub: $("btnAboutGithub"),
    btnAboutChangelog: $("btnAboutChangelog"),
    changelogModal: $("changelogModal"),
    changelogList: $("changelogList"),
    btnCloseChangelog: $("btnCloseChangelog"),
    bundleModal: $("bundleModal"),
    bundleModalTitle: $("bundleModalTitle"),
    bundleModalSub: $("bundleModalSub"),
    bundleModalActions: $("bundleModalActions"),
    bundleModalList: $("bundleModalList"),
    btnCloseBundleModal: $("btnCloseBundleModal"),
    btnUpdateAvailable: $("btnUpdateAvailable"),
    updateModal: $("updateModal"),
    updateVerTitle: $("updateVerTitle"),
    updateState: $("updateState"),
    updateNotes: $("updateNotes"),
    btnUpdateNow: $("btnUpdateNow"),
    btnUpdateLater: $("btnUpdateLater"),
    btnUpdateReleases: $("btnUpdateReleases"),
    btnCloseUpdate: $("btnCloseUpdate"),
    cardActionBar: $("cardActionBar"),
    shareModal: $("shareModal"),
    shareFileName: $("shareFileName"),
    sharePeerList: $("sharePeerList"),
    shareError: $("shareError"),
    btnShareCancel: $("btnShareCancel"),
    btnCloseShare: $("btnCloseShare"),
    btnShareSend: $("btnShareSend"),
    // Group modal
    groupModal: $("groupModal"),
    groupHeading: $("groupHeading"),
    groupHint: $("groupHint"),
    btnCloseGroupModal: $("btnCloseGroupModal"),
    inputGroupName: $("inputGroupName"),
    groupMemberList: $("groupMemberList"),
    groupError: $("groupError"),
    btnLeaveGroup: $("btnLeaveGroup"),
    btnCancelGroup: $("btnCancelGroup"),
    btnConfirmGroup: $("btnConfirmGroup"),
    // Add peer modal
    addPeerModal: $("addPeerModal"),
    btnCloseModal: $("btnCloseModal"),
    btnCancelModal: $("btnCancelModal"),
    inputPeerIp: $("inputPeerIp"),
    inputPeerPort: $("inputPeerPort"),
    addPeerError: $("addPeerError"),
    btnConfirmAddPeer: $("btnConfirmAddPeer"),
    toasts: $("toasts"),
  };

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function hashColor(seed) {
    let h = 0;
    const s = String(seed || "");
    for (let i = 0; i < s.length; i++) {
      h = (h * 31 + s.charCodeAt(i)) >>> 0;
    }
    return AVATAR_COLORS[h % AVATAR_COLORS.length];
  }

  function firstChar(name) {
    const t = String(name || "?").trim();
    return Array.from(t)[0] || "?";
  }

  function formatBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return `${n} B`;
    if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
    if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(n < 10 * 1024 ** 2 ? 2 : 1)} MB`;
    return `${(n / 1024 ** 3).toFixed(2)} GB`;
  }

  function formatSpeed(bps) {
    const n = Number(bps) || 0;
    return n > 0 ? `${formatBytes(n)}/s` : "";
  }

  function formatTime(ms) {
    if (!ms) return "";
    const d = new Date(ms);
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }

  function fileBadgeInfo(name, isDir) {
    if (isDir) return { label: "DIR", color: "#d97706", isDir: true };
    const ext = (String(name || "").split(".").pop() || "").toLowerCase();
    if (!name.includes(".") || ext.length > 6) return { label: "FILE", color: "#64748b" };
    if (["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "ico", "heic"].includes(ext)) return { label: "IMG", color: "#db2777" };
    if (["mp4", "mkv", "avi", "mov", "wmv", "flv", "webm"].includes(ext)) return { label: "VID", color: "#7c3aed" };
    if (["mp3", "wav", "flac", "aac", "ogg", "m4a"].includes(ext)) return { label: "AUD", color: "#ea580c" };
    if (["zip", "rar", "7z", "tar", "gz", "bz2", "xz"].includes(ext)) return { label: "ZIP", color: "#d97706" };
    if (ext === "pdf") return { label: "PDF", color: "#dc2626" };
    if (["doc", "docx", "rtf", "odt"].includes(ext)) return { label: "DOC", color: "#2563eb" };
    if (["xls", "xlsx", "csv"].includes(ext)) return { label: "XLS", color: "#059669" };
    if (["ppt", "pptx"].includes(ext)) return { label: "PPT", color: "#e11d48" };
    if (["exe", "msi", "apk", "dmg", "deb", "appimage"].includes(ext)) return { label: "APP", color: "#4f46e5" };
    if (["txt", "md", "json", "xml", "yml", "yaml", "log"].includes(ext)) return { label: ext.toUpperCase().slice(0, 4), color: "#0891b2" };
    return { label: ext.toUpperCase().slice(0, 4), color: "#475569" };
  }

  // ---------- 图片 / 视频缩略图与大图查看 ----------
  const MEDIA_IMAGE_EXTS = ["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "ico", "heic", "avif"];
  const MEDIA_VIDEO_EXTS = ["mp4", "mkv", "avi", "mov", "wmv", "flv", "webm", "m4v"];

  function mediaPreviewKind(name, isDir) {
    if (isDir) return null;
    const raw = String(name || "");
    if (!raw.includes(".")) return null;
    const ext = (raw.split(".").pop() || "").toLowerCase();
    if (MEDIA_IMAGE_EXTS.includes(ext)) return "image";
    if (MEDIA_VIDEO_EXTS.includes(ext)) return "video";
    return null;
  }

  function tauriAssetUrl(path) {
    if (!path) return "";
    try {
      const convert = window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.convertFileSrc;
      return typeof convert === "function" ? convert(path) : "";
    } catch {
      return "";
    }
  }

  function mediaPreviewInfo(name, isDir, path) {
    if (!path) return null;
    const kind = mediaPreviewKind(name, isDir);
    if (!kind) return null;
    const url = tauriAssetUrl(path);
    if (!url) return null;
    return { kind, path, url };
  }

  function desktopMediaPreviewHtml(media, className, name) {
    const playBadge = media.kind === "video"
      ? `<span class="media-play-badge"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></span>`
      : "";
    const content = media.kind === "video"
      ? `<video src="${escapeHtml(media.url)}" preload="metadata" muted playsinline></video>${playBadge}`
      : `<img src="${escapeHtml(media.url)}" alt="${escapeHtml(name || "")}" loading="lazy" draggable="false" />`;
    return `<div class="${className} m-media-preview" data-media-path="${escapeHtml(media.path)}" data-media-kind="${media.kind}" data-media-name="${escapeHtml(name || "")}" title="点击查看大图">${content}</div>`;
  }

  let mediaLightboxKeyHandler = null;

  function closeMediaLightbox() {
    const box = document.getElementById("mediaLightbox");
    if (box) {
      const video = box.querySelector("video");
      if (video) {
        try { video.pause(); } catch {}
      }
      box.remove();
    }
    if (mediaLightboxKeyHandler) {
      document.removeEventListener("keydown", mediaLightboxKeyHandler, true);
      mediaLightboxKeyHandler = null;
    }
  }

  function openMediaLightbox(path, kind, name) {
    const url = tauriAssetUrl(path);
    if (!url) {
      toast(t("file.openFile"), "error");
      return;
    }
    closeMediaLightbox();
    const overlay = document.createElement("div");
    overlay.id = "mediaLightbox";
    overlay.className = "media-lightbox";
    const content = kind === "video"
      ? `<video class="media-lightbox-content" src="${escapeHtml(url)}" controls autoplay playsinline></video>`
      : `<img class="media-lightbox-content" src="${escapeHtml(url)}" alt="${escapeHtml(name || "")}" />`;
    const closeLabel = typeof t === "function" ? t("common.close") : "关闭";
    overlay.innerHTML = `
      <button type="button" class="media-lightbox-close" aria-label="${escapeHtml(closeLabel)}" title="${escapeHtml(closeLabel)}">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>
      </button>
      ${content}
      <div class="media-lightbox-caption">${escapeHtml(name || "")}</div>
    `;
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay || e.target.closest(".media-lightbox-close")) closeMediaLightbox();
    });
    document.body.appendChild(overlay);
    mediaLightboxKeyHandler = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeMediaLightbox();
      }
    };
    document.addEventListener("keydown", mediaLightboxKeyHandler, true);
  }

  function toast(msg, kind = "info", duration = 2800) {
    const node = document.createElement("div");
    node.className = `toast ${kind}`;
    node.textContent = msg;
    el.toasts.appendChild(node);
    setTimeout(() => {
      node.style.opacity = "0";
      node.style.transition = "opacity 0.2s";
      setTimeout(() => node.remove(), 220);
    }, duration);
  }

  // ---------- 版本更新检查（GitHub Releases） ----------
  const GITHUB_REPO = "wangchenge6/LanDrop";
  const GITHUB_URL = `https://github.com/${GITHUB_REPO}`;
  const WEBSITE_URL = "https://landrop.wcg678.ccwu.cc";
  const GITHUB_RELEASES_PAGE = `${GITHUB_URL}/releases/latest`;
  const GITHUB_LATEST_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
  const GITHUB_RELEASES_API = `https://api.github.com/repos/${GITHUB_REPO}/releases?per_page=30`;

  function openExternalUrl(url) {
    invoke("open_external_url", { url }).catch(() => {
      window.open(url, "_blank");
    });
  }

  function parseVersionParts(v) {
    return String(v || "0")
      .trim()
      .replace(/^v/i, "")
      .split(/[.+\-]/)
      .map((p) => Number.parseInt(p, 10) || 0);
  }

  function isNewerVersion(candidate, current) {
    const a = parseVersionParts(candidate);
    const b = parseVersionParts(current);
    const len = Math.max(a.length, b.length, 3);
    for (let i = 0; i < len; i += 1) {
      const x = a[i] || 0;
      const y = b[i] || 0;
      if (x > y) return true;
      if (x < y) return false;
    }
    return false;
  }

  function openReleasesPage() {
    openExternalUrl(GITHUB_RELEASES_PAGE);
  }

  function setUpdateRow(descText, buttonText, newTag) {
    if (el.updateDesc) el.updateDesc.textContent = descText;
    if (el.btnCheckUpdate) {
      el.btnCheckUpdate.textContent = buttonText;
      el.btnCheckUpdate.classList.toggle("btn-primary", Boolean(newTag));
      if (newTag) el.btnCheckUpdate.dataset.newTag = newTag;
      else delete el.btnCheckUpdate.dataset.newTag;
    }
  }

  async function fetchGithubJson(url) {
    // 优先走桌面端后端请求：自动使用本机代理，失败回退直连，无需任何开关
    try {
      const text = await invoke("github_fetch", { url });
      return JSON.parse(text);
    } catch (err) {
      console.warn("github_fetch failed, fallback to web fetch:", err);
    }
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 8000) : null;
    try {
      const resp = await fetch(url, {
        headers: { Accept: "application/vnd.github+json" },
        cache: "no-store",
        signal: ctrl ? ctrl.signal : undefined,
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      return await resp.json();
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function fetchLatestRelease() {
    return fetchGithubJson(GITHUB_LATEST_API);
  }

  async function fetchAllReleases() {
    const list = await fetchGithubJson(GITHUB_RELEASES_API);
    return Array.isArray(list) ? list : [];
  }

  async function checkForUpdate(silent) {
    const current = (state.self && state.self.version) || "";
    if (!silent) {
      setUpdateRow(t("settings.checking"), t("settings.checking"), null);
      if (el.btnCheckUpdate) el.btnCheckUpdate.disabled = true;
    }
    try {
      const release = await fetchLatestRelease();
      const tag = (release && (release.tag_name || release.name)) || "";
      const latest = String(tag).replace(/^v/i, "");
      if (latest && isNewerVersion(latest, current)) {
        state.updateInfo = { version: latest, release };
        setUpdateRow(t("settings.newVersion", { ver: latest }), t("settings.download"), latest);
        if (el.versionText) el.versionText.classList.add("has-update");
        if (el.btnUpdateAvailable) el.btnUpdateAvailable.classList.remove("hidden");
        if (el.settingsAboutDot) el.settingsAboutDot.classList.remove("hidden");
        if (!silent) openUpdateDialog();
      } else {
        state.updateInfo = null;
        setUpdateRow(t("settings.latest"), t("settings.checkUpdate"), null);
        if (el.versionText) el.versionText.classList.remove("has-update");
        if (el.btnUpdateAvailable) el.btnUpdateAvailable.classList.add("hidden");
        if (el.settingsAboutDot) el.settingsAboutDot.classList.add("hidden");
        if (!silent) toast(t("toast.updateLatest"), "info", 2200);
      }
    } catch (err) {
      console.warn("update check failed:", err);
      // 检查失败时“检查更新”按钮保留，方便重试；已发现的新版本信息也继续保留
      const known = state.updateInfo;
      if (known && known.version) {
        setUpdateRow(t("settings.updateFailed"), t("settings.download"), known.version);
      } else {
        setUpdateRow(t("settings.updateFailed"), t("settings.checkUpdate"), null);
      }
      if (!silent) toast(t("toast.updateFailed"), "error", 3600);
    } finally {
      if (el.btnCheckUpdate) el.btnCheckUpdate.disabled = false;
    }
  }

  function inlineMarkup(text) {
    return escapeHtml(text)
      .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
      .replace(/`([^`]+)`/g, "<code>$1</code>");
  }

  function renderReleaseNotes(body) {
    const text = String(body || "").trim();
    if (!text) return `<div class="update-note-empty">${escapeHtml(t("update.noNotes"))}</div>`;
    const out = [];
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.replace(/\s+$/, "");
      if (!line.trim()) {
        out.push(`<div class="update-note-gap"></div>`);
      } else if (/^#{1,6}\s+/.test(line)) {
        out.push(`<div class="update-note-h">${inlineMarkup(line.replace(/^#{1,6}\s+/, ""))}</div>`);
      } else if (/^\s*[-*+]\s+/.test(line)) {
        out.push(`<div class="update-note-li">• ${inlineMarkup(line.replace(/^\s*[-*+]\s+/, ""))}</div>`);
      } else {
        out.push(`<div class="update-note-p">${inlineMarkup(line)}</div>`);
      }
    }
    return out.join("");
  }

  function pickUpdateAsset(release, platform) {
    const assets = (release && release.assets) || [];
    const find = (pred) => assets.find((a) => pred(String(a.name || "").toLowerCase()));
    if (platform === "windows-x64") return find((n) => n.endsWith("-x64.exe")) || find((n) => n.endsWith(".exe"));
    if (platform === "linux-appimage-amd64")
      return find((n) => n.endsWith("-amd64.appimage")) || find((n) => n.endsWith(".appimage"));
    if (platform === "linux-deb-amd64") return find((n) => n.endsWith("-amd64.deb")) || find((n) => n.endsWith(".deb"));
    return null;
  }

  async function openUpdateDialog() {
    const info = state.updateInfo;
    if (!info) return;
    const current = (state.self && state.self.version) || "";
    if (el.updateVerTitle) el.updateVerTitle.textContent = `v${current} → v${info.version}`;
    if (el.updateNotes) el.updateNotes.innerHTML = renderReleaseNotes(info.release.body || info.release.name || "");
    if (el.updateState) el.updateState.textContent = "";
    if (el.btnUpdateNow) {
      el.btnUpdateNow.disabled = false;
      el.btnUpdateNow.textContent = t("update.now");
    }
    el.updateModal.classList.remove("hidden");
  }

  function closeUpdateDialog() {
    el.updateModal.classList.add("hidden");
  }

  async function runSelfUpdate() {
    const info = state.updateInfo;
    if (!info || !el.btnUpdateNow) return;
    el.btnUpdateNow.disabled = true;
    try {
      const platform = await invoke("update_platform");
      const asset = pickUpdateAsset(info.release, platform);
      if (!asset) {
        if (el.updateState) el.updateState.textContent = t("update.noAsset");
        el.btnUpdateNow.disabled = false;
        return;
      }
      if (el.updateState) el.updateState.textContent = t("update.downloading");
      el.btnUpdateNow.textContent = t("update.downloadingShort");
      const result = await invoke("install_update", { url: asset.browser_download_url, fileName: asset.name });
      if (typeof result === "string" && result.startsWith("saved:")) {
        if (el.updateState) el.updateState.textContent = t("update.savedDeb");
        toast(t("update.savedDeb"), "info", 5000);
        el.btnUpdateNow.textContent = t("update.now");
        el.btnUpdateNow.disabled = false;
        return;
      }
      if (el.updateState) el.updateState.textContent = t("update.restarting");
      el.btnUpdateNow.textContent = t("update.restartingShort");
    } catch (err) {
      const msg = String(err || "").trim();
      if (el.updateState) el.updateState.textContent = `${t("update.failedPrefix")}${msg}`;
      el.btnUpdateNow.disabled = false;
      el.btnUpdateNow.textContent = t("update.now");
    }
  }

  function formatReleaseDate(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function renderChangelogList(releases) {
    if (!el.changelogList) return;
    const current = (state.self && state.self.version) || "";
    const list = (releases || []).filter((r) => r && (r.tag_name || r.name));
    if (!list.length) {
      el.changelogList.innerHTML = `<div class="changelog-empty">${escapeHtml(t("changelog.empty"))}</div>`;
      return;
    }
    el.changelogList.innerHTML = list.map((r, i) => {
      const tag = String(r.tag_name || r.name || "").replace(/^v/i, "");
      const date = formatReleaseDate(r.published_at || r.created_at);
      const badges = [];
      if (i === 0) badges.push(`<span class="changelog-item-tag">${escapeHtml(t("changelog.latest"))}</span>`);
      if (tag && current && tag === String(current)) {
        badges.push(`<span class="changelog-item-tag current">${escapeHtml(t("changelog.current"))}</span>`);
      }
      const notes = renderReleaseNotes(r.body || r.name || "");
      return `
        <div class="changelog-item${i === 0 ? " open" : ""}">
          <div class="changelog-item-head" role="button" tabindex="0">
            <span class="changelog-item-title"><span>v${escapeHtml(tag)}</span>${badges.join("")}</span>
            <span class="changelog-item-date">${escapeHtml(date)}<span class="changelog-item-arrow">›</span></span>
          </div>
          <div class="changelog-item-body">${notes}</div>
        </div>`;
    }).join("");
  }

  async function openChangelogDialog() {
    if (!el.changelogModal) return;
    el.changelogModal.classList.remove("hidden");
    if (el.changelogList) {
      el.changelogList.innerHTML = `<div class="changelog-empty">${escapeHtml(t("changelog.loading"))}</div>`;
    }
    try {
      const releases = await fetchAllReleases();
      renderChangelogList(releases);
    } catch (err) {
      console.warn("load changelog failed:", err);
      if (el.changelogList) {
        el.changelogList.innerHTML = `<div class="changelog-empty">${escapeHtml(t("changelog.failed"))}<br><button type="button" class="btn btn-ghost btn-xs" id="btnRetryChangelog" style="margin-top:10px;">${escapeHtml(t("changelog.retry"))}</button></div>`;
        const retry = document.getElementById("btnRetryChangelog");
        if (retry) retry.addEventListener("click", openChangelogDialog);
      }
    }
  }

  function closeChangelogDialog() {
    if (el.changelogModal) el.changelogModal.classList.add("hidden");
  }

  function isGroupRoom(roomId) {
    return roomId === GROUP_ALL_ID || (typeof roomId === "string" && roomId.startsWith(GROUP_PREFIX));
  }

  function extractGroupId(roomId) {
    if (typeof roomId === "string" && roomId.startsWith(GROUP_PREFIX)) {
      return roomId.slice(GROUP_PREFIX.length);
    }
    return null;
  }

  function resolveRoomIdForEvent(evt) {
    if (evt.group_id) return GROUP_PREFIX + evt.group_id;
    if (evt.is_group) return GROUP_ALL_ID;
    return evt.peer_id;
  }

  function groupOnlineStats(group) {
    const myId = state.self ? state.self.id : "";
    let onlineOthers = 0;
    let total = 0;
    let selfInGroup = false;
    const names = [];
    for (const mid of group.members || []) {
      total += 1;
      if (mid === myId) {
        selfInGroup = true;
        names.push(state.self ? state.self.name : t("common.thisDevice"));
      } else if (state.peers.has(mid)) {
        onlineOthers += 1;
        names.push(state.peers.get(mid).name);
      } else {
        const known = state.knownPeers.get(mid);
        names.push((known && known.name) || (group.member_names && group.member_names[mid]) || t("common.offlineDevice"));
      }
    }
    // 自己是群成员时当然在线，但只有真的在成员列表里才算，避免旧数据把自己算多了
    const onlineTotal = onlineOthers + (selfInGroup ? 1 : 0);
    return { onlineOthers, onlineTotal, total, names };
  }

  function ensureRoom(roomId) {
    let room = state.rooms.get(roomId);
    if (!room) {
      room = { items: [], itemIndex: new Map(), unread: 0, lastActivity: 0 };
      state.rooms.set(roomId, room);
    }
    return room;
  }

  function touchRoomActivity(roomId) {
    const room = ensureRoom(roomId);
    room.lastActivity = ++state.activitySeq;
  }

  function roomLastActivity(roomId) {
    const room = state.rooms.get(roomId);
    return (room && room.lastActivity) || 0;
  }

  function sortByRecentActivity(list, roomIdOf, nameOf) {
    return list.sort((a, b) => {
      const actDiff = roomLastActivity(roomIdOf(b)) - roomLastActivity(roomIdOf(a));
      if (actDiff !== 0) return actDiff;
      const na = String(nameOf(a) || "").toLowerCase();
      const nb = String(nameOf(b) || "").toLowerCase();
      return na.localeCompare(nb) || String(a.id || "").localeCompare(String(b.id || ""));
    });
  }

  function roomPendingCount(roomId) {
    const room = state.rooms.get(roomId);
    if (!room) return 0;
    let count = 0;
    for (const x of room.items) {
      if (x.kind === "file" && !x.outgoing && x.status === "pending") {
        count += 1;
      } else if (x.kind === "bundle" && !x.outgoing) {
        const stats = computeBundleStats(x);
        if (stats.pendingInSlots > 0) count += stats.pendingInSlots;
      }
    }
    return count;
  }

  function roomLastPreview(roomId) {
    const room = state.rooms.get(roomId);
    if (!room || room.items.length === 0) return null;
    const last = room.items[room.items.length - 1];
    let text;
    if (last.kind === "bundle") {
      const stats = computeBundleStats(last);
      text = `[${formatBundleTitle(stats)}]`;
    } else if (last.kind === "file") {
      text = `[${last.is_dir ? t("preview.folder") : t("preview.file")}] ${last.file_name}`;
    } else {
      text = last.text.replace(/\s+/g, " ");
    }
    return { text, time: last.timestamp };
  }

  function syncUnread() {
    let total = 0;
    for (const room of state.rooms.values()) {
      total += room.unread || 0;
    }
    invoke("update_unread_count", { count: total }).catch(() => {});
  }

  function renderNicOptions() {
    if (!state.self) return;
    const ifaces = state.self.interfaces || [];
    const selected = state.self.selected_nic || "";
    const opts = [`<option value="">${escapeHtml(t("nic.autoAllN", { n: ifaces.length }))}</option>`];
    for (const nic of ifaces) {
      const tag = nic.is_vpn ? t("nic.vpnTag") : (nic.is_virtual ? t("nic.virtualTag") : "");
      const label = `${nic.name}${tag} · ${nic.ip}`;
      const sel = nic.ip === selected ? " selected" : "";
      opts.push(`<option value="${escapeHtml(nic.ip)}"${sel}>${escapeHtml(label)}</option>`);
    }
    const html = opts.join("");
    const val = ifaces.some((i) => i.ip === selected) ? selected : "";
    for (const selEl of [el.nicSelect, el.settingsNicSelect]) {
      if (!selEl) continue;
      selEl.innerHTML = html;
      selEl.value = val;
    }
  }

  function renderSettingsNetwork() {
    if (!state.self) return;
    const ifaces = state.self.interfaces || [];
    const vpnIfaces = ifaces.filter((i) => i.is_vpn);
    if (el.settingsVpnBadge) {
      el.settingsVpnBadge.classList.toggle("active", vpnIfaces.length > 0);
      el.settingsVpnBadge.textContent = vpnIfaces.length > 0
        ? t("settings.vpnActive", { n: vpnIfaces.length })
        : t("settings.vpnIdle");
    }
    if (el.settingsVpnStatus) {
      if (vpnIfaces.length === 0) {
        el.settingsVpnStatus.innerHTML = `<div class="settings-vpn-empty">${escapeHtml(t("settings.vpnEmpty"))}</div>`;
      } else {
        el.settingsVpnStatus.innerHTML = vpnIfaces.map((nic) => {
          const routes = (nic.routes || []).filter(Boolean);
          const routesHtml = routes.length > 0
            ? `<div class="settings-vpn-item-routes">${escapeHtml(t("settings.vpnRoutes", { routes: routes.join(", ") }))}</div>`
            : "";
          const cidr = nic.prefix_len ? `/${nic.prefix_len}` : "";
          const desc = nic.description && nic.description !== nic.name ? ` · ${nic.description}` : "";
          return `
            <div class="settings-vpn-item">
              <div class="settings-vpn-item-top">
                <span>${escapeHtml(nic.name)}${escapeHtml(desc)}</span>
                <span class="settings-vpn-item-ip">${escapeHtml(`${nic.ip}${cidr}`)}</span>
              </div>
              ${routesHtml}
            </div>
          `;
        }).join("");
      }
    }
    if (el.settingsLocalIps) {
      el.settingsLocalIps.textContent = (state.self.local_ips || []).join(" / ") || "--";
    }
    if (el.settingsPorts) {
      el.settingsPorts.textContent = `TCP ${state.self.tcp_port} · UDP ${state.self.discovery_port}`;
    }
    renderFirewallStatus();
  }

  function renderFirewallStatus(forceShowCmd = false) {
    if (!el.settingsFwCard) return;
    const fw = state.firewallStatus;
    if (!fw) {
      if (el.settingsFwBadge) {
        el.settingsFwBadge.className = "settings-vpn-pill";
        el.settingsFwBadge.textContent = t("settings.fwChecking");
      }
      if (el.settingsFwDetail) {
        el.settingsFwDetail.textContent = t("settings.fwChecking");
      }
      if (el.settingsFwCmdRow) el.settingsFwCmdRow.classList.add("hidden");
      return;
    }
    el.settingsFwCard.classList.toggle("hidden", fw.supported === false);
    if (fw.supported === false) return;

    const pillCls = (fw.status === "ok" || fw.status === "inactive")
      ? "active"
      : (fw.status === "needs_repair" || fw.status === "unknown")
        ? "warn"
        : "";
    const pillKey = fw.status === "ok"
      ? "settings.fwOk"
      : fw.status === "needs_repair"
        ? "settings.fwNeedsRepair"
        : fw.status === "inactive"
          ? "settings.fwInactive"
          : "settings.fwUnknown";
    if (el.settingsFwBadge) {
      el.settingsFwBadge.className = `settings-vpn-pill ${pillCls}`.trim();
      el.settingsFwBadge.textContent = t(pillKey);
    }

    const backend = fw.backend === "none" ? "Firewall" : fw.backend;
    if (el.settingsFwDetail) {
      if (fw.status === "inactive") {
        el.settingsFwDetail.textContent = t("settings.fwDetailInactive", { backend });
      } else if (fw.has_block_rule) {
        el.settingsFwDetail.textContent = t("settings.fwDetailBlock", { backend });
      } else if (fw.status === "unknown") {
        el.settingsFwDetail.textContent = t("settings.fwDetailUnknown", { backend });
      } else {
        el.settingsFwDetail.textContent = t("settings.fwDetailPorts", {
          backend,
          tcp: fw.tcp_port,
          tcpSt: fw.tcp_allowed ? t("settings.fwAllowed") : t("settings.fwBlocked"),
          udp: fw.udp_port,
          udpSt: fw.udp_allowed ? t("settings.fwAllowed") : t("settings.fwBlocked"),
        });
      }
    }

    const showCmd = Boolean(fw.manual_cmd) && (forceShowCmd || fw.status === "needs_repair" || fw.status === "unknown");
    if (el.settingsFwCmdRow && el.settingsFwCmd) {
      el.settingsFwCmd.textContent = fw.manual_cmd || "";
      el.settingsFwCmdRow.classList.toggle("hidden", !showCmd);
    }
  }

  async function refreshFirewallStatus() {
    if (!el.settingsFwCard) return;
    if (el.btnFirewallCheck) el.btnFirewallCheck.disabled = true;
    try {
      state.firewallStatus = await invoke("check_firewall_status");
      renderFirewallStatus();
    } catch (err) {
      if (el.settingsFwBadge) {
        el.settingsFwBadge.className = "settings-vpn-pill warn";
        el.settingsFwBadge.textContent = t("settings.fwUnknown");
      }
      if (el.settingsFwDetail) el.settingsFwDetail.textContent = String(err);
    } finally {
      if (el.btnFirewallCheck) el.btnFirewallCheck.disabled = false;
    }
  }

  function renderSelf() {
    if (!state.self) return;
    el.selfName.textContent = state.self.name;
    el.selfAvatar.textContent = firstChar(state.self.name);
    el.selfAvatar.style.background = hashColor(state.self.id);
    el.selfAddr.textContent = `${state.self.primary_ip}:${state.self.tcp_port}`;
    const allIps = (state.self.local_ips || []).join(" / ");
    const nicMode = state.self.selected_nic
      ? t("nic.lockedMode", { nic: state.self.selected_nic })
      : t("nic.autoMode");
    el.btnCopyAddr.title = t("self.addrTitle", {
      mode: nicMode,
      ips: allIps,
      port: state.self.tcp_port,
      dport: state.self.discovery_port,
    });
    el.multiTag.classList.toggle("hidden", state.self.is_primary);
    el.chkAutoAccept.checked = !!state.self.auto_accept;
    const notifySupported = state.self.notify_supported !== false;
    el.chkNotify.checked = notifySupported && state.self.notify_enabled !== false;
    const notifyRow = el.chkNotify.closest(".setting-item");
    if (notifyRow) notifyRow.classList.toggle("hidden", !notifySupported);
    el.chkCloseToTray.checked = state.self.close_to_tray !== false;
    if (el.chkAutoStart) el.chkAutoStart.checked = !!state.self.auto_start;
    el.saveDirText.textContent = state.self.save_dir;
    el.saveDirText.title = state.self.save_dir;
    el.btnOpenSaveDirMain.title = t("dir.openTitle", { dir: state.self.save_dir });
    if (el.configPathText) {
      el.configPathText.textContent = state.self.config_path || "--";
      el.configPathText.title = state.self.config_path || "";
    }
    if (el.versionText && state.self.version) {
      el.versionText.textContent = `v${state.self.version}`;
    }
    if (el.settingsNavVer && state.self.version) {
      el.settingsNavVer.textContent = `v${state.self.version}`;
    }
    renderNicOptions();
    renderSettingsNetwork();
  }

  function renderBadge(roomId) {
    const room = state.rooms.get(roomId);
    const pending = roomPendingCount(roomId);
    if (pending > 0) return `<span class="badge badge-warn" title="${escapeHtml(t("badge.pendingTitle", { n: pending }))}">${pending}</span>`;
    if (room && room.unread > 0) return `<span class="badge">${room.unread > 99 ? "99+" : room.unread}</span>`;
    return "";
  }

  function renderPeers() {
    const online = sortByRecentActivity(Array.from(state.peers.values()), (p) => p.id, (p) => p.name);
    const customGroups = sortByRecentActivity(Array.from(state.groups.values()), (g) => GROUP_PREFIX + g.id, (g) => g.name);
    el.peerCount.textContent = String(online.length);

    const offlineWithHistory = [];
    for (const [id, room] of state.rooms.entries()) {
      if (isGroupRoom(id) || state.peers.has(id) || room.items.length === 0) continue;
      const info = state.knownPeers.get(id) || { id, name: t("common.offlineDevice"), os: "", ip: "", tcp_port: 0 };
      offlineWithHistory.push(info);
    }
    sortByRecentActivity(offlineWithHistory, (p) => p.id, (p) => p.name);

    const parts = [];

    // Built-in all-online broadcast room
    const grpPreview = roomLastPreview(GROUP_ALL_ID);
    parts.push(`
      <div class="peer-item ${state.activeId === GROUP_ALL_ID ? "active" : ""}" data-room="${GROUP_ALL_ID}">
        <div class="avatar avatar-sm avatar-group">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/>
            <circle cx="9" cy="7" r="4"/>
            <path d="M22 21v-2a4 4 0 0 0-3-3.87"/>
            <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
          </svg>
        </div>
        <div class="peer-body">
          <div class="peer-top">
            <span class="peer-name">${escapeHtml(t("allRoom.name"))}</span>
            <span class="peer-time">${grpPreview ? formatTime(grpPreview.time) : escapeHtml(t("count.devices", { n: online.length }))}</span>
          </div>
          <div class="peer-sub">
            <span class="peer-preview">${grpPreview ? escapeHtml(grpPreview.text) : escapeHtml(t("allRoom.preview"))}</span>
            ${renderBadge(GROUP_ALL_ID)}
          </div>
        </div>
      </div>
    `);

    // Custom groups
    if (customGroups.length > 0) {
      parts.push(`<div class="section-divider">${escapeHtml(t("groups.mine", { n: customGroups.length }))}</div>`);
      for (const g of customGroups) {
        const roomId = GROUP_PREFIX + g.id;
        const stats = groupOnlineStats(g);
        const preview = roomLastPreview(roomId);
        parts.push(`
          <div class="peer-item ${state.activeId === roomId ? "active" : ""}" data-room="${escapeHtml(roomId)}">
            <div class="avatar avatar-sm avatar-group-custom">${escapeHtml(firstChar(g.name))}</div>
            <div class="peer-body">
              <div class="peer-top">
                <span class="peer-name">${escapeHtml(g.name)}</span>
                <span class="peer-time">${preview ? formatTime(preview.time) : `${stats.onlineTotal}/${stats.total}`}</span>
              </div>
              <div class="peer-sub">
                <span class="peer-preview">${preview ? escapeHtml(preview.text) : escapeHtml(t("groups.summary", { total: stats.total, online: stats.onlineTotal }))}</span>
                ${renderBadge(roomId)}
              </div>
            </div>
          </div>
        `);
      }
    }

    // Online peers
    parts.push(`<div class="section-divider">${escapeHtml(t("online.title", { n: online.length }))}</div>`);
    if (online.length === 0) {
      parts.push(`
        <div class="empty-peers">
          <div class="empty-peers-title">${escapeHtml(t("online.searching"))}</div>
          <div class="empty-peers-desc">${escapeHtml(t("online.searchingDesc"))}</div>
          <button class="btn btn-ghost btn-xs" id="btnEmptyAdd">${escapeHtml(t("online.addManual"))}</button>
        </div>
      `);
    } else {
      for (const p of online) {
        parts.push(renderPeerRow(p, true));
      }
    }

    // Offline history
    if (offlineWithHistory.length > 0) {
      parts.push(`<div class="section-divider">${escapeHtml(t("offline.title"))}</div>`);
      for (const p of offlineWithHistory) {
        parts.push(renderPeerRow(p, false));
      }
    }

    el.peerList.innerHTML = parts.join("");

    el.peerList.querySelectorAll(".peer-item").forEach((node) => {
      node.addEventListener("click", (e) => {
        if (e.target.closest(".peer-remove")) return;
        selectRoom(node.dataset.room);
      });
    });
    el.peerList.querySelectorAll(".peer-remove").forEach((btn) => {
      btn.addEventListener("click", async (e) => {
        e.stopPropagation();
        await invoke("remove_peer", { peerId: btn.dataset.removePeer });
      });
    });
    const emptyAdd = $("btnEmptyAdd");
    if (emptyAdd) emptyAdd.addEventListener("click", openAddModal);

    renderWelcomeQuick();
    if (state.activeId) renderChatHeader();
  }

  function renderPeerRow(p, isOnline) {
    const preview = roomLastPreview(p.id);
    const manualTag = isOnline && p.manual ? `<span class="tag tag-manual" title="${escapeHtml(t("peer.manualTitle"))}">${escapeHtml(t("peer.manualTag"))}</span>` : "";
    const removeBtn = isOnline && p.manual
      ? `<button class="icon-btn icon-btn-xs peer-remove" data-remove-peer="${escapeHtml(p.id)}" title="${escapeHtml(t("peer.removeTitle"))}" aria-label="${escapeHtml(t("common.remove"))}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>`
      : "";
    const subText = preview
      ? escapeHtml(preview.text)
      : isOnline
        ? escapeHtml(`${p.os ? p.os + " · " : ""}${p.ip}`)
        : t("common.offline");

    return `
      <div class="peer-item ${state.activeId === p.id ? "active" : ""} ${isOnline ? "" : "offline"}" data-room="${escapeHtml(p.id)}">
        <div class="avatar avatar-sm" style="background:${hashColor(p.id)}">
          ${escapeHtml(firstChar(p.name))}
          <span class="avatar-dot ${isOnline ? "" : "offline"}"></span>
        </div>
        <div class="peer-body">
          <div class="peer-top">
            <span class="peer-name">${escapeHtml(p.name)}</span>
            ${manualTag}
            <span class="peer-time">${preview ? formatTime(preview.time) : ""}</span>
          </div>
          <div class="peer-sub">
            <span class="peer-preview">${subText}</span>
            ${renderBadge(p.id)}
          </div>
        </div>
        ${removeBtn}
      </div>
    `;
  }

  function renderWelcomeQuick() {
    if (state.activeId !== null) return;
    const online = sortByRecentActivity(Array.from(state.peers.values()), (p) => p.id, (p) => p.name);
    const btns = online.slice(0, 5).map((p) => `
      <button class="quick-chip" data-quick="${escapeHtml(p.id)}">
        <span class="quick-dot"></span>
        ${escapeHtml(p.name)}
      </button>
    `);
    btns.push(`<button class="btn btn-ghost btn-sm" id="btnWelcomeAdd">${escapeHtml(t("welcome.manualIp"))}</button>`);
    btns.push(`<button class="btn btn-ghost btn-sm" id="btnWelcomeDir">${escapeHtml(t("welcome.openDir"))}</button>`);
    el.welcomeQuick.innerHTML = btns.join("");
    el.welcomeQuick.querySelectorAll(".quick-chip").forEach((btn) => {
      btn.addEventListener("click", () => selectRoom(btn.dataset.quick));
    });
    $("btnWelcomeAdd").addEventListener("click", openAddModal);
    $("btnWelcomeDir").addEventListener("click", () => invoke("open_save_dir").catch((e) => toast(String(e), "error")));
  }

  function selectRoom(roomId) {
    state.activeId = roomId;
    const room = ensureRoom(roomId);
    room.unread = 0;
    el.welcomeView.classList.add("hidden");
    el.chatView.classList.remove("hidden");
    renderPeers();
    renderChatHeader();
    renderMessages(true);
    syncUnread();
    if (!el.msgInput.disabled) el.msgInput.focus();
  }

  function showWelcome() {
    state.activeId = null;
    el.chatView.classList.add("hidden");
    el.welcomeView.classList.remove("hidden");
    renderPeers();
  }

  function getActiveTargetLabel() {
    if (!state.activeId) return "";
    if (state.activeId === GROUP_ALL_ID) return t("allRoom.name");
    const gid = extractGroupId(state.activeId);
    if (gid) {
      const g = state.groups.get(gid);
      return g ? g.name : t("common.group");
    }
    const p = state.peers.get(state.activeId) || state.knownPeers.get(state.activeId);
    return p ? p.name : t("common.device");
  }

  function canSendToActive() {
    if (!state.activeId) return false;
    if (state.activeId === GROUP_ALL_ID) return state.peers.size > 0;
    const gid = extractGroupId(state.activeId);
    if (gid) {
      const g = state.groups.get(gid);
      return g ? groupOnlineStats(g).onlineOthers > 0 : false;
    }
    return state.peers.has(state.activeId);
  }

  function renderChatHeader() {
    const id = state.activeId;
    if (!id) return;
    const gid = extractGroupId(id);

    if (id === GROUP_ALL_ID) {
      const count = state.peers.size;
      el.chatAvatar.className = "avatar avatar-sm avatar-group";
      el.chatAvatar.style.background = "";
      el.chatAvatar.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`;
      el.chatTitle.textContent = t("allRoom.name");
      el.chatStatusTag.className = `tag ${count > 0 ? "tag-online" : "tag-offline"}`;
      el.chatStatusTag.textContent = count > 0 ? t("allRoom.onlineTag", { n: count }) : t("allRoom.noDevices");
      el.chatSubtitle.textContent = t("allRoom.subtitle");
      el.chatSubtitle.title = "";
      el.btnManageGroup.classList.add("hidden");
    } else if (gid) {
      const g = state.groups.get(gid);
      if (!g) {
        showWelcome();
        return;
      }
      const stats = groupOnlineStats(g);
      el.chatAvatar.className = "avatar avatar-sm avatar-group-custom";
      el.chatAvatar.style.background = "";
      el.chatAvatar.textContent = firstChar(g.name);
      el.chatTitle.textContent = g.name;
      el.chatStatusTag.className = `tag ${stats.onlineOthers > 0 ? "tag-online" : "tag-offline"}`;
      el.chatStatusTag.textContent = t("groups.onlineTag", { a: stats.onlineTotal, b: stats.total });
      const memberStr = stats.names.join(t("groups.sep"));
      el.chatSubtitle.textContent = t("groups.memberPrefix", { names: memberStr });
      el.chatSubtitle.title = memberStr;
      el.btnManageGroup.classList.remove("hidden");
    } else {
      const online = state.peers.get(id);
      const p = online || state.knownPeers.get(id) || { id, name: t("common.offlineDevice"), os: "", ip: "", tcp_port: 0 };
      el.chatAvatar.className = "avatar avatar-sm";
      el.chatAvatar.style.background = hashColor(p.id);
      el.chatAvatar.textContent = firstChar(p.name);
      el.chatTitle.textContent = p.name;
      el.chatStatusTag.className = `tag ${online ? "tag-online" : "tag-offline"}`;
      el.chatStatusTag.textContent = online ? (online.manual ? t("peer.direct") : t("common.online")) : t("common.offline");
      const allPeerIps = (online && online.ips && online.ips.length > 1) ? online.ips.join(", ") : "";
      el.chatSubtitle.textContent = online
        ? `${p.os ? p.os + " · " : ""}${p.ip}:${p.tcp_port}`
        : t("chat.peerOfflineDesc");
      el.chatSubtitle.title = allPeerIps ? t("peer.ipTitle", { ip: p.ip, ips: allPeerIps }) : "";
      el.btnManageGroup.classList.add("hidden");
    }

    const enabled = canSendToActive();
    el.btnSendFileTop.disabled = !enabled;
    el.btnSendFolderTop.disabled = !enabled;
    el.btnAttach.disabled = !enabled;
    el.btnAttachFolder.disabled = !enabled;
    el.msgInput.disabled = !enabled;
    el.btnSend.disabled = !enabled;
    el.msgInput.placeholder = enabled
      ? t("chat.inputPlaceholder")
      : id === GROUP_ALL_ID
        ? t("chat.waitOnline")
        : gid
          ? t("chat.groupNoOnline")
          : t("chat.peerOffline");
  }

  function isNearBottom() {
    const m = el.messages;
    return m.scrollHeight - m.scrollTop - m.clientHeight < 90;
  }

  function scrollToBottom() {
    el.messages.scrollTop = el.messages.scrollHeight;
  }

  function formatGroupDelivered(delivered, total, offline) {
    if (delivered === undefined || delivered === null) return t("msg.delivered");
    const d = Number(delivered) || 0;
    const tot = total !== undefined && total !== null ? Number(total) : d;
    const off = Number(offline) || 0;
    if (d === tot) {
      return off > 0
        ? t("msg.deliveredOffline", { n: d, offline: off })
        : t("msg.deliveredCount", { n: d });
    }
    return off > 0
      ? t("msg.deliveredPartialOffline", { d, t: tot, offline: off })
      : t("msg.deliveredPartial", { d, t: tot });
  }

  function formatTransferSizeLine(item) {
    if (item.isGroupAgg) {
      const sizeText = item.is_dir
        ? (Number(item.file_count ?? 0) === 0 ? t("file.emptyFolder") : t("file.dirSize", { count: Number(item.file_count ?? 0), size: formatBytes(item.file_size) }))
        : formatBytes(item.file_size);
      return sizeText;
    }
    if (item.is_dir) {
      const cnt = Number(item.file_count ?? 0);
      if (item.status === "transferring") {
        return t("file.dirTransferring", { count: cnt, transferred: formatBytes(item.transferred), total: formatBytes(item.file_size) });
      }
      return cnt === 0 ? t("file.emptyFolder") : t("file.dirSize", { count: cnt, size: formatBytes(item.file_size) });
    }
    return item.status === "transferring"
      ? `${formatBytes(item.transferred)} / ${formatBytes(item.file_size)}`
      : formatBytes(item.file_size);
  }

  function computeSlotStats(slot, expectedTargets) {
    const trs = Array.from(slot.transfers.values());
    const totalTargets = Math.max(expectedTargets || 1, trs.length);
    let completed = 0, pending = 0, transferring = 0, declined = 0, cancelled = 0, failed = 0;
    let transferred = 0, speedBps = 0;
    let savePath = slot.save_path || null;
    for (const tr of trs) {
      if (tr.save_path && (tr.status === "completed" || !savePath)) savePath = tr.save_path;
      const cap = Math.max(0, Number(slot.file_size) || 0);
      if (tr.status === "completed") {
        completed += 1;
        transferred += cap;
      } else if (tr.status === "transferring") {
        transferring += 1;
        transferred += Math.min(cap, Number(tr.transferred) || 0);
        speedBps += Number(tr.speed_bps) || 0;
      } else if (tr.status === "pending") {
        pending += 1;
      } else if (tr.status === "declined") {
        declined += 1;
      } else if (tr.status === "cancelled") {
        cancelled += 1;
      } else if (tr.status === "failed") {
        failed += 1;
      }
    }
    const targetTotalSize = (Number(slot.file_size) || 0) * totalTargets;
    const pct = targetTotalSize > 0
      ? Math.min(100, Math.round((transferred / targetTotalSize) * 100))
      : (completed > 0 ? 100 : 0);
    let status;
    if (transferring > 0) status = "transferring";
    else if (pending > 0) status = "pending";
    else if (completed > 0) status = "completed";
    else if (trs.length > 0 && declined === trs.length) status = "declined";
    else if (cancelled > 0) status = "cancelled";
    else status = "failed";
    return {
      slot,
      trs,
      totalTargets,
      completed,
      pending,
      transferring,
      declined,
      cancelled,
      failed,
      transferred,
      targetTotalSize,
      speedBps,
      pct,
      status,
      savePath,
      isActive: pending > 0 || transferring > 0,
    };
  }

  function formatBundleTitle(stats) {
    if (stats.folderCount > 0 && stats.fileCount > 0) {
      return t("bundle.titleMixed", { f: stats.fileCount, d: stats.folderCount });
    }
    if (stats.folderCount > 0) {
      return t("bundle.titleFolders", { n: stats.folderCount });
    }
    return t("bundle.titleFiles", { n: Math.max(stats.expectedTotal, stats.fileCount) });
  }

  function computeBundleStats(bundle) {
    const rawSlots = Array.from(bundle.slots.values()).sort((a, b) => a.index - b.index);
    const expectedTargets = bundle.outgoing && bundle.is_group ? Math.max(1, bundle.target_count || 1) : 1;
    const expectedTotal = Math.max(bundle.batch_total || rawSlots.length, rawSlots.length);
    let fileCount = 0, folderCount = 0, totalSize = 0;
    let aggTransferred = 0, aggTotalSize = 0, speedBps = 0;
    let completedSlots = 0, pendingInSlots = 0, pendingOutSlots = 0, transferringSlots = 0;
    let declinedSlots = 0, cancelledSlots = 0, failedSlots = 0;
    const peerSlotDone = new Map();
    const slotStats = [];

    for (const slot of rawSlots) {
      if (slot.is_dir) folderCount += 1;
      else fileCount += 1;
      totalSize += Number(slot.file_size) || 0;
      const ss = computeSlotStats(slot, expectedTargets);
      slotStats.push(ss);
      aggTransferred += ss.transferred;
      aggTotalSize += ss.targetTotalSize;
      speedBps += ss.speedBps;
      if (ss.status === "transferring") transferringSlots += 1;
      else if (ss.status === "pending") {
        if (bundle.outgoing) pendingOutSlots += 1;
        else pendingInSlots += 1;
      } else if (ss.status === "completed") completedSlots += 1;
      else if (ss.status === "declined") declinedSlots += 1;
      else if (ss.status === "cancelled") cancelledSlots += 1;
      else failedSlots += 1;

      if (bundle.outgoing && bundle.is_group) {
        for (const tr of ss.trs) {
          if (tr.status === "completed") {
            peerSlotDone.set(tr.peer_id, (peerSlotDone.get(tr.peer_id) || 0) + 1);
          }
        }
      }
    }

    let deliveredPeers = 0;
    if (bundle.outgoing && bundle.is_group) {
      for (const cnt of peerSlotDone.values()) {
        if (cnt >= expectedTotal) deliveredPeers += 1;
      }
    }

    const pct = aggTotalSize > 0
      ? Math.min(100, Math.round((aggTransferred / aggTotalSize) * 100))
      : (completedSlots > 0 && completedSlots === rawSlots.length ? 100 : 0);

    let status;
    if (transferringSlots > 0) status = "transferring";
    else if (pendingInSlots > 0 || pendingOutSlots > 0) status = "pending";
    else if (completedSlots > 0) status = "completed";
    else if (rawSlots.length > 0 && declinedSlots === rawSlots.length) status = "declined";
    else if (cancelledSlots > 0) status = "cancelled";
    else status = "failed";

    let actSig;
    if (!bundle.outgoing && pendingInSlots > 0) actSig = "accept-all,decline-all";
    else if (pendingOutSlots > 0 || transferringSlots > 0) actSig = "cancel-all";
    else if (!bundle.outgoing && completedSlots > 0) actSig = "open-dir,open-detail";
    else actSig = "open-detail";

    return {
      slotStats,
      fileCount,
      folderCount,
      expectedTotal,
      expectedTargets,
      deliveredPeers,
      totalSize,
      aggTransferred,
      aggTotalSize,
      speedBps,
      pct,
      completedSlots,
      pendingInSlots,
      pendingOutSlots,
      transferringSlots,
      declinedSlots,
      cancelledSlots,
      failedSlots,
      status,
      actSig,
    };
  }

  function buildBundleStatusText(bundle, stats) {
    let statusText = "";
    let statusClass = "";
    let showProgress = false;
    let barClass = "";
    let barWidth = `${stats.pct}%`;

    if (stats.status === "pending") {
      if (bundle.outgoing) {
        statusText = bundle.is_group
          ? t("bundle.waitingPeerGroup", { d: stats.deliveredPeers, t: stats.expectedTargets })
          : t("bundle.waitingPeer", { n: stats.expectedTotal });
        showProgress = true;
        barClass = "indeterminate";
        barWidth = "";
      } else {
        statusText = t("bundle.waitingIn", { n: stats.pendingInSlots || stats.expectedTotal });
        statusClass = "warn";
      }
    } else if (stats.status === "transferring") {
      const spd = formatSpeed(stats.speedBps);
      const base = bundle.outgoing
        ? t("bundle.sending", { pct: stats.pct })
        : t("bundle.receiving", { pct: stats.pct });
      if (bundle.outgoing && bundle.is_group) {
        const deliv = formatGroupDelivered(stats.deliveredPeers, stats.expectedTargets, 0);
        statusText = `${base} · ${deliv}${spd ? " · " + spd : ""}`;
      } else {
        statusText = `${base}${spd ? " · " + spd : ""}`;
      }
      showProgress = true;
    } else if (stats.status === "completed") {
      if (bundle.outgoing && bundle.is_group) {
        statusText = formatGroupDelivered(stats.deliveredPeers, stats.expectedTargets, 0);
        statusClass = "ok";
      } else if (stats.completedSlots === stats.expectedTotal) {
        statusText = bundle.outgoing
          ? t("bundle.sentAll", { c: stats.completedSlots, t: stats.expectedTotal })
          : t("bundle.receivedAll", { c: stats.completedSlots, t: stats.expectedTotal });
        statusClass = "ok";
      } else {
        statusText = bundle.outgoing
          ? t("bundle.partialSent", { c: stats.completedSlots, t: stats.expectedTotal })
          : t("bundle.partialReceived", { c: stats.completedSlots, t: stats.expectedTotal });
        statusClass = "warn";
      }
      showProgress = true;
      barClass = "done";
      barWidth = `${stats.completedSlots === stats.expectedTotal ? 100 : stats.pct}%`;
    } else if (stats.status === "declined") {
      statusText = bundle.outgoing ? t("bundle.declinedPeer") : t("bundle.declinedAll");
      statusClass = "err";
    } else if (stats.status === "cancelled") {
      statusText = t("bundle.cancelledAll");
      statusClass = "err";
    } else {
      statusText = t("bundle.failedAll");
      statusClass = "err";
      showProgress = true;
      barClass = "error";
    }
    return { statusText, statusClass, showProgress, barClass, barWidth };
  }

  function buildBundleCardInner(bundle) {
    const stats = computeBundleStats(bundle);
    const st = buildBundleStatusText(bundle, stats);
    const title = formatBundleTitle(stats);
    const previewItems = stats.slotStats.slice(0, 3);
    const remaining = Math.max(0, stats.expectedTotal - previewItems.length);
    const previewRows = previewItems.map((ss) => {
      const b = fileBadgeInfo(ss.slot.file_name, ss.slot.is_dir);
      const media = (bundle.outgoing || ss.status === "completed") && ss.savePath
        ? mediaPreviewInfo(ss.slot.file_name, ss.slot.is_dir, ss.savePath)
        : null;
      const lead = media
        ? desktopMediaPreviewHtml(media, "bundle-preview-media", ss.slot.file_name)
        : `<span class="bundle-preview-dot" style="background:${b.color}"></span>`;
      return `<div class="bundle-preview-row">
        ${lead}
        <span class="bundle-preview-name">${escapeHtml(ss.slot.file_name)}</span>
        <span class="bundle-preview-size">${escapeHtml(formatBytes(ss.slot.file_size))}</span>
      </div>`;
    }).join("");
    const moreHtml = remaining > 0
      ? `<div class="bundle-more">${escapeHtml(t("bundle.moreFiles", { n: remaining }))}</div>`
      : "";

    let btns = "";
    if (stats.actSig === "accept-all,decline-all") {
      btns = `
        <button class="btn btn-ghost btn-xs" data-act="decline-all">${escapeHtml(t("bundle.declineAll"))}</button>
        <button class="btn btn-primary btn-xs" data-act="accept-all">${escapeHtml(t("bundle.acceptAll"))}</button>
      `;
    } else if (stats.actSig === "cancel-all") {
      btns = `<button class="btn btn-danger-ghost btn-xs" data-act="cancel-all">${escapeHtml(t("bundle.cancelAll"))}</button>`;
    } else if (stats.actSig === "open-dir,open-detail") {
      btns = `
        <button class="btn btn-ghost btn-xs" data-act="open-dir">${escapeHtml(t("bundle.openDir"))}</button>
        <button class="btn btn-primary btn-xs" data-act="open-detail">${escapeHtml(t("bundle.viewDetails"))}</button>
      `;
    } else {
      btns = `<button class="btn btn-ghost btn-xs" data-act="open-detail">${escapeHtml(t("bundle.viewDetails"))}</button>`;
    }

    return {
      stats,
      pendingIn: !bundle.outgoing && stats.pendingInSlots > 0,
      html: `
        <div class="file-head">
          <div class="bundle-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
              <polyline points="14 2 14 8 20 8"/>
            </svg>
            <span class="bundle-count-pill">${stats.expectedTotal}</span>
          </div>
          <div class="file-info">
            <div class="file-name">${escapeHtml(title)}</div>
            <div class="file-size">${escapeHtml(formatBytes(stats.totalSize))} · ${escapeHtml(t("bundle.clickHint"))}</div>
          </div>
          <svg class="bundle-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
        </div>
        <div class="bundle-preview-list">${previewRows}${moreHtml}</div>
        ${st.showProgress ? `<div class="progress-track"><div class="progress-bar ${st.barClass}" ${st.barWidth ? `style="width:${st.barWidth}"` : ""}></div></div>` : ""}
        <div class="file-foot">
          <span class="file-status ${st.statusClass}" title="${escapeHtml(st.statusText)}">${escapeHtml(st.statusText)}</span>
          <div class="file-btns">${btns}</div>
        </div>
      `,
    };
  }

  function buildFileCardInner(item) {
    const badge = fileBadgeInfo(item.file_name, item.is_dir);
    let pct;
    if (item.isGroupAgg) {
      pct = item.agg_total_size > 0
        ? Math.min(100, Math.round((item.agg_transferred / item.agg_total_size) * 100))
        : item.status === "completed" ? 100 : 0;
    } else {
      pct = item.file_size > 0
        ? Math.min(100, Math.round((item.transferred / item.file_size) * 100))
        : item.status === "completed" ? 100 : 0;
    }

    let statusText = "";
    let statusClass = "";
    let showProgress = false;
    let barClass = "";
    let barWidth = `${pct}%`;

    switch (item.status) {
      case "pending":
        if (item.outgoing) {
          statusText = item.isGroupAgg
            ? `${t("file.statusWaitingPeer")} (${item.delivered_count || 0}/${item.total_count || 1})`
            : t("file.statusWaitingPeer");
          showProgress = true;
          barClass = "indeterminate";
          barWidth = "";
        } else {
          statusText = item.is_dir ? t("file.statusWaitingFolder") : t("file.statusWaiting");
          statusClass = "warn";
        }
        break;
      case "transferring": {
        const spd = formatSpeed(item.speed_bps);
        const stateLabel = item.outgoing ? t("file.statusSending") : t("file.statusReceiving");
        if (item.isGroupAgg) {
          const deliv = formatGroupDelivered(item.delivered_count, item.total_count, 0);
          statusText = `${t("file.progress", { state: stateLabel, pct })} · ${deliv}${spd ? " · " + spd : ""}`.trim();
        } else {
          statusText = `${t("file.progress", { state: stateLabel, pct })} ${spd ? "· " + spd : ""}`.trim();
        }
        showProgress = true;
        break;
      }
      case "completed":
        if (item.isGroupAgg) {
          statusText = formatGroupDelivered(item.delivered_count, item.total_count, 0);
        } else {
          statusText = item.outgoing ? t("file.statusSent") : t("file.statusReceived");
        }
        statusClass = "ok";
        showProgress = true;
        barClass = "done";
        barWidth = "100%";
        break;
      case "declined":
        statusText = item.outgoing ? t("file.statusDeclinedPeer") : t("file.statusDeclined");
        statusClass = "err";
        break;
      case "cancelled":
        statusText = item.error || t("file.statusCancelled");
        statusClass = "err";
        break;
      case "failed":
        statusText = item.error || t("file.statusFailed");
        statusClass = "err";
        showProgress = true;
        barClass = "error";
        break;
    }

    let btns = "";
    if (item.status === "pending" && !item.outgoing) {
      btns = `
        <button class="btn btn-ghost btn-xs" data-act="decline">${escapeHtml(t("file.decline"))}</button>
        <button class="btn btn-primary btn-xs" data-act="accept">${escapeHtml(t("file.accept"))}</button>
      `;
    } else if (item.status === "pending" || item.status === "transferring") {
      btns = `<button class="btn btn-danger-ghost btn-xs" data-act="cancel">${escapeHtml(t("file.cancel"))}</button>`;
    } else if (item.status === "completed" && item.save_path) {
      const openLabel = item.is_dir ? t("file.openFolder") : t("file.openFile");
      const revealLabel = t("file.openLocation");
      btns = `<button class="btn btn-ghost btn-xs" data-act="reveal">${escapeHtml(revealLabel)}</button>
              <button class="btn btn-primary btn-xs" data-act="open">${escapeHtml(openLabel)}</button>`;
    }

    const iconHtml = badge.isDir
      ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>`
      : escapeHtml(badge.label);
    const media = (item.status === "completed" || item.outgoing)
      ? mediaPreviewInfo(item.file_name, item.is_dir, item.save_path)
      : null;

    return {
      pendingIn: !item.outgoing && item.status === "pending",
      html: `
        ${media ? desktopMediaPreviewHtml(media, "file-media", item.file_name) : ""}
        <div class="file-head">
          <div class="file-ext" style="background:${badge.color}">${iconHtml}</div>
          <div class="file-info">
            <div class="file-name" title="${escapeHtml(item.file_name)}">${escapeHtml(item.file_name)}</div>
            <div class="file-size">${escapeHtml(formatTransferSizeLine(item))}</div>
          </div>
        </div>
        ${showProgress ? `<div class="progress-track"><div class="progress-bar ${barClass}" ${barWidth ? `style="width:${barWidth}"` : ""}></div></div>` : ""}
        <div class="file-foot">
          <span class="file-status ${statusClass}" title="${escapeHtml(statusText)}">${escapeHtml(statusText)}</span>
          <div class="file-btns">${btns}</div>
        </div>
      `,
    };
  }

  function createItemNode(item, roomId) {
    const row = document.createElement("div");
    row.className = `msg-row ${item.outgoing ? "outgoing" : "incoming"}`;

    const isGrp = isGroupRoom(roomId);
    let senderLabel = "";
    if (isGrp && !item.outgoing) {
      senderLabel = item.from_name || t("msg.unknownDevice");
    }

    if (item.kind === "chat") {
      let statusHtml = "";
      if (item.outgoing) {
        if (item.status === "failed") {
          statusHtml = `<span class="err">${escapeHtml(item.error || t("msg.failed"))}</span>`;
        } else if (isGrp && item.delivered_count !== undefined && item.delivered_count !== null) {
          statusHtml = `<span>${escapeHtml(formatGroupDelivered(item.delivered_count, item.total_count, item.offline_count))}</span>`;
        } else if (item.error) {
          statusHtml = `<span>${escapeHtml(item.error)}</span>`;
        } else {
          statusHtml = `<span>${escapeHtml(t("msg.delivered"))}</span>`;
        }
      }
      row.innerHTML = `
        ${senderLabel ? `<div class="msg-sender">${escapeHtml(senderLabel)}</div>` : ""}
        <div class="bubble">${escapeHtml(item.text)}</div>
        <div class="msg-meta"><span>${formatTime(item.timestamp)}</span>${statusHtml}</div>
      `;
    } else if (item.kind === "bundle") {
      const built = buildBundleCardInner(item);
      row.innerHTML = `
        ${senderLabel ? `<div class="msg-sender">${escapeHtml(senderLabel)}</div>` : ""}
        <div class="file-card bundle-card ${built.pendingIn ? "pending-in" : ""}" data-batch-id="${escapeHtml(item.batch_id)}" data-status="${escapeHtml(built.stats.status)}" data-act-sig="${escapeHtml(built.stats.actSig)}" data-slot-count="${built.stats.slotStats.length}">${built.html}</div>
        <div class="msg-meta"><span>${formatTime(item.timestamp)}</span></div>
      `;
      const card = row.querySelector(".bundle-card");
      card.addEventListener("click", (e) => onBundleCardClick(e, item.batch_id, roomId));
    } else {
      const built = buildFileCardInner(item);
      row.innerHTML = `
        ${senderLabel ? `<div class="msg-sender">${escapeHtml(senderLabel)}</div>` : ""}
        <div class="file-card ${built.pendingIn ? "pending-in" : ""}" data-transfer-id="${escapeHtml(item.id)}" data-status="${escapeHtml(item.status)}">${built.html}</div>
        <div class="msg-meta"><span>${formatTime(item.timestamp)}</span></div>
      `;
      const card = row.querySelector(".file-card");
      card.addEventListener("click", (e) => onFileCardAction(e, item.id, roomId));
    }
    return row;
  }

  function updateBundleCardInPlace(bundle) {
    const card = el.messages.querySelector(`.bundle-card[data-batch-id="${CSS.escape(bundle.batch_id)}"]`);
    if (!card) return false;
    const stats = computeBundleStats(bundle);
    if (
      card.dataset.status === "transferring" &&
      stats.status === "transferring" &&
      card.dataset.actSig === stats.actSig &&
      card.dataset.slotCount === String(stats.slotStats.length)
    ) {
      const st = buildBundleStatusText(bundle, stats);
      const bar = card.querySelector(".progress-bar");
      const statusEl = card.querySelector(".file-status");
      if (bar) bar.style.width = `${stats.pct}%`;
      if (statusEl) {
        statusEl.textContent = st.statusText;
        statusEl.title = st.statusText;
      }
      return true;
    }
    const built = buildBundleCardInner(bundle);
    card.className = `file-card bundle-card ${built.pendingIn ? "pending-in" : ""}`;
    card.dataset.status = built.stats.status;
    card.dataset.actSig = built.stats.actSig;
    card.dataset.slotCount = String(built.stats.slotStats.length);
    card.innerHTML = built.html;
    return true;
  }

  function updateFileCardInPlace(item) {
    const card = el.messages.querySelector(`.file-card[data-transfer-id="${CSS.escape(item.id)}"]`);
    if (!card) return false;
    const prevStatus = card.dataset.status;
    if (prevStatus === "transferring" && item.status === "transferring") {
      const pct = item.isGroupAgg
        ? (item.agg_total_size > 0 ? Math.min(100, Math.round((item.agg_transferred / item.agg_total_size) * 100)) : 0)
        : (item.file_size > 0 ? Math.min(100, Math.round((item.transferred / item.file_size) * 100)) : 0);
      const bar = card.querySelector(".progress-bar");
      const sizeEl = card.querySelector(".file-size");
      const statusEl = card.querySelector(".file-status");
      if (bar) bar.style.width = `${pct}%`;
      if (sizeEl) sizeEl.textContent = formatTransferSizeLine(item);
      if (statusEl) {
        const spd = formatSpeed(item.speed_bps);
        const stateLabel = item.outgoing ? t("file.statusSending") : t("file.statusReceiving");
        if (item.isGroupAgg) {
          const deliv = formatGroupDelivered(item.delivered_count, item.total_count, 0);
          statusEl.textContent = `${t("file.progress", { state: stateLabel, pct })} · ${deliv}${spd ? " · " + spd : ""}`.trim();
        } else {
          statusEl.textContent = `${t("file.progress", { state: stateLabel, pct })} ${spd ? "· " + spd : ""}`.trim();
        }
      }
      return true;
    }
    const built = buildFileCardInner(item);
    card.className = `file-card ${built.pendingIn ? "pending-in" : ""}`;
    card.dataset.status = item.status;
    card.innerHTML = built.html;
    return true;
  }

  async function onBundleCardClick(e, batchId, roomId) {
    const mediaEl = e.target.closest(".m-media-preview");
    if (mediaEl) {
      e.stopPropagation();
      openMediaLightbox(mediaEl.dataset.mediaPath, mediaEl.dataset.mediaKind, mediaEl.dataset.mediaName);
      return;
    }
    const btn = e.target.closest("button[data-act]");
    if (!btn) {
      openBundleModal(roomId, batchId);
      return;
    }
    e.stopPropagation();
    const act = btn.dataset.act;
    try {
      if (act === "accept-all") {
        btn.disabled = true;
        await invoke("respond_batch_offer", { batchId, accept: true });
      } else if (act === "decline-all") {
        btn.disabled = true;
        await invoke("respond_batch_offer", { batchId, accept: false });
      } else if (act === "cancel-all") {
        btn.disabled = true;
        await invoke("cancel_batch", { batchId });
      } else if (act === "open-dir") {
        await invoke("open_save_dir");
      } else if (act === "open-detail") {
        openBundleModal(roomId, batchId);
      }
    } catch (err) {
      toast(String(err), "error");
    }
  }

  function openBundleModal(roomId, batchId) {
    state.openBundleModal = { roomId, batchId };
    renderBundleModal();
    el.bundleModal.classList.remove("hidden");
  }

  function closeBundleModal() {
    state.openBundleModal = null;
    el.bundleModal.classList.add("hidden");
  }

  function renderBundleModal() {
    if (!state.openBundleModal) return;
    const { roomId, batchId } = state.openBundleModal;
    const room = state.rooms.get(roomId);
    const bundle = room && room.itemIndex.get(`batch:${batchId}`);
    if (!bundle) {
      closeBundleModal();
      return;
    }
    const stats = computeBundleStats(bundle);
    el.bundleModalTitle.textContent = formatBundleTitle(stats);
    const subParts = [t("bundle.itemCount", { n: stats.expectedTotal, size: formatBytes(stats.totalSize) })];
    if (bundle.outgoing && bundle.is_group) {
      subParts.push(formatGroupDelivered(stats.deliveredPeers, stats.expectedTargets, 0));
    }
    el.bundleModalSub.textContent = subParts.join(" · ");

    const bulk = [];
    if (!bundle.outgoing && stats.pendingInSlots > 0) {
      bulk.push(`<button class="btn btn-primary btn-sm" data-bulk="accept-all">${escapeHtml(t("bundle.acceptAllLong"))}</button>`);
      bulk.push(`<button class="btn btn-ghost btn-sm" data-bulk="decline-all">${escapeHtml(t("bundle.declineAll"))}</button>`);
    } else if (stats.pendingOutSlots > 0 || stats.transferringSlots > 0) {
      bulk.push(`<button class="btn btn-danger-ghost btn-sm" data-bulk="cancel-all">${escapeHtml(t("bundle.cancelAll"))}</button>`);
    }
    if (!bundle.outgoing && stats.completedSlots > 0) {
      bulk.push(`<button class="btn btn-ghost btn-sm" data-bulk="open-dir">${escapeHtml(t("bundle.openDir"))}</button>`);
    }
    el.bundleModalActions.innerHTML = bulk.join("");
    el.bundleModalActions.classList.toggle("hidden", bulk.length === 0);

    el.bundleModalList.innerHTML = stats.slotStats.map((ss) => {
      const b = fileBadgeInfo(ss.slot.file_name, ss.slot.is_dir);
      const iconHtml = b.isDir
        ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>`
        : escapeHtml(b.label);
      let statusLabel = "";
      let stCls = "";
      if (ss.status === "pending") {
        statusLabel = bundle.outgoing ? t("bundle.itemWaitingPeer") : t("bundle.itemWaiting");
        stCls = bundle.outgoing ? "" : "warn";
      } else if (ss.status === "transferring") {
        statusLabel = bundle.outgoing
          ? t("bundle.itemSending", { pct: ss.pct })
          : t("bundle.itemReceiving", { pct: ss.pct });
      } else if (ss.status === "completed") {
        statusLabel = bundle.outgoing && bundle.is_group
          ? formatGroupDelivered(ss.completed, ss.totalTargets, 0)
          : (bundle.outgoing ? t("bundle.itemSent") : t("bundle.itemReceived"));
        stCls = "ok";
      } else if (ss.status === "declined") {
        statusLabel = bundle.outgoing ? t("bundle.itemDeclinedPeer") : t("bundle.itemDeclined");
        stCls = "err";
      } else if (ss.status === "cancelled") {
        statusLabel = t("bundle.itemCancelled");
        stCls = "err";
      } else {
        statusLabel = t("bundle.itemFailed");
        stCls = "err";
      }
      const sizeStr = ss.slot.is_dir
        ? t("file.dirSize", { count: Number(ss.slot.file_count ?? 0), size: formatBytes(ss.slot.file_size) })
        : formatBytes(ss.slot.file_size);

      let rowBtns = "";
      if (!bundle.outgoing && ss.pending > 0) {
        rowBtns = `
          <button class="btn btn-ghost btn-xs" data-slot="${ss.slot.index}" data-sact="decline">${escapeHtml(t("file.decline"))}</button>
          <button class="btn btn-primary btn-xs" data-slot="${ss.slot.index}" data-sact="accept">${escapeHtml(t("file.accept"))}</button>
        `;
      } else if (ss.isActive) {
        rowBtns = `<button class="btn btn-danger-ghost btn-xs" data-slot="${ss.slot.index}" data-sact="cancel">${escapeHtml(t("file.cancel"))}</button>`;
      } else if (ss.savePath && (ss.status === "completed" || bundle.outgoing)) {
        rowBtns = `
          <button class="btn btn-ghost btn-xs" data-slot="${ss.slot.index}" data-sact="reveal">${escapeHtml(t("file.openLocation"))}</button>
          <button class="btn btn-primary btn-xs" data-slot="${ss.slot.index}" data-sact="open">${escapeHtml(ss.slot.is_dir ? t("file.openFolder") : t("file.openFile"))}</button>
        `;
      }

      return `
        <div class="bundle-item-row">
          <div class="file-ext bundle-item-ext" style="background:${b.color}">${iconHtml}</div>
          <div class="bundle-item-meta">
            <div class="bundle-item-name" title="${escapeHtml(ss.slot.file_name)}">${escapeHtml(ss.slot.file_name)}</div>
            <div class="bundle-item-sub">
              <span>${escapeHtml(sizeStr)}</span>
              <span class="file-status ${stCls}">${escapeHtml(statusLabel)}</span>
            </div>
          </div>
          <div class="bundle-item-actions">${rowBtns}</div>
        </div>
      `;
    }).join("");
  }

  async function onFileCardAction(e, transferId, roomId) {
    const mediaEl = e.target.closest(".m-media-preview");
    if (mediaEl) {
      e.stopPropagation();
      openMediaLightbox(mediaEl.dataset.mediaPath, mediaEl.dataset.mediaKind, mediaEl.dataset.mediaName);
      return;
    }
    const btn = e.target.closest("button[data-act]");
    if (!btn) return;
    const act = btn.dataset.act;
    const room = state.rooms.get(roomId);
    const item = room && room.itemIndex.get(transferId);
    if (!item) return;

    try {
      if (act === "accept") {
        btn.disabled = true;
        await invoke("respond_file_offer", { transferId, accept: true });
      } else if (act === "decline") {
        btn.disabled = true;
        await invoke("respond_file_offer", { transferId, accept: false });
      } else if (act === "cancel") {
        btn.disabled = true;
        if (item.isGroupAgg && item.batch_id) {
          await invoke("cancel_batch", { batchId: item.batch_id });
        } else {
          await invoke("cancel_transfer", { transferId });
        }
      } else if (act === "open" && item.save_path) {
        await invoke("open_file", { path: item.save_path });
      } else if (act === "reveal" && item.save_path) {
        await invoke("reveal_in_folder", { path: item.save_path });
      }
    } catch (err) {
      toast(String(err), "error");
    }
  }

  // ---------- 文件卡片功能栏（右键）与分享 ----------
  let cardActionCtx = null;

  function hideCardActionBar() {
    if (el.cardActionBar) el.cardActionBar.classList.add("hidden");
  }

  function collectCardSharePaths(card) {
    const room = state.rooms.get(state.activeId);
    if (!room || !card) return null;
    if (card.dataset.batchId) {
      const bundle = room.itemIndex.get(`batch:${card.dataset.batchId}`);
      if (!bundle) return null;
      const paths = [];
      for (const slot of bundle.slots.values()) {
        if (slot.save_path && !paths.includes(slot.save_path)) paths.push(slot.save_path);
      }
      if (!paths.length) return null;
      return { paths, label: t("share.filesSummary", { n: paths.length }) };
    }
    const tid = card.dataset.transferId;
    if (!tid) return null;
    const item = room.itemIndex.get(tid);
    if (!item || !item.save_path) return null;
    if (!(item.status === "completed" || item.outgoing)) return null;
    return { paths: [item.save_path], label: item.file_name || t("share.filesSummary", { n: 1 }) };
  }

  function showCardActionBar(x, y, ctx) {
    if (!el.cardActionBar || !ctx) return;
    cardActionCtx = ctx;
    el.cardActionBar.innerHTML = `<button type="button" class="card-action-item" data-card-act="share">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
        <span>${escapeHtml(t("cardAction.share"))}</span>
      </button>`;
    el.cardActionBar.classList.remove("hidden");
    const rect = el.cardActionBar.getBoundingClientRect();
    const left = Math.max(8, Math.min(x, window.innerWidth - rect.width - 8));
    const top = Math.max(8, Math.min(y, window.innerHeight - rect.height - 8));
    el.cardActionBar.style.left = `${left}px`;
    el.cardActionBar.style.top = `${top}px`;
  }

  function closeShareDialog() {
    if (el.shareModal) el.shareModal.classList.add("hidden");
  }

  function renderSharePeerList() {
    if (!el.sharePeerList) return;
    const peers = Array.from(state.peers.values()).sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
    if (!peers.length) {
      el.sharePeerList.innerHTML = `<div class="share-empty">${escapeHtml(t("share.empty"))}</div>`;
      return;
    }
    el.sharePeerList.innerHTML = peers.map((p) => {
      const sub = p.ip ? `${p.ip}${p.tcp_port ? ":" + p.tcp_port : ""}` : "";
      return `<label class="share-peer-row">
          <input type="checkbox" value="${escapeHtml(p.id)}" />
          <span class="share-peer-meta">
            <span class="share-peer-name">${escapeHtml(p.name || t("common.offlineDevice"))}</span>
            ${sub ? `<span class="share-peer-sub">${escapeHtml(sub)}</span>` : ""}
          </span>
        </label>`;
    }).join("");
  }

  function openShareDialog(ctx) {
    if (!el.shareModal || !ctx || !ctx.paths.length) return;
    cardActionCtx = ctx;
    if (el.shareFileName) el.shareFileName.textContent = ctx.label || "";
    if (el.shareError) {
      el.shareError.textContent = "";
      el.shareError.classList.add("hidden");
    }
    if (el.btnShareSend) {
      el.btnShareSend.disabled = true;
      el.btnShareSend.textContent = t("share.send");
    }
    renderSharePeerList();
    el.shareModal.classList.remove("hidden");
  }

  async function submitShareToSelected() {
    if (!cardActionCtx || !el.sharePeerList) return;
    const selected = Array.from(el.sharePeerList.querySelectorAll('input[type="checkbox"]:checked')).map((c) => c.value);
    if (!selected.length) return;
    if (el.btnShareSend) {
      el.btnShareSend.disabled = true;
      el.btnShareSend.textContent = t("share.sending");
    }
    if (el.shareError) {
      el.shareError.textContent = "";
      el.shareError.classList.add("hidden");
    }
    const paths = cardActionCtx.paths || [];
    let okCount = 0;
    let lastErr = "";
    for (const peerId of selected) {
      try {
        const res = await invoke("send_files", { peerId, paths });
        const transfers = (res && res.transfers) || [];
        const errors = (res && res.errors) || [];
        for (const tr of transfers) upsertTransfer(peerId, tr);
        if (transfers.length) okCount += 1;
        if (errors.length) lastErr = errors[0];
      } catch (err) {
        lastErr = String(err || "");
      }
    }
    if (el.btnShareSend) {
      el.btnShareSend.disabled = false;
      el.btnShareSend.textContent = t("share.send");
    }
    if (okCount > 0) {
      closeShareDialog();
      toast(t("share.sent", { n: okCount }), "success", 2400);
    } else {
      const msg = lastErr || t("share.noFile");
      if (el.shareError) {
        el.shareError.textContent = t("share.failed", { err: msg });
        el.shareError.classList.remove("hidden");
      }
      toast(t("share.failed", { err: msg }), "error", 3600);
    }
  }

  function renderMessages(forceScroll = false) {
    const roomId = state.activeId;
    if (!roomId) return;
    const room = ensureRoom(roomId);
    const stick = forceScroll || isNearBottom();

    el.messages.innerHTML = "";
    if (room.items.length === 0) {
      el.messages.innerHTML = `
        <div class="messages-empty">
          ${escapeHtml(t("chat.emptyLine1"))}<br/>${escapeHtml(t("chat.emptyLine2"))}
        </div>
      `;
      return;
    }

    const frag = document.createDocumentFragment();
    for (const item of room.items) {
      const node = createItemNode(item, roomId);
      if (item.kind === "file") {
        const card = node.querySelector(".file-card");
        if (card) card.dataset.status = item.status;
      }
      frag.appendChild(node);
    }
    el.messages.appendChild(frag);
    if (stick) scrollToBottom();
  }

  function syncGroupAggItem(item) {
    const trs = Array.from(item.peerTransfers.values());
    const total = Math.max(Number(item.target_count) || 1, trs.length);
    let completed = 0, pending = 0, transferring = 0, declined = 0, cancelled = 0, failed = 0;
    let sumTransferred = 0, speedBps = 0;
    const singleSize = Number(item.file_size) || 0;
    for (const tr of trs) {
      if (tr.save_path && !item.save_path) item.save_path = tr.save_path;
      if (tr.status === "completed") {
        completed += 1;
        sumTransferred += singleSize;
      } else if (tr.status === "transferring") {
        transferring += 1;
        sumTransferred += Math.min(singleSize, Number(tr.transferred) || 0);
        speedBps += Number(tr.speed_bps) || 0;
      } else if (tr.status === "pending") {
        pending += 1;
      } else if (tr.status === "declined") {
        declined += 1;
      } else if (tr.status === "cancelled") {
        cancelled += 1;
      } else {
        failed += 1;
      }
    }
    if (transferring > 0) item.status = "transferring";
    else if (pending > 0) item.status = "pending";
    else if (completed > 0) item.status = "completed";
    else if (trs.length > 0 && declined === trs.length) item.status = "declined";
    else if (cancelled > 0) item.status = "cancelled";
    else item.status = "failed";
    item.delivered_count = completed;
    item.total_count = total;
    item.agg_transferred = sumTransferred;
    item.agg_total_size = singleSize * total;
    item.speed_bps = speedBps;
  }

  function upsertTransfer(roomId, tr) {
    const batchTotal = Number(tr.batch_total) || 0;
    if (tr.batch_id && batchTotal > 1) {
      const room = ensureRoom(roomId);
      const key = `batch:${tr.batch_id}`;
      let bundle = room.itemIndex.get(key);
      const isActive = state.activeId === roomId;
      const stick = isActive && isNearBottom();
      const isNewBundle = !bundle;

      if (!bundle) {
        bundle = {
          kind: "bundle",
          id: key,
          batch_id: tr.batch_id,
          batch_total: batchTotal,
          outgoing: !!tr.outgoing,
          is_group: !!tr.is_group,
          group_id: tr.group_id || null,
          target_count: Number(tr.target_count) || 1,
          from_id: tr.from_id,
          from_name: tr.from_name,
          peer_id: tr.peer_id,
          peer_name: tr.peer_name,
          timestamp: tr.timestamp,
          slots: new Map(),
        };
        room.items.push(bundle);
        room.itemIndex.set(key, bundle);
        touchRoomActivity(roomId);
        if ((!isActive || !isWindowActive()) && !bundle.outgoing) {
          room.unread += 1;
          syncUnread();
        }
      } else {
        bundle.batch_total = Math.max(bundle.batch_total, batchTotal);
        bundle.target_count = Math.max(bundle.target_count, Number(tr.target_count) || 1);
      }

      const slotIdx = (tr.batch_index !== undefined && tr.batch_index !== null)
        ? Number(tr.batch_index)
        : bundle.slots.size;
      let slot = bundle.slots.get(slotIdx);
      let statusChanged = isNewBundle;
      if (!slot) {
        slot = {
          index: slotIdx,
          file_name: tr.file_name,
          file_size: Number(tr.file_size) || 0,
          is_dir: !!tr.is_dir,
          file_count: tr.file_count ?? null,
          save_path: tr.save_path || null,
          transfers: new Map(),
        };
        bundle.slots.set(slotIdx, slot);
        statusChanged = true;
      }
      const prevTr = slot.transfers.get(tr.id);
      if (prevTr) {
        const oldRank = STATUS_RANK[prevTr.status] || 0;
        const newRank = STATUS_RANK[tr.status] || 0;
        if (newRank < oldRank) return bundle;
        if (newRank === oldRank && tr.status === "transferring" && (Number(tr.transferred) || 0) < (Number(prevTr.transferred) || 0)) {
          return bundle;
        }
        if (prevTr.status !== tr.status) statusChanged = true;
        slot.transfers.set(tr.id, { ...prevTr, ...tr });
      } else {
        slot.transfers.set(tr.id, { ...tr });
        statusChanged = true;
      }
      if (tr.save_path && (tr.status === "completed" || !slot.save_path)) {
        slot.save_path = tr.save_path;
      }

      if (isActive) {
        if (isNewBundle) {
          const empty = el.messages.querySelector(".messages-empty");
          if (empty) empty.remove();
          el.messages.appendChild(createItemNode(bundle, roomId));
          if (stick || bundle.outgoing) scrollToBottom();
        } else if (!updateBundleCardInPlace(bundle)) {
          renderMessages(stick);
        }
      }
      if (state.openBundleModal && state.openBundleModal.roomId === roomId && state.openBundleModal.batchId === tr.batch_id) {
        renderBundleModal();
      }
      if (statusChanged) renderPeers();
      return bundle;
    }

    if (tr.outgoing && tr.is_group && tr.batch_id) {
      const room = ensureRoom(roomId);
      const key = `batch:${tr.batch_id}`;
      let item = room.itemIndex.get(key);
      const isActive = state.activeId === roomId;
      const stick = isActive && isNearBottom();
      const isNew = !item;

      if (!item) {
        item = {
          ...tr,
          kind: "file",
          isGroupAgg: true,
          id: key,
          batch_id: tr.batch_id,
          target_count: Number(tr.target_count) || 1,
          peerTransfers: new Map(),
        };
        room.items.push(item);
        room.itemIndex.set(key, item);
        touchRoomActivity(roomId);
      } else {
        item.target_count = Math.max(item.target_count, Number(tr.target_count) || 1);
      }

      const prevTr = item.peerTransfers.get(tr.id);
      if (prevTr) {
        const oldRank = STATUS_RANK[prevTr.status] || 0;
        const newRank = STATUS_RANK[tr.status] || 0;
        if (newRank < oldRank) return item;
        if (newRank === oldRank && tr.status === "transferring" && (Number(tr.transferred) || 0) < (Number(prevTr.transferred) || 0)) {
          return item;
        }
        item.peerTransfers.set(tr.id, { ...prevTr, ...tr });
      } else {
        item.peerTransfers.set(tr.id, { ...tr });
      }

      const prevStatus = item.status;
      const prevDelivered = item.delivered_count;
      syncGroupAggItem(item);

      if (isActive) {
        if (isNew) {
          const empty = el.messages.querySelector(".messages-empty");
          if (empty) empty.remove();
          el.messages.appendChild(createItemNode(item, roomId));
          if (stick || item.outgoing) scrollToBottom();
        } else if (!updateFileCardInPlace(item)) {
          renderMessages(stick);
        }
      }
      if (isNew || prevStatus !== item.status || prevDelivered !== item.delivered_count) {
        renderPeers();
      }
      return item;
    }

    upsertRoomItem(roomId, { kind: "file", ...tr });
    return null;
  }

  function upsertRoomItem(roomId, item) {
    const room = ensureRoom(roomId);
    const existing = room.itemIndex.get(item.id);
    const isActive = state.activeId === roomId;
    const stick = isActive && isNearBottom();

    if (existing) {
      if (item.kind === "file") {
        const oldRank = STATUS_RANK[existing.status] || 0;
        const newRank = STATUS_RANK[item.status] || 0;
        if (newRank < oldRank) return;
        if (newRank === oldRank && item.status === "transferring" && item.transferred < existing.transferred) {
          return;
        }
      }
      const statusChanged = existing.status !== item.status;
      Object.assign(existing, item);
      if (isActive && item.kind === "file") {
        if (!updateFileCardInPlace(existing)) renderMessages(stick);
      } else if (isActive) {
        renderMessages(stick);
      }
      if (statusChanged) renderPeers();
      return;
    }

    room.items.push(item);
    room.itemIndex.set(item.id, item);
    touchRoomActivity(roomId);

    if ((!isActive || !isWindowActive()) && !item.outgoing) {
      room.unread += 1;
      syncUnread();
    }

    if (isActive) {
      const empty = el.messages.querySelector(".messages-empty");
      if (empty) empty.remove();
      const node = createItemNode(item, roomId);
      if (item.kind === "file") {
        const card = node.querySelector(".file-card");
        if (card) card.dataset.status = item.status;
      }
      el.messages.appendChild(node);
      if (stick || item.outgoing) scrollToBottom();
    }
    renderPeers();
  }

  // Staged paste attachments
  function clearStaged() {
    for (const item of state.staged) {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    }
    state.staged = [];
    renderStaged();
  }

  function addStagedItems(items) {
    let added = 0;
    for (const it of items) {
      if (!it || !it.path) continue;
      if (state.staged.some((s) => s.path === it.path)) {
        if (it.previewUrl) URL.revokeObjectURL(it.previewUrl);
        continue;
      }
      state.staged.push(it);
      added += 1;
    }
    if (added > 0) renderStaged();
    return added;
  }

  function renderStaged() {
    if (state.staged.length === 0) {
      el.stagedBar.classList.add("hidden");
      el.stagedList.innerHTML = "";
      return;
    }
    el.stagedBar.classList.remove("hidden");
    el.stagedList.innerHTML = state.staged.map((it, idx) => {
      const media = it.previewUrl
        ? `<img class="staged-thumb" src="${escapeHtml(it.previewUrl)}" alt="" />`
        : it.is_dir
          ? `<svg class="staged-icon dir" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>`
          : `<svg class="staged-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>`;
      const sub = it.is_dir ? t("preview.folder") : formatBytes(it.size);
      return `
        <div class="staged-chip" title="${escapeHtml(it.path)}">
          ${media}
          <div class="staged-meta">
            <span class="staged-name">${escapeHtml(it.name)}</span>
            <span class="staged-sub">${escapeHtml(sub)}</span>
          </div>
          <button class="staged-remove" data-rm-staged="${idx}" title="${escapeHtml(t("common.remove"))}" aria-label="${escapeHtml(t("common.remove"))}">×</button>
        </div>
      `;
    }).join("");
    el.stagedList.querySelectorAll(".staged-remove").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.rmStaged);
        const [removed] = state.staged.splice(idx, 1);
        if (removed && removed.previewUrl) URL.revokeObjectURL(removed.previewUrl);
        renderStaged();
      });
    });
  }

  async function handlePasteEvent(e) {
    const active = document.activeElement;
    // Ignore paste when user is typing in modal inputs or renaming device
    if (active && active !== el.msgInput && (active.tagName === "INPUT" || active.tagName === "TEXTAREA")) {
      return;
    }
    if (state.activeId === null) return;

    const cd = e.clipboardData;
    const plainText = cd ? cd.getData("text/plain") : "";
    const types = cd ? Array.from(cd.types || []) : [];
    const hasFilesType = types.includes("Files");

    // Synchronously extract image blobs before any await (clipboardData clears after handler)
    const imageFiles = [];
    if (cd && cd.items) {
      for (const item of Array.from(cd.items)) {
        if (item.kind === "file" && item.type && item.type.startsWith("image/")) {
          const f = item.getAsFile();
          if (f) imageFiles.push(f);
        }
      }
    }

    // If user copied plain text (no file items), let native textarea paste handle it
    if (plainText && !hasFilesType && imageFiles.length === 0) {
      return;
    }

    // Only intercept when pasting into msgInput or when clipboard holds files/images
    if (active !== el.msgInput && !hasFilesType && imageFiles.length === 0) {
      return;
    }

    if (hasFilesType || imageFiles.length > 0 || (!plainText && types.length === 0)) {
      if (!canSendToActive()) {
        if (!plainText) {
          e.preventDefault();
          toast(t("toast.targetUnavailable"), "warn");
        }
        return;
      }
      e.preventDefault();

      // 1. Prefer native OS clipboard file/folder paths (CF_HDROP / text/uri-list) so large files
      //    and folders never get copied into browser RAM and keep their original names.
      try {
        const nativeItems = await invoke("read_clipboard_items");
        if (nativeItems && nativeItems.length > 0) {
          addStagedItems(nativeItems);
          el.msgInput.focus();
          return;
        }
      } catch {}

      // 2. If clipboard also has plain text (e.g. copied cells from Excel/Word), insert the text.
      if (plainText) {
        if (active !== el.msgInput) el.msgInput.focus();
        const start = el.msgInput.selectionStart ?? el.msgInput.value.length;
        const end = el.msgInput.selectionEnd ?? el.msgInput.value.length;
        el.msgInput.setRangeText(plainText, start, end, "end");
        autoResizeInput();
        return;
      }

      // 3. Fallback to pasted screenshot/image blobs from memory.
      if (imageFiles.length > 0) {
        const saved = [];
        for (const f of imageFiles) {
          try {
            const buf = await f.arrayBuffer();
            const item = await invoke("save_pasted_image", {
              bytes: Array.from(new Uint8Array(buf)),
              mime: f.type || "image/png",
            });
            item.previewUrl = URL.createObjectURL(f);
            saved.push(item);
          } catch (err) {
            toast(String(err), "error");
          }
        }
        if (saved.length > 0) {
          addStagedItems(saved);
          el.msgInput.focus();
        }
      }
    }
  }

  // Rename flow
  function startEditName() {
    if (!state.self) return;
    el.selfNameInput.value = state.self.name;
    el.selfNameView.classList.add("hidden");
    el.selfNameEdit.classList.remove("hidden");
    el.selfNameInput.focus();
    el.selfNameInput.select();
  }

  function cancelEditName() {
    el.selfNameEdit.classList.add("hidden");
    el.selfNameView.classList.remove("hidden");
  }

  async function saveEditName() {
    const next = el.selfNameInput.value.trim();
    if (!next) {
      toast(t("toast.nameEmpty"), "warn");
      el.selfNameInput.focus();
      return;
    }
    if (state.self && next === state.self.name) {
      cancelEditName();
      return;
    }
    try {
      const updated = await invoke("rename_device", { name: next });
      state.self.name = updated;
      renderSelf();
      cancelEditName();
      toast(t("toast.nameChanged", { name: updated }), "success");
    } catch (err) {
      toast(String(err), "error");
    }
  }

  async function copyAddress() {
    if (!state.self) return;
    const text = `${state.self.primary_ip}:${state.self.tcp_port}`;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    toast(t("toast.addrCopied", { addr: text }), "success", 2000);
  }

  async function handleSendText() {
    const roomId = state.activeId;
    if (!roomId || !canSendToActive()) return;

    const text = el.msgInput.value;
    const hasText = text.trim().length > 0;
    const stagedPaths = state.staged.map((s) => s.path);
    const hasStaged = stagedPaths.length > 0;
    if (!hasText && !hasStaged) return;

    if (hasStaged) {
      clearStaged();
      dispatchSendFiles(stagedPaths);
    }
    if (hasText) {
      el.msgInput.value = "";
      autoResizeInput();
      try {
        const evt = await invoke("send_message", { peerId: roomId, text });
        upsertRoomItem(roomId, { kind: "chat", ...evt });
        if (evt.status === "failed") {
          toast(evt.error || t("toast.sendFailed"), "error");
        }
      } catch (err) {
        toast(String(err), "error");
        el.msgInput.value = text;
        autoResizeInput();
      }
    }
  }

  function autoResizeInput() {
    el.msgInput.style.height = "auto";
    el.msgInput.style.height = `${Math.min(130, Math.max(38, el.msgInput.scrollHeight))}px`;
  }

  async function triggerPickFiles() {
    if (!state.activeId || !canSendToActive()) return;
    const paths = await invoke("pick_files");
    if (paths && paths.length > 0) await dispatchSendFiles(paths);
  }

  async function triggerPickFolders() {
    if (!state.activeId || !canSendToActive()) return;
    const paths = await invoke("pick_folders");
    if (paths && paths.length > 0) await dispatchSendFiles(paths);
  }

  async function dispatchSendFiles(paths) {
    const roomId = state.activeId;
    if (!roomId) {
      toast(t("toast.selectTargetFirst"), "warn");
      return;
    }
    if (!canSendToActive()) {
      toast(t("toast.targetUnavailable"), "warn");
      return;
    }
    try {
      const res = await invoke("send_files", { peerId: roomId, paths });
      for (const tr of res.transfers || []) {
        upsertTransfer(roomId, tr);
      }
      for (const err of res.errors || []) {
        toast(err, "warn", 3600);
      }
    } catch (err) {
      toast(String(err), "error");
    }
  }

  // Settings Modal
  const SETTINGS_TABS = ["general", "transfer", "network", "about"];

  function selectSettingsTab(tab) {
    const next = SETTINGS_TABS.includes(tab) ? tab : "general";
    state.settingsTab = next;
    document.querySelectorAll(".settings-nav-item").forEach((btn) => {
      const active = btn.dataset.settingsTab === next;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
    document.querySelectorAll(".settings-pane").forEach((pane) => {
      pane.classList.toggle("active", pane.dataset.settingsPane === next);
    });
    if (el.settingsPaneTitle) {
      el.settingsPaneTitle.textContent = t(`settings.nav.${next}`);
    }
    if (next === "network") {
      refreshFirewallStatus();
    }
  }

  function openSettingsModal() {
    selectSettingsTab(state.settingsTab);
    renderSelf();
    el.settingsModal.classList.remove("hidden");
    invoke("get_self_info")
      .then((info) => {
        state.self = info;
        renderSelf();
      })
      .catch(() => {});
  }

  function closeSettingsModal() {
    el.settingsModal.classList.add("hidden");
  }

  // Group Modal (create or edit)
  function refreshGroupModalText() {
    const existing = state.editingGroupId ? state.groups.get(state.editingGroupId) : null;
    el.groupHeading.textContent = existing ? t("group.editTitle") : t("group.createTitle");
    el.groupHint.textContent = existing ? t("group.editHint") : t("group.createHint");
    el.btnConfirmGroup.textContent = existing ? t("group.save") : t("group.createBtn");
    el.btnLeaveGroup.textContent = t("group.leave");
  }

  function openGroupModal(groupId = null) {
    state.editingGroupId = groupId;
    el.groupError.classList.add("hidden");
    const myId = state.self ? state.self.id : "";
    const existing = groupId ? state.groups.get(groupId) : null;

    refreshGroupModalText();
    el.inputGroupName.value = existing ? existing.name : "";
    el.btnLeaveGroup.classList.toggle("hidden", !existing);

    const selectedSet = new Set(existing ? (existing.members || []).filter((m) => m !== myId) : []);
    const candidates = new Map();
    for (const p of state.peers.values()) {
      candidates.set(p.id, { id: p.id, name: p.name, sub: p.ip, online: true });
    }
    if (existing) {
      for (const mid of existing.members || []) {
        if (mid === myId || candidates.has(mid)) continue;
        const known = state.knownPeers.get(mid);
        const name = (known && known.name) || (existing.member_names && existing.member_names[mid]) || t("common.offlineDevice");
        candidates.set(mid, { id: mid, name, sub: t("group.memberOffline"), online: false });
      }
    }

    const list = Array.from(candidates.values());
    if (list.length === 0) {
      el.groupMemberList.innerHTML = `<div class="member-empty">${escapeHtml(t("group.memberEmpty"))}</div>`;
    } else {
      el.groupMemberList.innerHTML = list.map((m) => `
        <label class="member-option">
          <input type="checkbox" value="${escapeHtml(m.id)}" ${selectedSet.has(m.id) ? "checked" : ""} />
          <span class="member-option-name">${escapeHtml(m.name)}</span>
          <span class="member-option-sub">${escapeHtml(m.online ? m.sub : t("group.memberOfflineShort"))}</span>
        </label>
      `).join("");
    }

    el.groupModal.classList.remove("hidden");
    setTimeout(() => el.inputGroupName.focus(), 20);
  }

  function closeGroupModal() {
    el.groupModal.classList.add("hidden");
    state.editingGroupId = null;
  }

  async function confirmGroupModal() {
    const name = el.inputGroupName.value.trim();
    const memberIds = Array.from(el.groupMemberList.querySelectorAll('input[type="checkbox"]:checked'))
      .map((cb) => cb.value);

    if (!name) {
      el.groupError.textContent = t("group.errName");
      el.groupError.classList.remove("hidden");
      el.inputGroupName.focus();
      return;
    }
    if (memberIds.length === 0) {
      el.groupError.textContent = t("group.errMembers");
      el.groupError.classList.remove("hidden");
      return;
    }

    el.groupError.classList.add("hidden");
    el.btnConfirmGroup.disabled = true;
    try {
      let group;
      if (state.editingGroupId) {
        group = await invoke("update_group", { groupId: state.editingGroupId, name, memberIds });
        toast(t("toast.groupUpdated", { name: group.name }), "success");
      } else {
        group = await invoke("create_group", { name, memberIds });
        toast(t("toast.groupCreated", { name: group.name }), "success");
      }
      state.groups.set(group.id, group);
      closeGroupModal();
      selectRoom(GROUP_PREFIX + group.id);
    } catch (err) {
      el.groupError.textContent = String(err);
      el.groupError.classList.remove("hidden");
    } finally {
      el.btnConfirmGroup.disabled = false;
    }
  }

  async function handleLeaveGroup() {
    const gid = state.editingGroupId;
    if (!gid) return;
    el.btnLeaveGroup.disabled = true;
    try {
      await invoke("leave_group", { groupId: gid });
      state.groups.delete(gid);
      state.rooms.delete(GROUP_PREFIX + gid);
      closeGroupModal();
      if (state.activeId === GROUP_PREFIX + gid) showWelcome();
      else renderPeers();
      syncUnread();
      toast(t("toast.groupLeft"), "info");
    } catch (err) {
      toast(String(err), "error");
    } finally {
      el.btnLeaveGroup.disabled = false;
    }
  }

  // Manual Add Modal
  function openAddModal() {
    el.addPeerError.classList.add("hidden");
    el.inputPeerIp.value = "";
    el.inputPeerPort.value = "45455";
    el.addPeerModal.classList.remove("hidden");
    setTimeout(() => el.inputPeerIp.focus(), 20);
  }

  function closeAddModal() {
    el.addPeerModal.classList.add("hidden");
  }

  async function confirmAddPeer() {
    let rawIp = el.inputPeerIp.value.trim();
    let port = parseInt(el.inputPeerPort.value, 10) || 45455;
    if (rawIp.includes(":")) {
      const parts = rawIp.split(":");
      rawIp = parts[0].trim();
      const parsedPort = parseInt(parts[1], 10);
      if (parsedPort > 0 && parsedPort <= 65535) {
        port = parsedPort;
        el.inputPeerPort.value = String(port);
      }
    }
    if (!rawIp) {
      el.addPeerError.textContent = t("addPeer.errIp");
      el.addPeerError.classList.remove("hidden");
      return;
    }
    el.addPeerError.classList.add("hidden");
    el.btnConfirmAddPeer.disabled = true;
    el.btnConfirmAddPeer.textContent = t("addPeer.connecting");
    try {
      const peer = await invoke("add_peer_manual", { ip: rawIp, port });
      state.peers.set(peer.id, peer);
      state.knownPeers.set(peer.id, peer);
      closeAddModal();
      selectRoom(peer.id);
      toast(t("toast.connected", { name: peer.name }), "success");
    } catch (err) {
      el.addPeerError.textContent = String(err);
      el.addPeerError.classList.remove("hidden");
    } finally {
      el.btnConfirmAddPeer.disabled = false;
      el.btnConfirmAddPeer.textContent = t("addPeer.confirm");
    }
  }

  // Bind UI events
  el.btnEditName.addEventListener("click", startEditName);
  el.selfName.addEventListener("dblclick", startEditName);
  el.btnSaveName.addEventListener("click", saveEditName);
  el.btnCancelName.addEventListener("click", cancelEditName);
  el.selfNameInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); saveEditName(); }
    if (e.key === "Escape") { e.preventDefault(); cancelEditName(); }
  });
  el.selfNameInput.addEventListener("blur", () => {
    setTimeout(() => {
      if (!el.selfNameEdit.classList.contains("hidden") &&
          document.activeElement !== el.btnSaveName &&
          document.activeElement !== el.btnCancelName) {
        saveEditName();
      }
    }, 120);
  });

  el.btnCopyAddr.addEventListener("click", copyAddress);

  async function handleSelectInterface(chosen) {
    for (const selEl of [el.nicSelect, el.settingsNicSelect]) {
      if (selEl) selEl.disabled = true;
    }
    try {
      state.self = await invoke("select_interface", { ip: chosen || null });
      renderSelf();
      applyPeers(await invoke("get_peers"));
      if (state.self.selected_nic) {
        const nic = (state.self.interfaces || []).find((i) => i.ip === state.self.selected_nic);
        toast(t("toast.nicSwitched", { nic: nic ? `${nic.name} (${nic.ip})` : state.self.selected_nic }), "success", 2400);
      } else {
        toast(t("toast.nicAuto"), "success", 2200);
      }
    } catch (err) {
      toast(String(err), "error");
      try {
        state.self = await invoke("get_self_info");
        renderSelf();
      } catch {}
    } finally {
      for (const selEl of [el.nicSelect, el.settingsNicSelect]) {
        if (selEl) selEl.disabled = false;
      }
    }
  }

  el.nicSelect.addEventListener("change", () => handleSelectInterface(el.nicSelect.value));
  if (el.settingsNicSelect) {
    el.settingsNicSelect.addEventListener("change", () => handleSelectInterface(el.settingsNicSelect.value));
  }
  document.querySelectorAll(".settings-nav-item").forEach((btn) => {
    btn.addEventListener("click", () => selectSettingsTab(btn.dataset.settingsTab));
  });
  if (el.btnSettingsRescan) {
    el.btnSettingsRescan.addEventListener("click", async () => {
      el.btnSettingsRescan.disabled = true;
      try {
        await invoke("refresh_peers");
        state.self = await invoke("get_self_info");
        renderSelf();
        toast(t("toast.refreshed"), "info", 1500);
      } catch (err) {
        toast(String(err), "error");
      } finally {
        el.btnSettingsRescan.disabled = false;
      }
    });
  }
  if (el.btnFirewallCheck) {
    el.btnFirewallCheck.addEventListener("click", () => refreshFirewallStatus());
  }
  if (el.btnFirewallRepair) {
    el.btnFirewallRepair.addEventListener("click", async () => {
      el.btnFirewallRepair.disabled = true;
      if (el.btnFirewallCheck) el.btnFirewallCheck.disabled = true;
      el.btnFirewallRepair.textContent = t("settings.fwRepairing");
      try {
        state.firewallStatus = await invoke("repair_firewall");
        renderFirewallStatus();
        await invoke("refresh_peers").catch(() => {});
        try {
          state.self = await invoke("get_self_info");
          renderSelf();
        } catch {}
        toast(t("toast.fwRepaired"), "success", 2600);
      } catch (err) {
        const msg = String(err || "");
        if (msg === "CANCELLED" || msg.includes("CANCELLED")) {
          toast(t("toast.fwCancelled"), "info", 2400);
        } else if (msg === "NO_PKEXEC" || msg.includes("NO_PKEXEC")) {
          toast(t("toast.fwNoPkexec"), "warn", 3800);
          renderFirewallStatus(true);
        } else {
          toast(msg, "error", 3800);
          renderFirewallStatus(true);
        }
      } finally {
        el.btnFirewallRepair.disabled = false;
        if (el.btnFirewallCheck) el.btnFirewallCheck.disabled = false;
        el.btnFirewallRepair.textContent = t("settings.fwRepair");
      }
    });
  }
  if (el.btnCopyFwCmd) {
    el.btnCopyFwCmd.addEventListener("click", async () => {
      const cmd = (state.firewallStatus && state.firewallStatus.manual_cmd) || "";
      if (!cmd) return;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(cmd);
        } else {
          const ta = document.createElement("textarea");
          ta.value = cmd;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          ta.remove();
        }
        toast(t("toast.fwCopied"), "success", 1800);
      } catch {
        toast(cmd, "info", 3200);
      }
    });
  }

  el.btnCreateGroup.addEventListener("click", () => openGroupModal(null));
  el.btnAddPeer.addEventListener("click", openAddModal);
  el.btnRefresh.addEventListener("click", async () => {
    el.btnRefresh.classList.add("spinning");
    await invoke("refresh_peers");
    try {
      state.self = await invoke("get_self_info");
      renderSelf();
    } catch {}
    setTimeout(() => el.btnRefresh.classList.remove("spinning"), 650);
    toast(t("toast.refreshed"), "info", 1500);
  });

  el.btnOpenSaveDirMain.addEventListener("click", () => invoke("open_save_dir").catch((e) => toast(String(e), "error")));
  el.btnOpenSettings.addEventListener("click", openSettingsModal);
  document.querySelectorAll("#themeSeg .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => setThemePref(btn.dataset.themeOpt));
  });
  document.querySelectorAll("#langSeg .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => setLanguage(btn.dataset.langOpt));
  });
  el.btnCloseSettings.addEventListener("click", closeSettingsModal);
  el.btnDoneSettings.addEventListener("click", closeSettingsModal);
  el.settingsModal.addEventListener("click", (e) => {
    if (e.target === el.settingsModal) closeSettingsModal();
  });
  if (el.btnAboutWebsite) el.btnAboutWebsite.addEventListener("click", () => openExternalUrl(WEBSITE_URL));
  if (el.btnAboutGithub) el.btnAboutGithub.addEventListener("click", () => openExternalUrl(GITHUB_URL));
  if (el.btnAboutChangelog) el.btnAboutChangelog.addEventListener("click", openChangelogDialog);
  if (el.btnCloseChangelog) el.btnCloseChangelog.addEventListener("click", closeChangelogDialog);
  if (el.changelogModal) {
    el.changelogModal.addEventListener("click", (e) => {
      if (e.target === el.changelogModal) closeChangelogDialog();
    });
  }
  if (el.changelogList) {
    el.changelogList.addEventListener("click", (e) => {
      const head = e.target.closest(".changelog-item-head");
      if (!head) return;
      const item = head.closest(".changelog-item");
      if (item) item.classList.toggle("open");
    });
  }
  if (el.btnCloseBundleModal) el.btnCloseBundleModal.addEventListener("click", closeBundleModal);
  if (el.bundleModal) {
    el.bundleModal.addEventListener("click", (e) => {
      if (e.target === el.bundleModal) closeBundleModal();
    });
  }
  if (el.bundleModalActions) {
    el.bundleModalActions.addEventListener("click", async (e) => {
      const btn = e.target.closest("button[data-bulk]");
      if (!btn || !state.openBundleModal) return;
      const { batchId } = state.openBundleModal;
      const act = btn.dataset.bulk;
      try {
        if (act === "accept-all") {
          btn.disabled = true;
          await invoke("respond_batch_offer", { batchId, accept: true });
        } else if (act === "decline-all") {
          btn.disabled = true;
          await invoke("respond_batch_offer", { batchId, accept: false });
        } else if (act === "cancel-all") {
          btn.disabled = true;
          await invoke("cancel_batch", { batchId });
        } else if (act === "open-dir") {
          await invoke("open_save_dir");
        }
      } catch (err) {
        toast(String(err), "error");
      }
    });
  }
  if (el.bundleModalList) {
    el.bundleModalList.addEventListener("click", async (e) => {
      const btn = e.target.closest("button[data-sact]");
      if (!btn || !state.openBundleModal) return;
      const { roomId, batchId } = state.openBundleModal;
      const room = state.rooms.get(roomId);
      const bundle = room && room.itemIndex.get(`batch:${batchId}`);
      if (!bundle) return;
      const slot = bundle.slots.get(Number(btn.dataset.slot));
      if (!slot) return;
      const act = btn.dataset.sact;
      const trs = Array.from(slot.transfers.values());
      try {
        if (act === "accept" || act === "decline") {
          btn.disabled = true;
          for (const tr of trs) {
            if (tr.status === "pending") {
              await invoke("respond_file_offer", { transferId: tr.id, accept: act === "accept" });
            }
          }
        } else if (act === "cancel") {
          btn.disabled = true;
          for (const tr of trs) {
            if (tr.status === "pending" || tr.status === "transferring") {
              await invoke("cancel_transfer", { transferId: tr.id });
            }
          }
        } else if (act === "open" && slot.save_path) {
          await invoke("open_file", { path: slot.save_path });
        } else if (act === "reveal" && slot.save_path) {
          await invoke("reveal_in_folder", { path: slot.save_path });
        }
      } catch (err) {
        toast(String(err), "error");
      }
    });
  }
  if (el.btnCheckUpdate) {
    el.btnCheckUpdate.addEventListener("click", () => {
      if (state.updateInfo) {
        openUpdateDialog();
        return;
      }
      checkForUpdate(false);
    });
  }
  if (el.btnUpdateAvailable) {
    el.btnUpdateAvailable.addEventListener("click", () => {
      if (state.updateInfo) openUpdateDialog();
      else checkForUpdate(false);
    });
  }
  if (el.btnUpdateNow) el.btnUpdateNow.addEventListener("click", runSelfUpdate);
  if (el.btnUpdateLater) el.btnUpdateLater.addEventListener("click", closeUpdateDialog);
  if (el.btnCloseUpdate) el.btnCloseUpdate.addEventListener("click", closeUpdateDialog);
  if (el.btnUpdateReleases) el.btnUpdateReleases.addEventListener("click", openReleasesPage);
  if (el.updateModal) {
    el.updateModal.addEventListener("click", (e) => {
      if (e.target === el.updateModal) closeUpdateDialog();
    });
  }

  el.chkAutoAccept.addEventListener("change", async () => {
    const enabled = await invoke("set_auto_accept", { enabled: el.chkAutoAccept.checked });
    if (state.self) state.self.auto_accept = enabled;
    toast(enabled ? t("toast.autoAcceptOn") : t("toast.autoAcceptOff"), "info", 1800);
  });
  el.chkNotify.addEventListener("change", async () => {
    const enabled = await invoke("set_notify_enabled", { enabled: el.chkNotify.checked });
    if (state.self) state.self.notify_enabled = enabled;
    toast(enabled ? t("toast.notifyOn") : t("toast.notifyOff"), "info", 1800);
  });
  el.chkCloseToTray.addEventListener("change", async () => {
    const enabled = await invoke("set_close_to_tray", { enabled: el.chkCloseToTray.checked });
    if (state.self) state.self.close_to_tray = enabled;
    toast(enabled ? t("toast.closeToTrayOn") : t("toast.closeToTrayOff"), "info", 2000);
  });
  el.chkAutoStart.addEventListener("change", async () => {
    const desired = el.chkAutoStart.checked;
    try {
      const actual = await invoke("set_auto_start", { enabled: desired });
      if (state.self) state.self.auto_start = actual;
      el.chkAutoStart.checked = actual;
      toast(actual ? t("toast.autoStartOn") : t("toast.autoStartOff"), "success", 2000);
    } catch (err) {
      el.chkAutoStart.checked = !desired;
      toast(String(err), "error", 3200);
    }
  });
  el.btnOpenSaveDir.addEventListener("click", () => invoke("open_save_dir").catch((e) => toast(String(e), "error")));
  el.btnChangeSaveDir.addEventListener("click", async () => {
    try {
      const updated = await invoke("pick_save_dir");
      if (updated && state.self) {
        state.self.save_dir = updated;
        renderSelf();
        toast(t("toast.saveDirUpdated"), "success", 1800);
      }
    } catch (err) {
      toast(String(err), "error");
    }
  });

  el.btnCloseGroupModal.addEventListener("click", closeGroupModal);
  el.btnCancelGroup.addEventListener("click", closeGroupModal);
  el.btnConfirmGroup.addEventListener("click", confirmGroupModal);
  el.btnLeaveGroup.addEventListener("click", handleLeaveGroup);
  el.groupModal.addEventListener("click", (e) => {
    if (e.target === el.groupModal) closeGroupModal();
  });
  el.inputGroupName.addEventListener("keydown", (e) => {
    if (e.key === "Enter") confirmGroupModal();
    if (e.key === "Escape") closeGroupModal();
  });

  el.btnSendFileTop.addEventListener("click", triggerPickFiles);
  el.btnSendFolderTop.addEventListener("click", triggerPickFolders);
  el.btnManageGroup.addEventListener("click", () => {
    const gid = extractGroupId(state.activeId);
    if (gid) openGroupModal(gid);
  });
  el.btnAttach.addEventListener("click", triggerPickFiles);
  el.btnAttachFolder.addEventListener("click", triggerPickFolders);
  el.btnClearStaged.addEventListener("click", clearStaged);
  el.btnSend.addEventListener("click", handleSendText);
  el.btnClearChat.addEventListener("click", () => {
    if (!state.activeId) return;
    state.rooms.set(state.activeId, { items: [], itemIndex: new Map(), unread: 0, lastActivity: 0 });
    renderMessages(true);
    renderPeers();
    syncUnread();
  });

  el.msgInput.addEventListener("input", autoResizeInput);
  el.msgInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      handleSendText();
    }
  });

  document.addEventListener("paste", handlePasteEvent);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (el.bundleModal && !el.bundleModal.classList.contains("hidden")) closeBundleModal();
      if (!el.settingsModal.classList.contains("hidden")) closeSettingsModal();
      if (!el.groupModal.classList.contains("hidden")) closeGroupModal();
      if (!el.addPeerModal.classList.contains("hidden")) closeAddModal();
      if (el.updateModal && !el.updateModal.classList.contains("hidden")) closeUpdateDialog();
      if (el.changelogModal && !el.changelogModal.classList.contains("hidden")) closeChangelogDialog();
      if (el.shareModal && !el.shareModal.classList.contains("hidden")) closeShareDialog();
      hideCardActionBar();
    }
  });

  el.btnCloseModal.addEventListener("click", closeAddModal);
  el.btnCancelModal.addEventListener("click", closeAddModal);
  el.btnConfirmAddPeer.addEventListener("click", confirmAddPeer);
  el.addPeerModal.addEventListener("click", (e) => {
    if (e.target === el.addPeerModal) closeAddModal();
  });
  el.inputPeerIp.addEventListener("keydown", (e) => {
    if (e.key === "Enter") confirmAddPeer();
  });
  el.inputPeerPort.addEventListener("keydown", (e) => {
    if (e.key === "Enter") confirmAddPeer();
  });

  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("drop", (e) => e.preventDefault());

  // 屏蔽 WebView 自带的右键菜单（返回/刷新/另存为/打印），输入框保留原生编辑菜单
  document.addEventListener("contextmenu", (e) => {
    const target = e.target;
    const editable =
      target &&
      target.closest &&
      target.closest("input, textarea, [contenteditable='true'], [contenteditable=''], [contenteditable]");
    if (editable) return;
    e.preventDefault();
    hideCardActionBar();
    // 文件卡片右键：弹出功能栏
    const card = target && target.closest ? target.closest(".file-card") : null;
    if (card && el.messages && el.messages.contains(card)) {
      const ctx = collectCardSharePaths(card);
      if (ctx) {
        e.stopPropagation();
        showCardActionBar(e.clientX, e.clientY, ctx);
      }
    }
    return false;
  });

  if (el.cardActionBar) {
    el.cardActionBar.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-card-act]");
      if (!btn) return;
      hideCardActionBar();
      if (btn.dataset.cardAct === "share" && cardActionCtx) openShareDialog(cardActionCtx);
    });
  }
  document.addEventListener("mousedown", (e) => {
    if (
      el.cardActionBar &&
      !el.cardActionBar.classList.contains("hidden") &&
      !el.cardActionBar.contains(e.target)
    ) {
      hideCardActionBar();
    }
  });
  if (el.messages) el.messages.addEventListener("scroll", hideCardActionBar, { passive: true });
  window.addEventListener("blur", hideCardActionBar);
  if (el.btnShareCancel) el.btnShareCancel.addEventListener("click", closeShareDialog);
  if (el.btnCloseShare) el.btnCloseShare.addEventListener("click", closeShareDialog);
  if (el.btnShareSend) el.btnShareSend.addEventListener("click", submitShareToSelected);
  if (el.shareModal) {
    el.shareModal.addEventListener("click", (e) => {
      if (e.target === el.shareModal) closeShareDialog();
    });
  }
  if (el.sharePeerList) {
    el.sharePeerList.addEventListener("change", () => {
      if (!el.btnShareSend) return;
      const n = el.sharePeerList.querySelectorAll('input[type="checkbox"]:checked').length;
      el.btnShareSend.disabled = n === 0;
    });
  }

  function applyPeers(list) {
    state.peers.clear();
    for (const p of list || []) {
      state.peers.set(p.id, p);
      state.knownPeers.set(p.id, p);
    }
    renderPeers();
  }

  function applyGroups(list) {
    state.groups.clear();
    for (const g of list || []) {
      state.groups.set(g.id, g);
    }
    renderPeers();
  }

  async function invokeWithRetry(cmd, args, attempts = 20, delayMs = 150) {
    let lastErr;
    for (let i = 0; i < attempts; i++) {
      try {
        return args === undefined ? await invoke(cmd) : await invoke(cmd, args);
      } catch (err) {
        lastErr = err;
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
    throw lastErr;
  }

  async function init() {
    applyStaticI18n();
    applyTheme();
    // 先拿到本机信息并渲染，避免初始化后面的步骤偶发失败时左侧一直停在“加载中...”
    state.self = await invokeWithRetry("get_self_info");
    renderSelf();
    await listen("peers-updated", (e) => applyPeers(e.payload));
    await listen("groups-updated", (e) => applyGroups(e.payload));

    await listen("chat-message", (e) => {
      const msg = e.payload;
      if (msg.from_id && msg.from_name && !state.knownPeers.has(msg.from_id)) {
        state.knownPeers.set(msg.from_id, {
          id: msg.from_id,
          name: msg.from_name,
          os: "",
          ip: "",
          tcp_port: 0,
        });
      }
      const roomId = resolveRoomIdForEvent(msg);
      upsertRoomItem(roomId, { kind: "chat", ...msg });

      if (!msg.outgoing && state.self) {
        const canNotify = state.self.notify_supported !== false && state.self.notify_enabled !== false;
        let title = msg.from_name || t("notif.newMessage");
        if (msg.group_id) {
          const g = state.groups.get(msg.group_id);
          title = `${msg.from_name || t("notif.member")} · ${g ? g.name : t("notif.group")}`;
        } else if (msg.is_group) {
          title = `${msg.from_name || t("notif.device")}${t("notif.allSuffix")}`;
        }
        const focused = isWindowActive();
        if (!focused) {
          if (canNotify) invoke("trigger_notification", { title, body: msg.text || "", roomId }).catch(() => {});
        } else if (state.activeId !== roomId) {
          toast(`${title}：${(msg.text || "").slice(0, 40)}`, "info", 3200);
          if (canNotify) invoke("trigger_notification", { title, body: "", roomId, forceSoundOnly: true }).catch(() => {});
        }
      }
    });

    await listen("transfer-update", (e) => {
      const tr = e.payload;
      if (tr.from_id && tr.from_name && !tr.outgoing && !state.knownPeers.has(tr.from_id)) {
        state.knownPeers.set(tr.from_id, {
          id: tr.from_id,
          name: tr.from_name,
          os: "",
          ip: "",
          tcp_port: 0,
        });
      }
      const roomId = resolveRoomIdForEvent(tr);
      const room = ensureRoom(roomId);
      const isBatch = tr.batch_id && Number(tr.batch_total) > 1;
      const isNewPending = !isBatch && !tr.outgoing && tr.status === "pending" && !room.itemIndex.has(tr.id);
      const wasNotDone = !isBatch && !tr.outgoing && tr.status === "completed" &&
        (!room.itemIndex.has(tr.id) || room.itemIndex.get(tr.id).status !== "completed");

      const bundleObj = upsertTransfer(roomId, tr);

      const notifyOn = state.self && state.self.notify_supported !== false && state.self.notify_enabled !== false;
      const focused = isWindowActive();
      if (isBatch && !tr.outgoing) {
        const totalN = Number(tr.batch_total);
        if (tr.status === "pending") {
          const nk = `pending:${tr.batch_id}`;
          if (!state.notifiedBatches.has(nk)) {
            state.notifiedBatches.add(nk);
            const title = t("notif.receivedBatchTitle", { name: tr.from_name || t("notif.device"), n: totalN });
            const detail = t("notif.receivedBatchDetail");
            if (notifyOn && !focused) {
              invoke("trigger_notification", { title, body: detail, roomId }).catch(() => {});
            } else if (state.activeId !== roomId) {
              toast(title, "warn", 4000);
              if (notifyOn) {
                invoke("trigger_notification", { title, body: "", roomId, forceSoundOnly: true }).catch(() => {});
              }
            }
          }
        } else if (tr.status === "completed" && state.self && state.self.auto_accept && bundleObj) {
          const bStats = computeBundleStats(bundleObj);
          const nk = `done:${tr.batch_id}`;
          if (bStats.completedSlots >= totalN && !state.notifiedBatches.has(nk)) {
            state.notifiedBatches.add(nk);
            const title = t("notif.autoBatchTitle", { n: totalN });
            const detail = t("notif.autoBatchDetail", { name: tr.from_name || t("notif.device") });
            if (notifyOn && !focused) {
              invoke("trigger_notification", { title, body: detail, roomId }).catch(() => {});
            } else if (state.activeId !== roomId) {
              toast(title, "success", 3200);
              if (notifyOn) {
                invoke("trigger_notification", { title, body: "", roomId, forceSoundOnly: true }).catch(() => {});
              }
            }
          }
        }
        return;
      }

      const noun = tr.is_dir ? t("notif.nounFolder") : t("notif.nounFile");
      if (isNewPending) {
        const title = t("notif.receivedTitle", { name: tr.from_name || t("notif.device"), noun });
        const detail = tr.is_dir
          ? t("notif.detailFolder", { name: tr.file_name, count: tr.file_count ?? 0, size: formatBytes(tr.file_size) })
          : t("notif.detailFile", { name: tr.file_name, size: formatBytes(tr.file_size) });
        if (notifyOn && !focused) {
          invoke("trigger_notification", { title, body: detail, roomId }).catch(() => {});
        } else if (state.activeId !== roomId) {
          toast(`${title}「${tr.file_name}」`, "warn", 4000);
          if (notifyOn) {
            invoke("trigger_notification", { title, body: "", roomId, forceSoundOnly: true }).catch(() => {});
          }
        }
      } else if (wasNotDone && state.self && state.self.auto_accept) {
        const title = t("notif.autoReceivedTitle", { noun });
        const body = `${tr.from_name || t("notif.device")}：${tr.file_name} (${formatBytes(tr.file_size)})`;
        if (notifyOn && !focused) {
          invoke("trigger_notification", { title, body, roomId }).catch(() => {});
        } else if (state.activeId !== roomId) {
          toast(t("notif.autoReceivedToast", { name: tr.file_name }), "success", 3200);
          if (notifyOn) {
            invoke("trigger_notification", { title, body: "", roomId, forceSoundOnly: true }).catch(() => {});
          }
        }
      }
    });

    await listen("hidden-to-tray", () => {
      state.hidden = true;
      state.windowFocused = false;
    });

    await listen("open-room", (e) => {
      state.hidden = false;
      state.windowFocused = true;
      const roomId = e.payload && e.payload.roomId;
      if (roomId) selectRoom(roomId);
    });

    const clearActiveUnread = () => {
      state.hidden = false;
      state.windowFocused = true;
      if (!state.activeId) return;
      const room = state.rooms.get(state.activeId);
      if (room && room.unread > 0) {
        room.unread = 0;
        renderPeers();
        syncUnread();
      }
    };
    await listen("window-focused", clearActiveUnread);
    await listen("window-blurred", () => {
      state.windowFocused = false;
    });
    window.addEventListener("focus", clearActiveUnread);
    window.addEventListener("blur", () => {
      state.windowFocused = false;
    });

    await listen("app-drag-enter", (e) => {
      const count = (e.payload && e.payload.count) || 1;
      if (state.activeId && canSendToActive()) {
        el.dropTitle.textContent = t("drop.ready", { count });
        el.dropSub.textContent = t("drop.receiver", { name: getActiveTargetLabel() });
      } else if (!state.activeId) {
        el.dropTitle.textContent = t("drop.selectFirst");
        el.dropSub.textContent = t("drop.selectFirstSub");
      } else {
        el.dropTitle.textContent = t("drop.disabled");
        el.dropSub.textContent = t("drop.disabledSub");
      }
      el.dropOverlay.classList.remove("hidden");
    });

    await listen("app-drag-leave", () => {
      el.dropOverlay.classList.add("hidden");
    });

    await listen("app-drag-drop", async (e) => {
      el.dropOverlay.classList.add("hidden");
      const paths = (e.payload && e.payload.paths) || [];
      if (paths.length > 0) await dispatchSendFiles(paths);
    });

    applyGroups(await invokeWithRetry("get_groups"));
    applyPeers(await invokeWithRetry("get_peers"));

    // 启动 3 秒后静默检查一次新版本（失败不打扰）
    setTimeout(() => {
      checkForUpdate(true).catch(() => {});
    }, 3000);
  }

  init().catch((err) => {
    console.error(err);
    toast(t("toast.initFailed", { err }), "error", 8000);
  });
})();
