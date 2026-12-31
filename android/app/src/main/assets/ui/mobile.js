(() => {
  const GROUP_ALL_ID = "__all__";
  const GROUP_PREFIX = "group:";
  const COLORS = ["#2563eb", "#0891b2", "#059669", "#7c3aed", "#db2777", "#ea580c", "#4f46e5", "#0d9488"];
  const STATUS_RANK = { pending: 1, transferring: 2, completed: 3, declined: 3, cancelled: 3, failed: 3 };

  const I18N = {
    zh: {
      "mobile.starting": "正在启动...",
      "common.save": "保存",
      "common.cancel": "取消",
      "common.close": "关闭",
    "common.loading": "加载中…",
      "common.device": "设备",
      "common.thisDevice": "本机",
      "common.offlineDevice": "离线设备",
      "common.online": "在线",
      "common.offline": "已离线",
      "preview.folder": "文件夹",
      "preview.file": "文件",
      "list.createGroupTitle": "创建群组",
      "list.addPeerTitleMobile": "手动添加IP",
      "list.refreshTitle": "刷新设备",
      "files.title": "接收的文件",
      "files.openDir": "打开目录",
      "files.phoneDir": "手机下载目录",
      "settings.title": "设置",
      "settings.nav.general": "通用",
      "settings.nav.transfer": "传输",
      "settings.nav.network": "网络",
      "settings.nav.about": "关于",
      "settings.vpnTitle": "虚拟网络",
      "settings.vpnActive": "已启用 · {n} 个虚拟网络",
      "settings.vpnIdle": "未检测到虚拟网络",
      "settings.vpnEmpty": "暂未检测到虚拟网络网卡（如 WireGuard / ZeroTier / Tailscale / OpenVPN 等），连接后点“立即扫描”。",
      "settings.vpnRescan": "立即扫描",
      "settings.vpnRoutes": "路由：{routes}",
      "settings.aboutTagline": "去中心化局域网与异地组网快传",
      "settings.theme": "外观模式",
      "settings.themeDesc": "浅色、深色或自动跟随系统外观",
      "settings.language": "显示语言",
      "settings.languageDesc": "切换界面显示语言",
      "theme.light": "浅色",
      "theme.dark": "深色",
      "theme.auto": "自动",
      "settings.name": "本机名称",
      "settings.addr": "本机局域网地址",
      "settings.copy": "复制",
      "settings.nic": "网卡选择",
      "settings.switch": "切换",
      "settings.autoAccept": "自动接收文件",
      "settings.autoAcceptDescMobile": "收到文件或文件夹后直接保存到下载目录",
      "settings.notify": "消息通知",
      "settings.notifyDescMobile": "应用在后台时弹出系统通知提醒",
      "settings.saveLocation": "保存位置",
      "settings.open": "打开",
      "settings.backgroundService": "后台服务",
      "settings.backgroundServiceDesc": "保持常驻接收，支持息屏与切后台",
      "settings.running": "运行中",
      "settings.quitApp": "退出 LanDrop",
      "settings.quitAppDesc": "停止后台服务并广播下线",
      "settings.hintFoot": "提示：若同一 Wi-Fi 下无法自动发现对方，请点击右上角「+」手动输入电脑上显示的 IP 地址直连，并确认路由器未开启 AP 隔离。",
      "tab.navAria": "主导航",
      "tab.devices": "设备",
      "tab.files": "文件",
      "tab.settings": "设置",
      "chat.back": "返回",
      "chat.manageGroup": "群管理",
      "chat.clear": "清空",
      "chat.sendFile": "发送文件",
      "chat.sendFolder": "发送文件夹",
      "chat.pasteSend": "粘贴发送",
      "chat.attachMenu": "展开附件菜单",
      "chat.inputPlaceholderMobile": "输入消息...",
      "chat.send": "发送",
      "chat.emptyLine1": "还没有消息记录",
      "chat.emptyLine2Mobile": "输入文字聊天，或点击左下角「+」发送文件 / 文件夹",
      "rename.title": "修改设备名称",
      "rename.placeholder": "输入设备名称",
      "rename.errEmpty": "名称不能为空",
      "addPeer.titleMobile": "手动添加设备",
      "addPeer.descMobile": "输入对方显示的 IP 地址和端口进行直连。",
      "addPeer.ipPlaceholder": "例如 192.168.1.50",
      "addPeer.connect": "连接",
      "addPeer.connecting": "连接中...",
      "addPeer.errIp": "请输入 IP 地址",
      "group.createTitle": "创建群组",
      "group.editTitle": "管理群组",
      "group.createShort": "创建",
      "group.leaveShort": "退出",
      "group.namePlaceholderMobile": "群组名称（如：办公室）",
      "group.membersLabelMobile": "选择成员（已包含本机）",
      "group.errName": "请输入群组名称",
      "group.errMembers": "请至少选择 1 台其他设备",
      "group.memberOfflineShort": "离线",
      "group.memberEmptyShort": "当前暂无其他在线设备",
      "nicModal.title": "选择网络接口",
      "nicModal.desc": "自动模式扫描全部活跃网卡，指定后仅显示对应网段设备",
      "nicModal.refreshAria": "刷新网卡列表",
      "nic.autoAll": "自动（全部网卡）",
      "nic.autoAllN": "自动（全部网卡 · {n}）",
      "nic.allBadge": "全部",
      "nic.lockedBadge": "已锁定",
      "nic.lockedSetting": "{label}（仅显示该网段）",
      "nic.virtual": "虚拟",
      "nic.virtualTag": " [虚拟]",
      "nic.recommend": "推荐",
      "nic.empty": "暂未检测到可用局域网网卡，请检查 Wi-Fi 或热点连接后点右上角刷新。",
      "nic.autoItemSub": "同时扫描并显示 {n} 个活跃网卡上的在线设备",
      "nic.kind.hotspot": "热点",
      "nic.kind.vpn": "虚拟网络",
      "nic.vpnBadge": "虚拟网络",
      "nic.kind.wifi": "Wi-Fi",
      "nic.kind.eth": "有线 / USB",
      "nic.kind.cell": "移动网络",
      "nic.kind.virtual": "虚拟网卡",
      "nic.kind.other": "网络接口",
      "nic.switched": "已切换网卡：{nic}",
      "nic.autoSwitched": "已切换为自动（全部网卡）",
      "nic.refreshed": "已刷新网卡列表",
      "allRoom.name": "全部在线设备",
      "allRoom.preview": "群发消息、文件或文件夹给所有人",
      "allRoom.onlineTag": "{n} 台在线",
      "allRoom.onlineTagMobile": "{n} 台",
      "allRoom.subtitleMobile": "消息与文件将同时发送给所有在线设备",
      "groups.mine": "我的群组 ({n})",
      "groups.summary": "{total} 位成员 · {online} 人在线",
      "groups.onlineTag": "{a}/{b} 在线",
      "groups.memberCount": "{n} 位成员",
      "groups.sep": "、",
      "online.title": "在线设备 ({n})",
      "online.searching": "正在搜索局域网设备...",
      "online.searchingDescMobile": "请确保手机与电脑连接同一 Wi-Fi，且电脑防火墙已放行 LanDrop。",
      "online.addManual": "手动输入 IP 添加",
      "offline.title": "离线会话",
      "peer.tagOnline": "在线",
      "peer.tagOffline": "离线",
      "peer.offlineDesc": "对方当前离线",
      "peer.sentTo": "发给 {name}",
      "msg.unknownDevice": "未知设备",
      "msg.delivered": "已送达",
      "msg.deliveredCount": "已送达 {n}",
      "msg.deliveredPartial": "已送达 {d}/{t}",
      "msg.deliveredOffline": "已送达 {n}（{offline} 人离线）",
      "msg.deliveredPartialOffline": "已送达 {d}/{t}（{offline} 人离线）",
      "msg.failedShort": "失败",
      "settings.about": "关于",
      "settings.website": "官网",
      "settings.github": "GitHub",
      "bundle.titleFiles": "{n} 个文件",
      "bundle.titleFolders": "{n} 个文件夹",
      "bundle.titleMixed": "{f} 个文件 · {d} 个文件夹",
      "bundle.moreFiles": "还有 {n} 项...",
      "bundle.acceptAll": "一键接收",
      "bundle.acceptAllLong": "一键接收全部",
      "bundle.declineAll": "全部拒绝",
      "bundle.cancelAll": "全部取消",
      "bundle.viewDetails": "详情",
      "bundle.openDir": "打开目录",
      "bundle.waitingPeer": "等待对方确认 · {n} 项",
      "bundle.waitingPeerGroup": "等待确认 · {d}/{t}",
      "bundle.waitingIn": "等待接收 · {n} 项",
      "bundle.sending": "发送中 {pct}%",
      "bundle.receiving": "接收中 {pct}%",
      "bundle.sentAll": "已发送 {c}/{t}",
      "bundle.receivedAll": "已接收 {c}/{t}",
      "bundle.partialSent": "部分完成 {c}/{t}",
      "bundle.partialReceived": "部分接收 {c}/{t}",
      "bundle.declinedAll": "已全部拒绝",
      "bundle.declinedPeer": "对方已拒绝",
      "bundle.cancelledAll": "已取消",
      "bundle.failedAll": "传输失败",
      "bundle.clickHint": "点击查看列表",
      "bundle.itemCount": "共 {n} 项 · {size}",
      "bundle.itemWaiting": "等待接收",
      "bundle.itemWaitingPeer": "等待确认",
      "bundle.itemSending": "发送中 {pct}%",
      "bundle.itemReceiving": "接收中 {pct}%",
      "bundle.itemSent": "已发送",
      "bundle.itemReceived": "已接收",
      "bundle.itemDeclined": "已拒绝",
      "bundle.itemDeclinedPeer": "对方已拒绝",
      "bundle.itemCancelled": "已取消",
      "bundle.itemFailed": "失败",
      "file.location": "位置",
      "toast.autoAcceptOn": "已开启自动接收",
      "toast.autoAcceptOff": "已改为手动确认接收",
      "toast.notifyOn": "已开启消息通知",
      "toast.notifyOff": "已关闭消息通知",
      "toast.copied": "已复制：{addr}",
      "toast.scanned": "已重新扫描局域网",
      "toast.cannotPaste": "剪贴板里没有可粘贴的内容",
      "toast.needTarget": "请先选择一个在线用户或群组",
      "toast.nameEmpty": "设备名称不能为空",
      "toast.nameChanged": "设备名称已改为「{name}」",
      "toast.sendFailed": "发送失败",
      "toast.connected": "已连接「{name}」",
      "toast.groupUpdatedShort": "群组已更新",
      "toast.groupCreatedShort": "群组已创建",
      "toast.groupLeft": "已退出群组",
      "settings.update": "版本更新",
      "settings.updateDesc": "从 GitHub 检查是否有新版本",
      "settings.checkUpdate": "检查更新",
      "update.checking": "检查中...",
      "update.latest": "已是最新版本",
      "update.available": "发现新版本 v{ver}",
      "update.failed": "检查失败，请检查网络或代理后重试",
      "update.failedPrefix": "更新失败：",
      "update.openReleases": "打开发布页",
      "update.view": "查看更新",
      "update.now": "立即更新",
      "update.later": "稍后",
      "update.changelogTitle": "更新内容",
      "update.noNotes": "本次更新没有填写更新说明",
      "update.downloading": "正在下载安装包，请保持网络畅通…",
      "update.downloadingShort": "下载中…",
      "update.installingHint": "下载完成，请在系统安装界面点击「安装」",
      "update.installed": "已开始安装",
      "update.noAsset": "该版本没有提供安卓安装包，已为你打开发布页",
      "update.availableTitle": "发现新版本，点击查看更新内容",
      "toast.updateLatest": "当前已是最新版本",
      "toast.updateFailed": "无法连接 GitHub，请检查网络或代理后重试",
      "settings.changelog": "更新内容",
      "settings.changelogDesc": "查看所有版本的更新说明",
      "settings.viewChangelog": "查看",
      "changelog.loading": "正在加载更新内容…",
      "changelog.empty": "暂无更新记录",
      "changelog.failed": "加载失败，请检查网络或代理后重试",
      "changelog.retry": "重试",
      "changelog.latest": "最新",
      "changelog.current": "当前版本",
      "chat.takePhoto": "拍照",
      "cardAction.share": "分享",
      "cardAction.cancel": "取消",
      "shareFile.title": "分享给在线用户",
      "shareFile.desc": "选择要分享到的在线用户（可多选）",
    "shareFile.allOnline": "所有在线设备（{n}）",
      "shareFile.empty": "当前没有其他在线用户",
      "shareFile.send": "发送",
      "shareFile.sending": "发送中…",
      "shareFile.sent": "已分享给 {n} 位在线用户",
      "shareFile.failed": "分享失败：{err}",
      "shareFile.noFile": "该文件已不在本机，无法分享",
      "shareFile.filesSummary": "{n} 个文件",
      "share.incoming": "收到 {n} 个待分享文件",
      "share.title": "分享到 LanDrop",
      "share.hint": "选择要发送的目标设备或群组",
      "share.sending": "正在准备分享的文件...",
      "share.empty": "没有可分享的文件",
      "share.searching": "正在搜索同一局域网的设备…",
      "share.onlineHint": "当前在线 {n} 台设备，也可发给群组或全部设备",
      "file.statusWaitingPeerShort": "等待对方确认...",
      "file.statusWaitingFolder": "等待确认接收文件夹",
      "file.statusWaiting": "等待确认接收",
      "file.statusSending": "发送中",
      "file.statusReceiving": "接收中",
      "file.statusSent": "发送完成",
      "file.statusSaved": "已保存",
      "file.statusDeclinedPeer": "对方已拒绝",
      "file.statusDeclined": "已拒绝",
      "file.statusCancelled": "已取消",
      "file.statusFailed": "传输失败",
      "file.progress": "{state} {pct}%",
      "file.decline": "拒绝",
      "file.accept": "接收",
      "file.cancel": "取消",
      "file.view": "查看",
      "file.openShort": "打开",
      "file.filesCount": "{n} 个文件",
      "received.emptyTitle": "暂无接收记录",
      "received.emptyDesc": "收到的文件和文件夹会保存在 Download/LanDrop。",
      "received.from": "设备",
      "received.open": "打开",
    },
    en: {
      "mobile.starting": "Starting...",
      "common.save": "Save",
      "common.cancel": "Cancel",
      "common.close": "Close",
    "common.loading": "Loading…",
      "common.device": "Device",
      "common.thisDevice": "This device",
      "common.offlineDevice": "Offline device",
      "common.online": "Online",
      "common.offline": "Offline",
      "preview.folder": "Folder",
      "preview.file": "File",
      "list.createGroupTitle": "Create group",
      "list.addPeerTitleMobile": "Add by IP",
      "list.refreshTitle": "Rescan devices",
      "files.title": "Received Files",
      "files.openDir": "Open Folder",
      "files.phoneDir": "Phone download folder",
      "settings.title": "Settings",
      "settings.nav.general": "General",
      "settings.nav.transfer": "Transfer",
      "settings.nav.network": "Network",
      "settings.nav.about": "About",
      "settings.vpnTitle": "Virtual Network",
      "settings.vpnActive": "Active · {n} virtual network(s)",
      "settings.vpnIdle": "No virtual network detected",
      "settings.vpnEmpty": "No virtual network adapter detected yet (e.g. WireGuard / ZeroTier / Tailscale / OpenVPN). Connect and tap Rescan.",
      "settings.vpnRescan": "Rescan",
      "settings.vpnRoutes": "Routes: {routes}",
      "settings.aboutTagline": "Decentralized LAN & VPN transfer",
      "settings.theme": "Appearance",
      "settings.themeDesc": "Light, dark, or automatically follow the system",
      "settings.language": "Language",
      "settings.languageDesc": "Change the interface language",
      "theme.light": "Light",
      "theme.dark": "Dark",
      "theme.auto": "Auto",
      "settings.name": "Device name",
      "settings.addr": "LAN address",
      "settings.copy": "Copy",
      "settings.nic": "Network adapter",
      "settings.switch": "Switch",
      "settings.autoAccept": "Auto-accept files",
      "settings.autoAcceptDescMobile": "Save incoming files and folders directly to Downloads",
      "settings.notify": "Notifications",
      "settings.notifyDescMobile": "Show system notifications when the app is in background",
      "settings.saveLocation": "Save location",
      "settings.open": "Open",
      "settings.backgroundService": "Background service",
      "settings.backgroundServiceDesc": "Stay resident to receive files in background or with screen off",
      "settings.running": "Running",
      "settings.quitApp": "Quit LanDrop",
      "settings.quitAppDesc": "Stop the background service and broadcast offline",
      "settings.hintFoot": "Tip: If the other device isn't discovered on the same Wi-Fi, tap “+” at the top right and enter the IP shown on the computer to connect directly. Make sure AP isolation is disabled on the router.",
      "tab.navAria": "Main navigation",
      "tab.devices": "Devices",
      "tab.files": "Files",
      "tab.settings": "Settings",
      "chat.back": "Back",
      "chat.manageGroup": "Manage",
      "chat.clear": "Clear",
      "chat.sendFile": "Send File",
      "chat.sendFolder": "Send Folder",
      "chat.pasteSend": "Paste & Send",
      "chat.attachMenu": "Open attachment menu",
      "chat.inputPlaceholderMobile": "Type a message...",
      "chat.send": "Send",
      "chat.emptyLine1": "No messages yet",
      "chat.emptyLine2Mobile": "Type to chat, or tap “+” at the bottom left to send files / folders",
      "rename.title": "Rename Device",
      "rename.placeholder": "Enter device name",
      "rename.errEmpty": "Name can't be empty",
      "addPeer.titleMobile": "Add Device Manually",
      "addPeer.descMobile": "Enter the IP address and port shown on the other device to connect directly.",
      "addPeer.ipPlaceholder": "e.g. 192.168.1.50",
      "addPeer.connect": "Connect",
      "addPeer.connecting": "Connecting...",
      "addPeer.errIp": "Enter an IP address",
      "group.createTitle": "Create Group",
      "group.editTitle": "Manage Group",
      "group.createShort": "Create",
      "group.leaveShort": "Leave",
      "group.namePlaceholderMobile": "Group name (e.g. Office)",
      "group.membersLabelMobile": "Select members (this device included)",
      "group.errName": "Enter a group name",
      "group.errMembers": "Select at least one other device",
      "group.memberOfflineShort": "Offline",
      "group.memberEmptyShort": "No other online devices",
      "nicModal.title": "Select Network Interface",
      "nicModal.desc": "Auto scans all active adapters; selecting one shows only devices on that subnet",
      "nicModal.refreshAria": "Refresh adapter list",
      "nic.autoAll": "Auto (all adapters)",
      "nic.autoAllN": "Auto (all adapters · {n})",
      "nic.allBadge": "All",
      "nic.lockedBadge": "Locked",
      "nic.lockedSetting": "{label} (this subnet only)",
      "nic.virtual": "Virtual",
      "nic.virtualTag": " [Virtual]",
      "nic.recommend": "Recommended",
      "nic.empty": "No available LAN adapter found. Check Wi-Fi/hotspot and tap refresh at the top right.",
      "nic.autoItemSub": "Scan and show devices on all {n} active adapters",
      "nic.kind.hotspot": "Hotspot",
      "nic.kind.vpn": "Virtual network",
      "nic.vpnBadge": "Virtual Net",
      "nic.kind.wifi": "Wi-Fi",
      "nic.kind.eth": "Wired / USB",
      "nic.kind.cell": "Cellular",
      "nic.kind.virtual": "Virtual adapter",
      "nic.kind.other": "Network interface",
      "nic.switched": "Switched adapter to {nic}",
      "nic.autoSwitched": "Switched to Auto (all adapters)",
      "nic.refreshed": "Adapter list refreshed",
      "allRoom.name": "All Online Devices",
      "allRoom.preview": "Broadcast messages, files, or folders to everyone",
      "allRoom.onlineTag": "{n} online",
      "allRoom.onlineTagMobile": "{n} devices",
      "allRoom.subtitleMobile": "Messages and files are sent to all online devices at once",
      "groups.mine": "My Groups ({n})",
      "groups.summary": "{total} members · {online} online",
      "groups.onlineTag": "{a}/{b} online",
      "groups.memberCount": "{n} members",
      "groups.sep": ", ",
      "online.title": "Online Devices ({n})",
      "online.searching": "Searching for LAN devices...",
      "online.searchingDescMobile": "Make sure the phone and computer are on the same Wi-Fi and the firewall allows LanDrop.",
      "online.addManual": "Add device by IP",
      "offline.title": "Offline Chats",
      "peer.tagOnline": "Online",
      "peer.tagOffline": "Offline",
      "peer.offlineDesc": "Device is offline",
      "peer.sentTo": "To {name}",
      "msg.unknownDevice": "Unknown device",
      "msg.delivered": "Delivered",
      "msg.deliveredCount": "Delivered {n}",
      "msg.deliveredPartial": "Delivered {d}/{t}",
      "msg.deliveredOffline": "Delivered {n} ({offline} offline)",
      "msg.deliveredPartialOffline": "Delivered {d}/{t} ({offline} offline)",
      "msg.failedShort": "Failed",
      "settings.about": "About",
      "settings.website": "Website",
      "settings.github": "GitHub",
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
      "bundle.waitingPeer": "Waiting · {n} items",
      "bundle.waitingPeerGroup": "Waiting · {d}/{t}",
      "bundle.waitingIn": "Pending · {n} items",
      "bundle.sending": "Sending {pct}%",
      "bundle.receiving": "Receiving {pct}%",
      "bundle.sentAll": "Sent {c}/{t}",
      "bundle.receivedAll": "Received {c}/{t}",
      "bundle.partialSent": "Partial {c}/{t}",
      "bundle.partialReceived": "Partial {c}/{t}",
      "bundle.declinedAll": "All declined",
      "bundle.declinedPeer": "Declined by peer",
      "bundle.cancelledAll": "Cancelled",
      "bundle.failedAll": "Failed",
      "bundle.clickHint": "Tap to inspect",
      "bundle.itemCount": "{n} items · {size}",
      "bundle.itemWaiting": "Pending",
      "bundle.itemWaitingPeer": "Waiting",
      "bundle.itemSending": "Sending {pct}%",
      "bundle.itemReceiving": "Receiving {pct}%",
      "bundle.itemSent": "Sent",
      "bundle.itemReceived": "Received",
      "bundle.itemDeclined": "Declined",
      "bundle.itemDeclinedPeer": "Declined by peer",
      "bundle.itemCancelled": "Cancelled",
      "bundle.itemFailed": "Failed",
      "file.location": "Location",
      "toast.autoAcceptOn": "Auto-accept enabled",
      "toast.autoAcceptOff": "Switched to manual confirmation",
      "toast.notifyOn": "Notifications enabled",
      "toast.notifyOff": "Notifications disabled",
      "toast.copied": "Copied: {addr}",
      "toast.scanned": "LAN rescanned",
      "toast.cannotPaste": "Nothing to paste from clipboard",
      "toast.needTarget": "Pick an online user or group first",
      "toast.nameEmpty": "Device name can't be empty",
      "toast.nameChanged": "Device renamed to “{name}”",
      "toast.sendFailed": "Failed to send",
      "toast.connected": "Connected to “{name}”",
      "toast.groupUpdatedShort": "Group updated",
      "toast.groupCreatedShort": "Group created",
      "toast.groupLeft": "Left the group",
      "settings.update": "App update",
      "settings.updateDesc": "Check GitHub for a newer release",
      "settings.checkUpdate": "Check",
      "update.checking": "Checking...",
      "update.latest": "You're on the latest version",
      "update.available": "New version v{ver} available",
      "update.failed": "Check failed — check your network or proxy and retry",
      "update.failedPrefix": "Update failed: ",
      "update.openReleases": "Open releases",
      "update.view": "View update",
      "update.now": "Update now",
      "update.later": "Later",
      "update.changelogTitle": "What's new",
      "update.noNotes": "No release notes for this version",
      "update.downloading": "Downloading the package, please keep the network on…",
      "update.downloadingShort": "Downloading…",
      "update.installingHint": "Download finished — tap Install in the system dialog",
      "update.installed": "Installer started",
      "update.noAsset": "This release has no Android package; opened the releases page",
      "update.availableTitle": "New version available — tap to see what's new",
      "toast.updateLatest": "You're already on the latest version",
      "toast.updateFailed": "Cannot reach GitHub — check your network or proxy and retry",
      "settings.changelog": "What's new",
      "settings.changelogDesc": "Browse release notes of all versions",
      "settings.viewChangelog": "View",
      "changelog.loading": "Loading release notes…",
      "changelog.empty": "No release history yet",
      "changelog.failed": "Failed to load — check your network or proxy and retry",
      "changelog.retry": "Retry",
      "changelog.latest": "Latest",
      "changelog.current": "Current",
      "chat.takePhoto": "Take photo",
      "cardAction.share": "Share",
      "cardAction.cancel": "Cancel",
      "shareFile.title": "Share with online users",
      "shareFile.desc": "Choose online users to share with (multiple allowed)",
    "shareFile.allOnline": "All online devices ({n})",
      "shareFile.empty": "No other users online right now",
      "shareFile.send": "Send",
      "shareFile.sending": "Sending…",
      "shareFile.sent": "Shared with {n} online user(s)",
      "shareFile.failed": "Share failed: {err}",
      "shareFile.noFile": "This file is no longer on this device",
      "shareFile.filesSummary": "{n} files",
      "share.incoming": "{n} file(s) shared to LanDrop",
      "share.title": "Share to LanDrop",
      "share.hint": "Choose a device or group to send to",
      "share.sending": "Preparing shared files...",
      "share.empty": "No shareable files",
      "share.searching": "Searching for devices on your LAN…",
      "share.onlineHint": "{n} device(s) online — or send to a group / everyone",
      "file.statusWaitingPeerShort": "Waiting for the other side...",
      "file.statusWaitingFolder": "Waiting to accept folder",
      "file.statusWaiting": "Waiting to accept",
      "file.statusSending": "Sending",
      "file.statusReceiving": "Receiving",
      "file.statusSent": "Sent",
      "file.statusSaved": "Saved",
      "file.statusDeclinedPeer": "Declined by the other side",
      "file.statusDeclined": "Declined",
      "file.statusCancelled": "Cancelled",
      "file.statusFailed": "Transfer failed",
      "file.progress": "{state} {pct}%",
      "file.decline": "Decline",
      "file.accept": "Accept",
      "file.cancel": "Cancel",
      "file.view": "View",
      "file.openShort": "Open",
      "file.filesCount": "{n} files",
      "received.emptyTitle": "No received files",
      "received.emptyDesc": "Received files and folders are saved in Download/LanDrop.",
      "received.from": "Device",
      "received.open": "Open",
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
    } catch (e) {}
    return fallback;
  }

  let themePref = readPref(THEME_KEY, THEME_VALUES, "auto");
  let lang = readPref(LANG_KEY, LANG_VALUES, ((navigator.language || "zh").toLowerCase().startsWith("zh") ? "zh" : "en"));
  let systemTheme = null;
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

  function systemResolvedDark() {
    if (systemTheme) return systemTheme === "dark";
    return !!(darkMedia && darkMedia.matches);
  }

  function resolvedTheme() {
    if (themePref === "auto") return systemResolvedDark() ? "dark" : "light";
    return themePref;
  }

  function applyTheme(syncNative = true) {
    const resolved = resolvedTheme();
    document.documentElement.dataset.theme = resolved;
    document.documentElement.style.colorScheme = resolved;
    updateSegUI();
    if (syncNative) {
      callNative("set_ui_theme", { dark: resolved === "dark" }).catch(() => {});
    }
  }

  function updateSegUI() {
    document.querySelectorAll("#themeSeg .m-seg-btn").forEach((btn) => {
      const active = btn.dataset.themeOpt === themePref;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-checked", active ? "true" : "false");
    });
    document.querySelectorAll("#langSeg .m-seg-btn").forEach((btn) => {
      const active = btn.dataset.langOpt === lang;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-checked", active ? "true" : "false");
    });
  }

  function applyStaticI18n() {
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
    document.querySelectorAll("[data-i18n]").forEach((node) => {
      node.textContent = t(node.dataset.i18n);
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
    try { localStorage.setItem(THEME_KEY, next); } catch (e) {}
    applyTheme();
  }

  function setLanguage(next) {
    if (!LANG_VALUES.includes(next) || next === lang) {
      updateSegUI();
      return;
    }
    lang = next;
    try { localStorage.setItem(LANG_KEY, next); } catch (e) {}
    refreshI18n();
  }

  function refreshI18n() {
    applyStaticI18n();
    updateSegUI();
    renderSelf();
    renderPeers();
    if (state.activeId) {
      renderChatHeader();
      renderMessages(true);
    }
    renderReceived();
    if (!el.groupModal.classList.contains("hidden")) refreshGroupModalText();
    if (!el.btnConfirmAddPeer.disabled) el.btnConfirmAddPeer.textContent = t("addPeer.connect");
  }

  if (darkMedia) {
    const onSchemeChange = () => { if (themePref === "auto" && !systemTheme) applyTheme(); };
    if (darkMedia.addEventListener) darkMedia.addEventListener("change", onSchemeChange);
    else if (darkMedia.addListener) darkMedia.addListener(onSchemeChange);
  }

  async function initSystemTheme() {
    try {
      const sys = await callNative("get_system_theme");
      if (sys === "dark" || sys === "light") {
        systemTheme = sys;
        applyTheme();
      }
    } catch (e) {}
  }

  let reqSeq = 0;
  const pendingReqs = new Map();

  function callNative(method, args = {}) {
    return new Promise((resolve, reject) => {
      const id = `r${++reqSeq}`;
      pendingReqs.set(id, { resolve, reject });
      try {
        window.LanDropNative.call(id, method, JSON.stringify(args));
      } catch (e) {
        pendingReqs.delete(id);
        reject(e);
      }
    });
  }

  window.__onBridgeResult = (reqId, ok, dataStr) => {
    const entry = pendingReqs.get(reqId);
    if (!entry) return;
    pendingReqs.delete(reqId);
    let parsed = dataStr;
    try { parsed = JSON.parse(dataStr); } catch {}
    if (ok) entry.resolve(parsed);
    else entry.reject(typeof parsed === "string" ? parsed : String(parsed));
  };

  const state = {
    self: null,
    peers: new Map(),
    knownPeers: new Map(),
    groups: new Map(),
    rooms: new Map(),
    received: [],
    activeId: null,
    activeTab: "tabDevices",
    settingsTab: "general",
    activitySeq: 0,
    editingGroupId: null,
    ready: false,
    openBundleModal: null,
  };

  // 分享面板开着时，设备/群组一有变化就刷新它的目标列表
  let shareSheetRefresh = null;

  // 动态弹窗统一管理：同一时间只保留一个弹窗，避免长按/系统分享重复触发叠出两个窗口
  let activeMobileModal = null;

  function showMobileModal(overlay, cleanup) {
    if (activeMobileModal) {
      const prev = activeMobileModal;
      activeMobileModal = null;
      try { prev.close(true); } catch (_) { try { prev.overlay.remove(); } catch (_) {} }
    }
    const entry = {
      overlay,
      close(replacing) {
        if (activeMobileModal === entry) activeMobileModal = null;
        try { if (cleanup) cleanup(!!replacing); } catch (_) {}
        try { overlay.remove(); } catch (_) {}
      },
    };
    activeMobileModal = entry;
    document.body.appendChild(overlay);
    return entry;
  }

  function closeActiveMobileModal() {
    if (!activeMobileModal) return false;
    const cur = activeMobileModal;
    activeMobileModal = null;
    try { cur.close(false); } catch (_) {}
    return true;
  }

  const $ = (id) => document.getElementById(id);
  const el = {
    homeView: $("homeView"),
    chatView: $("chatView"),
    selfName: $("selfName"),
    selfAddr: $("selfAddr"),
    btnOpenNicSheet: $("btnOpenNicSheet"),
    nicCurrentLabel: $("nicCurrentLabel"),
    nicCurrentBadge: $("nicCurrentBadge"),
    btnOpenNicSheetSettings: $("btnOpenNicSheetSettings"),
    settingNicDesc: $("settingNicDesc"),
    nicModal: $("nicModal"),
    nicOptionList: $("nicOptionList"),
    btnRefreshNics: $("btnRefreshNics"),
    peerList: $("peerList"),
    receivedList: $("receivedList"),
    filesDirText: $("filesDirText"),
    settingNameVal: $("settingNameVal"),
    settingAddrVal: $("settingAddrVal"),
    settingSaveDir: $("settingSaveDir"),
    versionTag: $("versionTag"),
    aboutVersionText: $("aboutVersionText"),
    settingsAboutDot: $("settingsAboutDot"),
    settingsVpnBadge: $("settingsVpnBadge"),
    settingsVpnStatus: $("settingsVpnStatus"),
    btnSettingsRescan: $("btnSettingsRescan"),
    chkAutoAccept: $("chkAutoAccept"),
    chkNotify: $("chkNotify"),
    navUnreadBadge: $("navUnreadBadge"),
    chatTitle: $("chatTitle"),
    chatTag: $("chatTag"),
    chatSub: $("chatSub"),
    btnManageGroup: $("btnManageGroup"),
    messages: $("messages"),
    attachDrawer: $("attachDrawer"),
    btnToggleDrawer: $("btnToggleDrawer"),
    msgInput: $("msgInput"),
    btnSend: $("btnSend"),
    renameModal: $("renameModal"),
    inputRename: $("inputRename"),
    renameErr: $("renameErr"),
    addPeerModal: $("addPeerModal"),
    inputPeerIp: $("inputPeerIp"),
    inputPeerPort: $("inputPeerPort"),
    addPeerErr: $("addPeerErr"),
    btnConfirmAddPeer: $("btnConfirmAddPeer"),
    groupModal: $("groupModal"),
    groupModalTitle: $("groupModalTitle"),
    inputGroupName: $("inputGroupName"),
    groupMemberList: $("groupMemberList"),
    groupErr: $("groupErr"),
    btnLeaveGroup: $("btnLeaveGroup"),
    btnConfirmGroup: $("btnConfirmGroup"),
    bundleModal: $("bundleModal"),
    bundleModalTitle: $("bundleModalTitle"),
    bundleModalSub: $("bundleModalSub"),
    bundleModalActions: $("bundleModalActions"),
    bundleModalList: $("bundleModalList"),
    btnCloseBundleModal: $("btnCloseBundleModal"),
    toasts: $("toasts"),
  };

  function esc(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function colorOf(seed) {
    let h = 0;
    const s = String(seed || "");
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return COLORS[h % COLORS.length];
  }

  function firstChar(s) {
    return Array.from(String(s || "?").trim())[0] || "?";
  }

  function fmtBytes(n) {
    const v = Number(n) || 0;
    if (v < 1024) return `${v} B`;
    if (v < 1024 ** 2) return `${(v / 1024).toFixed(1)} KB`;
    if (v < 1024 ** 3) return `${(v / 1024 ** 2).toFixed(1)} MB`;
    return `${(v / 1024 ** 3).toFixed(2)} GB`;
  }

  function fmtTime(ms) {
    if (!ms) return "";
    const d = new Date(ms);
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }

  function badgeInfo(name, isDir) {
    if (isDir) return { label: "DIR", color: "#d97706", isDir: true };
    const ext = (String(name || "").split(".").pop() || "").toLowerCase();
    if (["png", "jpg", "jpeg", "gif", "webp", "bmp"].includes(ext)) return { label: "IMG", color: "#db2777" };
    if (["mp4", "mkv", "avi", "mov", "webm"].includes(ext)) return { label: "VID", color: "#7c3aed" };
    if (["mp3", "wav", "flac", "aac", "m4a", "ogg"].includes(ext)) return { label: "AUD", color: "#ea580c" };
    if (["zip", "rar", "7z", "tar", "gz"].includes(ext)) return { label: "ZIP", color: "#d97706" };
    if (ext === "pdf") return { label: "PDF", color: "#dc2626" };
    if (["doc", "docx"].includes(ext)) return { label: "DOC", color: "#2563eb" };
    if (["xls", "xlsx", "csv"].includes(ext)) return { label: "XLS", color: "#059669" };
    if (["apk", "exe", "msi"].includes(ext)) return { label: "APP", color: "#4f46e5" };
    return { label: name.includes(".") ? ext.toUpperCase().slice(0, 4) : "FILE", color: "#64748b" };
  }

  // ---------- 图片 / 视频缩略图与大图查看 ----------
  const MEDIA_IMAGE_EXTS = ["png", "jpg", "jpeg", "gif", "webp", "bmp", "heic", "heif", "avif"];
  const MEDIA_VIDEO_EXTS = ["mp4", "mkv", "avi", "mov", "wmv", "flv", "webm", "m4v", "3gp"];
  const mediaThumbCache = new Map();

  function mediaPreviewKind(name, isDir) {
    if (isDir) return null;
    const raw = String(name || "");
    if (!raw.includes(".")) return null;
    const ext = (raw.split(".").pop() || "").toLowerCase();
    if (MEDIA_IMAGE_EXTS.includes(ext)) return "image";
    if (MEDIA_VIDEO_EXTS.includes(ext)) return "video";
    return null;
  }

  function mediaThumbPlaceholder(className, path, kind, name) {
    return `<div class="${className} m-media-thumb" data-media-path="${esc(path)}" data-media-kind="${kind}" data-media-name="${esc(name || "")}"></div>`;
  }

  function hydrateMediaPreviews(root) {
    if (!root) return;
    root.querySelectorAll(".m-media-thumb[data-media-path]").forEach((mediaEl) => {
      const path = mediaEl.dataset.mediaPath;
      const kind = mediaEl.dataset.mediaKind || "image";
      if (!path) return;
      const cacheKey = `${path}|480`;
      const apply = (url) => {
        if (!url) {
          mediaEl.remove();
          return;
        }
        mediaEl.classList.add("ready");
        mediaEl.innerHTML = `<img src="${url}" alt="" draggable="false" />` +
          (kind === "video"
            ? `<span class="m-media-play"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></span>`
            : "");
      };
      if (mediaThumbCache.has(cacheKey)) {
        const cached = mediaThumbCache.get(cacheKey);
        if (cached) apply(cached); else mediaEl.remove();
        return;
      }
      callNative("media_thumb", { path, max: 480 })
        .then((url) => {
          mediaThumbCache.set(cacheKey, url || "");
          apply(url);
        })
        .catch(() => {
          mediaThumbCache.set(cacheKey, "");
          mediaEl.remove();
        });
    });
  }

  let mobileMediaViewerKeyHandler = null;

  function closeMobileMediaViewer() {
    const box = document.getElementById("mobileMediaViewer");
    const existed = Boolean(box);
    if (box) box.remove();
    if (mobileMediaViewerKeyHandler) {
      document.removeEventListener("keydown", mobileMediaViewerKeyHandler, true);
      mobileMediaViewerKeyHandler = null;
    }
    return existed;
  }

  async function openMobileMediaViewer(path, kind, name) {
    if (!path) return;
    closeMobileMediaViewer();
    const overlay = document.createElement("div");
    overlay.id = "mobileMediaViewer";
    overlay.className = "m-media-viewer";
    overlay.innerHTML = `
      <button type="button" class="m-media-viewer-close" aria-label="${esc(t("common.close"))}">✕</button>
      <div class="m-media-viewer-body"><div class="m-media-viewer-loading">${esc(t("common.loading"))}</div></div>
      <div class="m-media-viewer-caption">${esc(name || "")}</div>
    `;
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay || e.target.closest(".m-media-viewer-close")) closeMobileMediaViewer();
    });
    document.body.appendChild(overlay);
    mobileMediaViewerKeyHandler = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeMobileMediaViewer();
      }
    };
    document.addEventListener("keydown", mobileMediaViewerKeyHandler, true);

    const body = overlay.querySelector(".m-media-viewer-body");
    if (kind === "video") {
      body.innerHTML = `<div class="m-media-viewer-video" data-media-path="${esc(path)}" data-media-kind="video" data-media-name="${esc(name || "")}"><img src="${esc(mediaThumbCache.get(`${path}|480`) || "")}" alt="" /><span class="m-media-viewer-play"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></span></div>`;
      const vEl = body.querySelector(".m-media-viewer-video");
      if (!mediaThumbCache.get(`${path}|480`)) {
        try {
          const url = await callNative("media_thumb", { path, max: 1400 });
          if (url && vEl.isConnected) {
            vEl.querySelector("img").src = url;
            mediaThumbCache.set(`${path}|480`, url);
          }
        } catch (_) {}
      }
      vEl.addEventListener("click", async () => {
        try { await callNative("open_file", { path }); } catch (e) { toast(String(e), "error"); }
      });
      return;
    }
    try {
      const cacheKey = `${path}|1400`;
      let url = mediaThumbCache.get(cacheKey);
      if (!url) {
        url = await callNative("media_thumb", { path, max: 1600 });
        if (url) mediaThumbCache.set(cacheKey, url);
      }
      if (!overlay.isConnected) return;
      if (!url) throw new Error(t("file.openShort"));
      body.innerHTML = `<img class="m-media-viewer-img" src="${url}" alt="${esc(name || "")}" />`;
      const img = body.querySelector("img");
      img.addEventListener("click", (e) => e.stopPropagation());
    } catch (e) {
      body.innerHTML = `<div class="m-media-viewer-loading">${esc(String(e || ""))}</div>`;
    }
  }

  function toast(msg, kind = "info", ms = 2500) {
    const n = document.createElement("div");
    n.className = `m-toast ${kind}`;
    n.textContent = msg;
    el.toasts.appendChild(n);
    setTimeout(() => { n.style.opacity = "0"; n.style.transition = "opacity .2s"; setTimeout(() => n.remove(), 220); }, ms);
  }

  function isGroupRoom(id) {
    return id === GROUP_ALL_ID || (typeof id === "string" && id.startsWith(GROUP_PREFIX));
  }

  function extractGroupId(id) {
    return typeof id === "string" && id.startsWith(GROUP_PREFIX) ? id.slice(GROUP_PREFIX.length) : null;
  }

  function resolveRoomId(evt) {
    if (evt.group_id) return GROUP_PREFIX + evt.group_id;
    if (evt.is_group) return GROUP_ALL_ID;
    return evt.peer_id;
  }

  function ensureRoom(id) {
    let r = state.rooms.get(id);
    if (!r) {
      r = { items: [], idx: new Map(), unread: 0, lastActivity: 0 };
      state.rooms.set(id, r);
    }
    return r;
  }

  function touchRoomActivity(id) {
    const r = ensureRoom(id);
    r.lastActivity = ++state.activitySeq;
  }

  function roomLastActivity(id) {
    const r = state.rooms.get(id);
    return (r && r.lastActivity) || 0;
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

  function roomPending(id) {
    const r = state.rooms.get(id);
    if (!r) return 0;
    let count = 0;
    for (const x of r.items) {
      if (x.kind === "file" && !x.outgoing && x.status === "pending") count += 1;
      else if (x.kind === "bundle" && !x.outgoing) {
        const st = computeBundleStats(x);
        if (st.pendingInSlots > 0) count += st.pendingInSlots;
      }
    }
    return count;
  }

  function roomPreview(id) {
    const r = state.rooms.get(id);
    if (!r || !r.items.length) return null;
    const last = r.items[r.items.length - 1];
    let text;
    if (last.kind === "bundle") {
      text = `[${formatBundleTitle(computeBundleStats(last))}]`;
    } else if (last.kind === "file") {
      text = `[${last.is_dir ? t("preview.folder") : t("preview.file")}] ${last.file_name}`;
    } else {
      text = last.text.replace(/\s+/g, " ");
    }
    return { text, time: last.timestamp };
  }

  function updateNavBadge() {
    let total = 0;
    for (const r of state.rooms.values()) total += r.unread || 0;
    el.navUnreadBadge.textContent = total > 99 ? "99+" : String(total);
    el.navUnreadBadge.classList.toggle("hidden", total === 0);
  }

  function nicMeta(nic) {
    if (nic?.is_vpn) {
      return { kind: "vpn", label: t("nic.vpnBadge") };
    }
    const raw = `${nic?.name || ""} ${nic?.description || ""}`.toLowerCase();
    if (/^(ap|swlan|softap|wlan\d*ap)|hotspot|tether/.test(raw)) {
      return { kind: "hotspot", label: t("nic.kind.hotspot") };
    }
    if (/^(tun|tap|wg|ppp|vpn|utun|clash|v2ray|tailscale|zerotier)|vpn/.test(raw)) {
      return { kind: "vpn", label: t("nic.kind.vpn") };
    }
    if (/^(wlan|wifi|wlp)/.test(raw) || raw.includes("wi-fi")) {
      return { kind: "wifi", label: "Wi-Fi" };
    }
    if (/^(eth|enp|enx|rndis|usb)/.test(raw)) {
      return { kind: "eth", label: t("nic.kind.eth") };
    }
    if (/^(rmnet|ccmni|pdp|wwan|lte|nr)/.test(raw)) {
      return { kind: "cell", label: t("nic.kind.cell") };
    }
    if (nic?.is_virtual) {
      return { kind: "vpn", label: t("nic.kind.virtual") };
    }
    return { kind: "other", label: t("nic.kind.other") };
  }

  function nicIconSvg(kind) {
    if (kind === "auto") {
      return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8"/><path d="M3.6 15h16.8"/><path d="M12 3a14 14 0 0 1 0 18"/><path d="M12 3a14 14 0 0 0 0 18"/></svg>`;
    }
    if (kind === "wifi") {
      return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/></svg>`;
    }
    if (kind === "hotspot") {
      return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="2"/><path d="M16.24 7.76a6 6 0 0 1 0 8.49m-8.48-.01a6 6 0 0 1 0-8.49m11.31-2.82a10 10 0 0 1 0 14.14m-14.14 0a10 10 0 0 1 0-14.14"/></svg>`;
    }
    if (kind === "eth") {
      return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="14" rx="2"/><path d="M8 18v2"/><path d="M12 18v2"/><path d="M16 18v2"/><path d="M8 9h8"/></svg>`;
    }
    if (kind === "vpn") {
      return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`;
    }
    if (kind === "cell") {
      return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 18v-2"/><path d="M9 18v-5"/><path d="M13 18v-8"/><path d="M17 18V6"/></svg>`;
    }
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="10" rx="2"/><circle cx="7" cy="12" r="1"/><line x1="12" y1="12" x2="18" y2="12"/></svg>`;
  }

  function renderNicOptions() {
    if (!state.self) return;
    const ifaces = state.self.interfaces || [];
    const sel = ifaces.some((i) => i.ip === state.self.selected_nic) ? state.self.selected_nic : "";
    const checkSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;
    const items = [`
      <button type="button" class="m-nic-item${sel === "" ? " selected" : ""}" data-nic-ip="">
        <span class="m-nic-icon auto">${nicIconSvg("auto")}</span>
        <span class="m-nic-meta">
          <span class="m-nic-name-row">
            <span class="m-nic-name">${esc(t("nic.autoAll"))}</span>
            <span class="m-nic-tags"><span class="m-nic-tag rec">${esc(t("nic.recommend"))}</span></span>
          </span>
          <span class="m-nic-sub">${esc(t("nic.autoItemSub", { n: ifaces.length }))}</span>
        </span>
        <span class="m-nic-radio" aria-hidden="true">${checkSvg}</span>
      </button>
    `];

    if (ifaces.length === 0) {
      items.push(`<div class="m-nic-empty">${esc(t("nic.empty"))}</div>`);
    } else {
      for (const nic of ifaces) {
        const meta = nicMeta(nic);
        const isSel = nic.ip === sel;
        const cidr = nic.prefix_len ? `/${nic.prefix_len}` : "";
        const tags = [`<span class="m-nic-tag">${esc(meta.label)}</span>`];
        if (nic.is_virtual && meta.kind !== "vpn") {
          tags.push(`<span class="m-nic-tag virt">${esc(t("nic.virtual"))}</span>`);
        }
        items.push(`
          <button type="button" class="m-nic-item${isSel ? " selected" : ""}" data-nic-ip="${esc(nic.ip)}">
            <span class="m-nic-icon ${meta.kind}">${nicIconSvg(meta.kind)}</span>
            <span class="m-nic-meta">
              <span class="m-nic-name-row">
                <span class="m-nic-name">${esc(nic.name || meta.label)}</span>
                <span class="m-nic-tags">${tags.join("")}</span>
              </span>
              <span class="m-nic-sub">${esc(`${nic.ip}${cidr}`)}${nic.description && nic.description !== nic.name ? ` · ${esc(nic.description)}` : ""}</span>
            </span>
            <span class="m-nic-radio" aria-hidden="true">${checkSvg}</span>
          </button>
        `);
      }
    }

    el.nicOptionList.innerHTML = items.join("");
    el.nicOptionList.querySelectorAll(".m-nic-item").forEach((btn) => {
      btn.addEventListener("click", () => handleNicChange(btn.dataset.nicIp || ""));
    });
  }

  function renderNicControls() {
    if (!state.self) return;
    const ifaces = state.self.interfaces || [];
    const selNic = ifaces.find((i) => i.ip === state.self.selected_nic) || null;
    if (selNic) {
      const meta = nicMeta(selNic);
      const label = `${selNic.name || meta.label} · ${selNic.ip}`;
      el.nicCurrentLabel.textContent = label;
      el.nicCurrentBadge.textContent = t("nic.lockedBadge");
      el.nicCurrentBadge.classList.add("locked");
      el.settingNicDesc.textContent = t("nic.lockedSetting", { label });
    } else {
      el.nicCurrentLabel.textContent = t("nic.autoAllN", { n: ifaces.length });
      el.nicCurrentBadge.textContent = t("nic.allBadge");
      el.nicCurrentBadge.classList.remove("locked");
      el.settingNicDesc.textContent = t("nic.autoAllN", { n: ifaces.length });
    }
    if (!el.nicModal.classList.contains("hidden")) {
      renderNicOptions();
    }
  }

  function openNicModal() {
    if (!state.self) return;
    renderNicOptions();
    el.nicModal.classList.remove("hidden");
  }

  function renderSettingsNetwork() {
    if (!state.self) return;
    const vpnIfaces = (state.self.interfaces || []).filter((i) => i.is_vpn);
    if (el.settingsVpnBadge) {
      el.settingsVpnBadge.classList.toggle("active", vpnIfaces.length > 0);
      el.settingsVpnBadge.textContent = vpnIfaces.length > 0
        ? t("settings.vpnActive", { n: vpnIfaces.length })
        : t("settings.vpnIdle");
    }
    if (el.settingsVpnStatus) {
      if (vpnIfaces.length === 0) {
        el.settingsVpnStatus.innerHTML = `<div class="m-vpn-empty">${esc(t("settings.vpnEmpty"))}</div>`;
      } else {
        el.settingsVpnStatus.innerHTML = vpnIfaces.map((nic) => {
          const cidr = nic.prefix_len ? `/${nic.prefix_len}` : "";
          const routes = (nic.routes || []).filter(Boolean);
          const routesHtml = routes.length > 0
            ? `<div class="m-vpn-item-routes">${esc(t("settings.vpnRoutes", { routes: routes.join(", ") }))}</div>`
            : "";
          const desc = nic.description && nic.description !== nic.name ? ` · ${nic.description}` : "";
          const title = `${nic.name || t("settings.vpnTitle")}${desc}`;
          return `
            <div class="m-vpn-item">
              <div class="m-vpn-item-top">
                <span>${esc(title)}</span>
                <span class="m-vpn-item-ip">${esc(`${nic.ip}${cidr}`)}</span>
              </div>
              ${routesHtml}
            </div>
          `;
        }).join("");
      }
    }
  }

  function renderSelf() {
    if (!state.self) return;
    el.selfName.textContent = state.self.name;
    el.selfAddr.textContent = `${state.self.primary_ip}:${state.self.tcp_port}`;
    el.settingNameVal.textContent = state.self.name;
    el.settingAddrVal.textContent = `${state.self.primary_ip}:${state.self.tcp_port}`;
    el.settingSaveDir.textContent = state.self.save_dir || "Download/LanDrop";
    el.filesDirText.textContent = state.self.save_dir || "Download/LanDrop";
    const verStr = `v${state.self.version || "0.4.7"}`;
    el.versionTag.textContent = verStr;
    if (el.aboutVersionText) el.aboutVersionText.textContent = verStr;
    el.chkAutoAccept.checked = !!state.self.auto_accept;
    el.chkNotify.checked = state.self.notify_enabled !== false;
    renderNicControls();
    renderSettingsNetwork();
  }

  function renderBadgeHtml(roomId) {
    const p = roomPending(roomId);
    if (p > 0) return `<span class="m-badge warn">${p}</span>`;
    const r = state.rooms.get(roomId);
    if (r && r.unread > 0) return `<span class="m-badge">${r.unread > 99 ? "99+" : r.unread}</span>`;
    return "";
  }

  function renderPeers() {
    const online = sortByRecentActivity(Array.from(state.peers.values()), (p) => p.id, (p) => p.name);
    const groups = sortByRecentActivity(Array.from(state.groups.values()), (g) => GROUP_PREFIX + g.id, (g) => g.name);
    const parts = [];

    const allPrev = roomPreview(GROUP_ALL_ID);
    parts.push(`
      <div class="m-peer" data-room="${GROUP_ALL_ID}">
        <div class="m-avatar group-all">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
        </div>
        <div class="m-peer-body">
          <div class="m-peer-top">
            <span class="m-peer-name">${esc(t("allRoom.name"))}</span>
            <span class="m-peer-time">${allPrev ? fmtTime(allPrev.time) : esc(t("allRoom.onlineTagMobile", { n: online.length }))}</span>
          </div>
          <div class="m-peer-sub">
            <span class="m-peer-preview">${allPrev ? esc(allPrev.text) : esc(t("allRoom.preview"))}</span>
            ${renderBadgeHtml(GROUP_ALL_ID)}
          </div>
        </div>
      </div>
    `);

    if (groups.length > 0) {
      parts.push(`<div class="m-section">${esc(t("groups.mine", { n: groups.length }))}</div>`);
      for (const g of groups) {
        const rid = GROUP_PREFIX + g.id;
        const prev = roomPreview(rid);
        const onlineOthers = (g.members || []).filter((m) => m !== state.self?.id && state.peers.has(m)).length;
        const selfInGroup = Boolean(state.self?.id) && (g.members || []).includes(state.self.id);
        const onlineTotal = onlineOthers + (selfInGroup ? 1 : 0);
        parts.push(`
          <div class="m-peer" data-room="${esc(rid)}">
            <div class="m-avatar group-custom">${esc(firstChar(g.name))}</div>
            <div class="m-peer-body">
              <div class="m-peer-top">
                <span class="m-peer-name">${esc(g.name)}</span>
                <span class="m-peer-time">${prev ? fmtTime(prev.time) : `${onlineTotal}/${g.members.length}`}</span>
              </div>
              <div class="m-peer-sub">
                <span class="m-peer-preview">${prev ? esc(prev.text) : esc(t("groups.summary", { total: g.members.length, online: onlineTotal }))}</span>
                ${renderBadgeHtml(rid)}
              </div>
            </div>
          </div>
        `);
      }
    }

    parts.push(`<div class="m-section">${esc(t("online.title", { n: online.length }))}</div>`);
    if (online.length === 0) {
      parts.push(`
        <div class="m-empty">
          <div class="m-empty-title">${esc(t("online.searching"))}</div>
          <div class="m-empty-desc">${esc(t("online.searchingDescMobile"))}</div>
          <button class="m-btn m-btn-primary" id="btnEmptyAdd">${esc(t("online.addManual"))}</button>
        </div>
      `);
    } else {
      for (const p of online) {
        const prev = roomPreview(p.id);
        parts.push(`
          <div class="m-peer" data-room="${esc(p.id)}">
            <div class="m-avatar" style="background:${colorOf(p.id)}">
              ${esc(firstChar(p.name))}
              <span class="m-dot"></span>
            </div>
            <div class="m-peer-body">
              <div class="m-peer-top">
                <span class="m-peer-name">${esc(p.name)}</span>
                <span class="m-peer-time">${prev ? fmtTime(prev.time) : ""}</span>
              </div>
              <div class="m-peer-sub">
                <span class="m-peer-preview">${prev ? esc(prev.text) : esc(`${p.os ? p.os + " · " : ""}${p.ip}`)}</span>
                ${renderBadgeHtml(p.id)}
              </div>
            </div>
          </div>
        `);
      }
    }

    const offline = [];
    for (const [id, r] of state.rooms.entries()) {
      if (isGroupRoom(id) || state.peers.has(id) || r.items.length === 0) continue;
      offline.push(state.knownPeers.get(id) || { id, name: t("common.offlineDevice") });
    }
    sortByRecentActivity(offline, (p) => p.id, (p) => p.name);
    if (offline.length > 0) {
      parts.push(`<div class="m-section">${esc(t("offline.title"))}</div>`);
      for (const p of offline) {
        const prev = roomPreview(p.id);
        parts.push(`
          <div class="m-peer offline" data-room="${esc(p.id)}">
            <div class="m-avatar" style="background:${colorOf(p.id)}">
              ${esc(firstChar(p.name))}
              <span class="m-dot off"></span>
            </div>
            <div class="m-peer-body">
              <div class="m-peer-top">
                <span class="m-peer-name">${esc(p.name)}</span>
                <span class="m-peer-time">${prev ? fmtTime(prev.time) : ""}</span>
              </div>
              <div class="m-peer-sub">
                <span class="m-peer-preview">${prev ? esc(prev.text) : esc(t("common.offline"))}</span>
                ${renderBadgeHtml(p.id)}
              </div>
            </div>
          </div>
        `);
      }
    }

    el.peerList.innerHTML = parts.join("");
    el.peerList.querySelectorAll(".m-peer").forEach((n) => n.addEventListener("click", () => openChat(n.dataset.room)));
    $("btnEmptyAdd")?.addEventListener("click", openAddPeerModal);
    updateNavBadge();
    if (state.activeId) renderChatHeader();
  }

  function renderReceived() {
    if (state.received.length === 0) {
      el.receivedList.innerHTML = `<div class="m-empty"><div class="m-empty-title">${esc(t("received.emptyTitle"))}</div><div class="m-empty-desc">${esc(t("received.emptyDesc"))}</div></div>`;
      return;
    }
    el.receivedList.innerHTML = state.received.slice().reverse().map((it, i) => {
      const b = badgeInfo(it.file_name, it.is_dir);
      const icon = b.isDir
        ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>`
        : esc(b.label);
      return `
        <div class="m-recv-row">
          <div class="m-file-badge" style="background:${b.color}">${icon}</div>
          <div class="m-file-info">
            <div class="m-file-name">${esc(it.file_name)}</div>
            <div class="m-file-size">${esc(`${it.from_name || t("received.from")} · ${it.is_dir ? `${t("file.filesCount", { n: it.file_count ?? 0 })} · ` : ""}${fmtBytes(it.file_size)} · ${fmtTime(it.timestamp)}`)}</div>
          </div>
          <button class="m-btn m-btn-primary m-btn-sm" data-open-recv="${esc(it.save_path || "")}">${esc(t("received.open"))}</button>
        </div>
      `;
    }).join("");
    el.receivedList.querySelectorAll("[data-open-recv]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const p = btn.dataset.openRecv;
        if (p) callNative("open_file", { path: p }).catch((e) => toast(String(e), "error"));
        else callNative("open_save_dir").catch(() => {});
      });
    });
  }

  function canSendToActive() {
    if (!state.activeId) return false;
    if (state.activeId === GROUP_ALL_ID) return state.peers.size > 0;
    const gid = extractGroupId(state.activeId);
    if (gid) {
      const g = state.groups.get(gid);
      return g ? (g.members || []).some((m) => m !== state.self?.id && state.peers.has(m)) : false;
    }
    return state.peers.has(state.activeId);
  }

  function openChat(roomId) {
    state.activeId = roomId;
    const r = ensureRoom(roomId);
    r.unread = 0;
    el.attachDrawer.classList.add("hidden");
    el.chatView.classList.remove("hidden");
    renderChatHeader();
    renderMessages(true);
    renderPeers();
  }

  function closeChat() {
    state.activeId = null;
    el.attachDrawer.classList.add("hidden");
    el.chatView.classList.add("hidden");
    renderPeers();
  }

  function renderChatHeader() {
    const id = state.activeId;
    if (!id) return;
    const gid = extractGroupId(id);
    if (id === GROUP_ALL_ID) {
      el.chatTitle.textContent = t("allRoom.name");
      el.chatTag.className = `m-tag ${state.peers.size > 0 ? "" : "off"}`;
      el.chatTag.textContent = t("allRoom.onlineTag", { n: state.peers.size });
      el.chatSub.textContent = t("allRoom.subtitleMobile");
      el.btnManageGroup.classList.add("hidden");
    } else if (gid) {
      const g = state.groups.get(gid);
      if (!g) { closeChat(); return; }
      const onlineOthers = (g.members || []).filter((m) => m !== state.self?.id && state.peers.has(m)).length;
      const selfInGroup = Boolean(state.self?.id) && (g.members || []).includes(state.self.id);
      const onlineTotal = onlineOthers + (selfInGroup ? 1 : 0);
      el.chatTitle.textContent = g.name;
      el.chatTag.className = `m-tag ${onlineTotal > 0 ? "" : "off"}`;
      el.chatTag.textContent = t("groups.onlineTag", { a: onlineTotal, b: g.members.length });
      el.chatSub.textContent = t("groups.memberCount", { n: g.members.length });
      el.btnManageGroup.classList.remove("hidden");
    } else {
      const p = state.peers.get(id);
      const known = p || state.knownPeers.get(id) || { name: t("common.offlineDevice") };
      el.chatTitle.textContent = known.name;
      el.chatTag.className = `m-tag ${p ? "" : "off"}`;
      el.chatTag.textContent = p ? t("peer.tagOnline") : t("peer.tagOffline");
      el.chatSub.textContent = p ? `${p.os ? p.os + " · " : ""}${p.ip}:${p.tcp_port}` : t("peer.offlineDesc");
      el.btnManageGroup.classList.add("hidden");
    }
    const ok = canSendToActive();
    el.btnToggleDrawer.disabled = !ok;
    el.msgInput.disabled = !ok;
    el.btnSend.disabled = !ok;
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

  function computeSlotStats(slot, expectedTargets) {
    const trs = Array.from(slot.transfers.values());
    const totalTargets = Math.max(expectedTargets || 1, trs.length);
    let completed = 0, pending = 0, transferring = 0, declined = 0, cancelled = 0, failed = 0;
    let transferred = 0, speedBps = 0;
    let savePath = slot.save_path || null;
    const cap = Math.max(0, Number(slot.file_size) || 0);
    for (const tr of trs) {
      if (tr.save_path && (tr.status === "completed" || !savePath)) savePath = tr.save_path;
      if (tr.status === "completed") { completed += 1; transferred += cap; }
      else if (tr.status === "transferring") {
        transferring += 1;
        transferred += Math.min(cap, Number(tr.transferred) || 0);
        speedBps += Number(tr.speed_bps) || 0;
      } else if (tr.status === "pending") pending += 1;
      else if (tr.status === "declined") declined += 1;
      else if (tr.status === "cancelled") cancelled += 1;
      else failed += 1;
    }
    const targetTotalSize = cap * totalTargets;
    const pct = targetTotalSize > 0 ? Math.min(100, Math.round((transferred / targetTotalSize) * 100)) : (completed > 0 ? 100 : 0);
    let status;
    if (transferring > 0) status = "transferring";
    else if (pending > 0) status = "pending";
    else if (completed > 0) status = "completed";
    else if (trs.length > 0 && declined === trs.length) status = "declined";
    else if (cancelled > 0) status = "cancelled";
    else status = "failed";
    return { slot, trs, totalTargets, completed, pending, transferring, declined, cancelled, failed, transferred, targetTotalSize, speedBps, pct, status, savePath, isActive: pending > 0 || transferring > 0 };
  }

  function formatBundleTitle(stats) {
    if (stats.folderCount > 0 && stats.fileCount > 0) return t("bundle.titleMixed", { f: stats.fileCount, d: stats.folderCount });
    if (stats.folderCount > 0) return t("bundle.titleFolders", { n: stats.folderCount });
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
    const peerDone = new Map();
    const slotStats = [];
    for (const slot of rawSlots) {
      if (slot.is_dir) folderCount += 1; else fileCount += 1;
      totalSize += Number(slot.file_size) || 0;
      const ss = computeSlotStats(slot, expectedTargets);
      slotStats.push(ss);
      aggTransferred += ss.transferred;
      aggTotalSize += ss.targetTotalSize;
      speedBps += ss.speedBps;
      if (ss.status === "transferring") transferringSlots += 1;
      else if (ss.status === "pending") { if (bundle.outgoing) pendingOutSlots += 1; else pendingInSlots += 1; }
      else if (ss.status === "completed") completedSlots += 1;
      else if (ss.status === "declined") declinedSlots += 1;
      else if (ss.status === "cancelled") cancelledSlots += 1;
      else failedSlots += 1;
      if (bundle.outgoing && bundle.is_group) {
        for (const tr of ss.trs) {
          if (tr.status === "completed") peerDone.set(tr.peer_id, (peerDone.get(tr.peer_id) || 0) + 1);
        }
      }
    }
    let deliveredPeers = 0;
    if (bundle.outgoing && bundle.is_group) {
      for (const cnt of peerDone.values()) if (cnt >= expectedTotal) deliveredPeers += 1;
    }
    const pct = aggTotalSize > 0 ? Math.min(100, Math.round((aggTransferred / aggTotalSize) * 100)) : (completedSlots > 0 && completedSlots === rawSlots.length ? 100 : 0);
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
    return { slotStats, fileCount, folderCount, expectedTotal, expectedTargets, deliveredPeers, totalSize, aggTransferred, aggTotalSize, speedBps, pct, completedSlots, pendingInSlots, pendingOutSlots, transferringSlots, declinedSlots, cancelledSlots, failedSlots, status, actSig };
  }

  function buildBundleStatusText(bundle, stats) {
    let statusTxt = "", cls = "", showProg = false, barCls = "", width = `${stats.pct}%`;
    if (stats.status === "pending") {
      if (bundle.outgoing) {
        statusTxt = bundle.is_group ? t("bundle.waitingPeerGroup", { d: stats.deliveredPeers, t: stats.expectedTargets }) : t("bundle.waitingPeer", { n: stats.expectedTotal });
        showProg = true; barCls = "indet"; width = "";
      } else {
        statusTxt = t("bundle.waitingIn", { n: stats.pendingInSlots || stats.expectedTotal });
        cls = "warn";
      }
    } else if (stats.status === "transferring") {
      const base = bundle.outgoing ? t("bundle.sending", { pct: stats.pct }) : t("bundle.receiving", { pct: stats.pct });
      const spd = stats.speedBps > 0 ? ` · ${fmtBytes(stats.speedBps)}/s` : "";
      statusTxt = bundle.outgoing && bundle.is_group
        ? `${base} · ${formatGroupDelivered(stats.deliveredPeers, stats.expectedTargets, 0)}${spd}`
        : `${base}${spd}`;
      showProg = true;
    } else if (stats.status === "completed") {
      if (bundle.outgoing && bundle.is_group) {
        statusTxt = formatGroupDelivered(stats.deliveredPeers, stats.expectedTargets, 0);
        cls = "ok";
      } else if (stats.completedSlots === stats.expectedTotal) {
        statusTxt = bundle.outgoing ? t("bundle.sentAll", { c: stats.completedSlots, t: stats.expectedTotal }) : t("bundle.receivedAll", { c: stats.completedSlots, t: stats.expectedTotal });
        cls = "ok";
      } else {
        statusTxt = bundle.outgoing ? t("bundle.partialSent", { c: stats.completedSlots, t: stats.expectedTotal }) : t("bundle.partialReceived", { c: stats.completedSlots, t: stats.expectedTotal });
        cls = "warn";
      }
      showProg = true; barCls = "done"; width = `${stats.completedSlots === stats.expectedTotal ? 100 : stats.pct}%`;
    } else if (stats.status === "declined") {
      statusTxt = bundle.outgoing ? t("bundle.declinedPeer") : t("bundle.declinedAll"); cls = "err";
    } else if (stats.status === "cancelled") {
      statusTxt = t("bundle.cancelledAll"); cls = "err";
    } else {
      statusTxt = t("bundle.failedAll"); cls = "err"; showProg = true; barCls = "err";
    }
    return { statusTxt, cls, showProg, barCls, width };
  }

  function bundleCardHtml(bundle) {
    const stats = computeBundleStats(bundle);
    const st = buildBundleStatusText(bundle, stats);
    const title = formatBundleTitle(stats);
    const preview = stats.slotStats.slice(0, 3);
    const rem = Math.max(0, stats.expectedTotal - preview.length);
    const rows = preview.map((ss) => {
      const b = badgeInfo(ss.slot.file_name, ss.slot.is_dir);
      const mediaKind = mediaPreviewKind(ss.slot.file_name, ss.slot.is_dir);
      const canMedia = Boolean(mediaKind && ss.savePath && (bundle.outgoing || ss.status === "completed"));
      const lead = canMedia
        ? mediaThumbPlaceholder("m-bundle-media", ss.savePath, mediaKind, ss.slot.file_name)
        : `<span class="m-bundle-dot" style="background:${b.color}"></span>`;
      return `<div class="m-bundle-prev-row">${lead}<span class="m-bundle-prev-name">${esc(ss.slot.file_name)}</span><span class="m-bundle-prev-size">${esc(fmtBytes(ss.slot.file_size))}</span></div>`;
    }).join("");
    const more = rem > 0 ? `<div class="m-bundle-more">${esc(t("bundle.moreFiles", { n: rem }))}</div>` : "";
    let btns = "";
    if (stats.actSig === "accept-all,decline-all") {
      btns = `<button class="m-btn m-btn-ghost m-btn-sm" data-act="decline-all">${esc(t("bundle.declineAll"))}</button><button class="m-btn m-btn-primary m-btn-sm" data-act="accept-all">${esc(t("bundle.acceptAll"))}</button>`;
    } else if (stats.actSig === "cancel-all") {
      btns = `<button class="m-btn m-btn-danger m-btn-sm" data-act="cancel-all">${esc(t("bundle.cancelAll"))}</button>`;
    } else if (stats.actSig === "open-dir,open-detail") {
      btns = `<button class="m-btn m-btn-ghost m-btn-sm" data-act="open-dir">${esc(t("bundle.openDir"))}</button><button class="m-btn m-btn-primary m-btn-sm" data-act="open-detail">${esc(t("bundle.viewDetails"))}</button>`;
    } else {
      btns = `<button class="m-btn m-btn-ghost m-btn-sm" data-act="open-detail">${esc(t("bundle.viewDetails"))}</button>`;
    }
    return {
      stats,
      pendingIn: !bundle.outgoing && stats.pendingInSlots > 0,
      html: `
        <div class="m-file-head">
          <div class="m-bundle-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
            <span class="m-bundle-count">${stats.expectedTotal}</span>
          </div>
          <div class="m-file-info">
            <div class="m-file-name">${esc(title)}</div>
            <div class="m-file-size">${esc(fmtBytes(stats.totalSize))} · ${esc(t("bundle.clickHint"))}</div>
          </div>
          <span class="m-chevron">›</span>
        </div>
        <div class="m-bundle-prev">${rows}${more}</div>
        ${st.showProg ? `<div class="m-prog"><div class="m-prog-bar ${st.barCls}" ${st.width ? `style="width:${st.width}"` : ""}></div></div>` : ""}
        <div class="m-file-foot">
          <span class="m-file-status ${st.cls}">${esc(st.statusTxt)}</span>
          <div class="m-file-btns">${btns}</div>
        </div>
      `,
    };
  }

  function fileCardHtml(item) {
    const b = badgeInfo(item.file_name, item.is_dir);
    const pct = item.isGroupAgg
      ? (item.agg_total_size > 0 ? Math.min(100, Math.round((item.agg_transferred / item.agg_total_size) * 100)) : item.status === "completed" ? 100 : 0)
      : (item.file_size > 0 ? Math.min(100, Math.round((item.transferred / item.file_size) * 100)) : item.status === "completed" ? 100 : 0);
    let statusTxt = "", cls = "", showProg = false, barCls = "", width = `${pct}%`;
    if (item.status === "pending") {
      if (item.outgoing) {
        statusTxt = item.isGroupAgg ? `${t("file.statusWaitingPeerShort")} (${item.delivered_count || 0}/${item.total_count || 1})` : t("file.statusWaitingPeerShort");
        showProg = true; barCls = "indet"; width = "";
      } else { statusTxt = item.is_dir ? t("file.statusWaitingFolder") : t("file.statusWaiting"); cls = "warn"; }
    } else if (item.status === "transferring") {
      const stateLabel = item.outgoing ? t("file.statusSending") : t("file.statusReceiving");
      const spd = item.speed_bps > 0 ? ` · ${fmtBytes(item.speed_bps)}/s` : "";
      statusTxt = item.isGroupAgg
        ? `${t("file.progress", { state: stateLabel, pct })} · ${formatGroupDelivered(item.delivered_count, item.total_count, 0)}${spd}`
        : `${t("file.progress", { state: stateLabel, pct })}${spd}`;
      showProg = true;
    } else if (item.status === "completed") {
      statusTxt = item.isGroupAgg ? formatGroupDelivered(item.delivered_count, item.total_count, 0) : (item.outgoing ? t("file.statusSent") : t("file.statusSaved"));
      cls = "ok"; showProg = true; barCls = "done"; width = "100%";
    } else if (item.status === "declined") {
      statusTxt = item.outgoing ? t("file.statusDeclinedPeer") : t("file.statusDeclined"); cls = "err";
    } else if (item.status === "cancelled") {
      statusTxt = item.error || t("file.statusCancelled"); cls = "err";
    } else if (item.status === "failed") {
      statusTxt = item.error || t("file.statusFailed"); cls = "err"; showProg = true; barCls = "err";
    }
    let btns = "";
    if (item.status === "pending" && !item.outgoing) {
      btns = `<button class="m-btn m-btn-ghost m-btn-sm" data-act="decline">${esc(t("file.decline"))}</button><button class="m-btn m-btn-primary m-btn-sm" data-act="accept">${esc(t("file.accept"))}</button>`;
    } else if (item.status === "pending" || item.status === "transferring") {
      btns = `<button class="m-btn m-btn-danger m-btn-sm" data-act="cancel">${esc(t("file.cancel"))}</button>`;
    } else if (item.status === "completed" && item.save_path) {
      btns = `<button class="m-btn m-btn-ghost m-btn-sm" data-act="reveal">${esc(t("file.location"))}</button><button class="m-btn m-btn-primary m-btn-sm" data-act="open">${esc(item.is_dir ? t("file.view") : t("file.openShort"))}</button>`;
    }
    const sizeLine = item.is_dir
      ? `${t("file.filesCount", { n: item.file_count ?? 0 })} · ${!item.isGroupAgg && item.status === "transferring" ? fmtBytes(item.transferred) + " / " : ""}${fmtBytes(item.file_size)}`
      : `${!item.isGroupAgg && item.status === "transferring" ? fmtBytes(item.transferred) + " / " : ""}${fmtBytes(item.file_size)}`;
    const icon = b.isDir
      ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>`
      : esc(b.label);
    const mediaKind = mediaPreviewKind(item.file_name, item.is_dir);
    const showMedia = Boolean(mediaKind && item.save_path && (item.status === "completed" || item.outgoing));
    const mediaHtml = showMedia ? mediaThumbPlaceholder("m-file-media", item.save_path, mediaKind, item.file_name) : "";
    return {
      pendingIn: !item.outgoing && item.status === "pending",
      html: `
        ${mediaHtml}
        <div class="m-file-head">
          <div class="m-file-badge" style="background:${b.color}">${icon}</div>
          <div class="m-file-info">
            <div class="m-file-name">${esc(item.file_name)}</div>
            <div class="m-file-size">${esc(sizeLine)}</div>
          </div>
        </div>
        ${showProg ? `<div class="m-prog"><div class="m-prog-bar ${barCls}" ${width ? `style="width:${width}"` : ""}></div></div>` : ""}
        <div class="m-file-foot">
          <span class="m-file-status ${cls}">${esc(statusTxt)}</span>
          <div class="m-file-btns">${btns}</div>
        </div>
      `,
    };
  }

  function createNode(item, roomId) {
    const row = document.createElement("div");
    row.className = `m-msg ${item.outgoing ? "out" : ""}`;
    const isGrp = isGroupRoom(roomId);
    const showSender = isGrp && !item.outgoing;
    const senderText = item.from_name || t("common.device");
    if (item.kind === "chat") {
      let meta = "";
      if (item.outgoing) {
        if (item.status === "failed") meta = `<span class="err">${esc(item.error || t("msg.failedShort"))}</span>`;
        else if (isGrp && item.delivered_count !== undefined && item.delivered_count !== null) meta = `<span>${esc(formatGroupDelivered(item.delivered_count, item.total_count, item.offline_count))}</span>`;
        else meta = `<span>${esc(item.error || t("msg.delivered"))}</span>`;
      }
      row.innerHTML = `${showSender ? `<div class="m-sender">${esc(senderText)}</div>` : ""}<div class="m-bubble">${esc(item.text)}</div><div class="m-meta"><span>${fmtTime(item.timestamp)}</span>${meta}</div>`;
    } else if (item.kind === "bundle") {
      const built = bundleCardHtml(item);
      row.innerHTML = `${showSender ? `<div class="m-sender">${esc(senderText)}</div>` : ""}<div class="m-file-card m-bundle-card ${built.pendingIn ? "pending-in" : ""}" data-bid="${esc(item.batch_id)}" data-st="${esc(built.stats.status)}" data-sig="${esc(built.stats.actSig)}" data-sc="${built.stats.slotStats.length}">${built.html}</div><div class="m-meta"><span>${fmtTime(item.timestamp)}</span></div>`;
      row.querySelector(".m-bundle-card").addEventListener("click", (e) => onBundleClick(e, item.batch_id, roomId));
      bindMobileCardLongPress(row.querySelector(".m-bundle-card"), roomId);
      hydrateMediaPreviews(row);
    } else {
      const built = fileCardHtml(item);
      row.innerHTML = `${showSender ? `<div class="m-sender">${esc(senderText)}</div>` : ""}<div class="m-file-card ${built.pendingIn ? "pending-in" : ""}" data-tid="${esc(item.id)}" data-st="${esc(item.status)}">${built.html}</div><div class="m-meta"><span>${fmtTime(item.timestamp)}</span></div>`;
      row.querySelector(".m-file-card").addEventListener("click", (e) => onFileAction(e, item.id, roomId));
      bindMobileCardLongPress(row.querySelector(".m-file-card"), roomId);
      hydrateMediaPreviews(row);
    }
    return row;
  }

  async function onBundleClick(e, batchId, roomId) {
    const mediaEl = e.target.closest(".m-media-thumb");
    if (mediaEl) {
      e.stopPropagation();
      openMobileMediaViewer(mediaEl.dataset.mediaPath, mediaEl.dataset.mediaKind, mediaEl.dataset.mediaName);
      return;
    }
    const btn = e.target.closest("[data-act]");
    if (!btn) { openBundleModal(roomId, batchId); return; }
    e.stopPropagation();
    const act = btn.dataset.act;
    try {
      if (act === "accept-all") { btn.disabled = true; await callNative("respond_batch_offer", { batch_id: batchId, accept: true }); }
      else if (act === "decline-all") { btn.disabled = true; await callNative("respond_batch_offer", { batch_id: batchId, accept: false }); }
      else if (act === "cancel-all") { btn.disabled = true; await callNative("cancel_batch", { batch_id: batchId }); }
      else if (act === "open-dir") { await callNative("open_save_dir"); }
      else if (act === "open-detail") { openBundleModal(roomId, batchId); }
    } catch (err) { toast(String(err), "error"); }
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
    const bundle = room && room.idx.get(`batch:${batchId}`);
    if (!bundle) { closeBundleModal(); return; }
    const stats = computeBundleStats(bundle);
    el.bundleModalTitle.textContent = formatBundleTitle(stats);
    const parts = [t("bundle.itemCount", { n: stats.expectedTotal, size: fmtBytes(stats.totalSize) })];
    if (bundle.outgoing && bundle.is_group) parts.push(formatGroupDelivered(stats.deliveredPeers, stats.expectedTargets, 0));
    el.bundleModalSub.textContent = parts.join(" · ");

    const bulk = [];
    if (!bundle.outgoing && stats.pendingInSlots > 0) {
      bulk.push(`<button class="m-btn m-btn-primary m-btn-sm" data-bulk="accept-all">${esc(t("bundle.acceptAllLong"))}</button>`);
      bulk.push(`<button class="m-btn m-btn-ghost m-btn-sm" data-bulk="decline-all">${esc(t("bundle.declineAll"))}</button>`);
    } else if (stats.pendingOutSlots > 0 || stats.transferringSlots > 0) {
      bulk.push(`<button class="m-btn m-btn-danger m-btn-sm" data-bulk="cancel-all">${esc(t("bundle.cancelAll"))}</button>`);
    }
    if (!bundle.outgoing && stats.completedSlots > 0) {
      bulk.push(`<button class="m-btn m-btn-ghost m-btn-sm" data-bulk="open-dir">${esc(t("bundle.openDir"))}</button>`);
    }
    el.bundleModalActions.innerHTML = bulk.join("");
    el.bundleModalActions.classList.toggle("hidden", bulk.length === 0);

    el.bundleModalList.innerHTML = stats.slotStats.map((ss) => {
      const b = badgeInfo(ss.slot.file_name, ss.slot.is_dir);
      const icon = b.isDir ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>` : esc(b.label);
      let stTxt = "", stCls = "";
      if (ss.status === "pending") { stTxt = bundle.outgoing ? t("bundle.itemWaitingPeer") : t("bundle.itemWaiting"); stCls = bundle.outgoing ? "" : "warn"; }
      else if (ss.status === "transferring") stTxt = bundle.outgoing ? t("bundle.itemSending", { pct: ss.pct }) : t("bundle.itemReceiving", { pct: ss.pct });
      else if (ss.status === "completed") { stTxt = bundle.outgoing && bundle.is_group ? formatGroupDelivered(ss.completed, ss.totalTargets, 0) : (bundle.outgoing ? t("bundle.itemSent") : t("bundle.itemReceived")); stCls = "ok"; }
      else if (ss.status === "declined") { stTxt = bundle.outgoing ? t("bundle.itemDeclinedPeer") : t("bundle.itemDeclined"); stCls = "err"; }
      else if (ss.status === "cancelled") { stTxt = t("bundle.itemCancelled"); stCls = "err"; }
      else { stTxt = t("bundle.itemFailed"); stCls = "err"; }
      const sizeStr = ss.slot.is_dir ? `${t("file.filesCount", { n: ss.slot.file_count ?? 0 })} · ${fmtBytes(ss.slot.file_size)}` : fmtBytes(ss.slot.file_size);
      let btns = "";
      if (!bundle.outgoing && ss.pending > 0) {
        btns = `<button class="m-btn m-btn-ghost m-btn-sm" data-slot="${ss.slot.index}" data-sact="decline">${esc(t("file.decline"))}</button><button class="m-btn m-btn-primary m-btn-sm" data-slot="${ss.slot.index}" data-sact="accept">${esc(t("file.accept"))}</button>`;
      } else if (ss.isActive) {
        btns = `<button class="m-btn m-btn-danger m-btn-sm" data-slot="${ss.slot.index}" data-sact="cancel">${esc(t("file.cancel"))}</button>`;
      } else if (ss.savePath && (ss.status === "completed" || bundle.outgoing)) {
        btns = `<button class="m-btn m-btn-ghost m-btn-sm" data-slot="${ss.slot.index}" data-sact="reveal">${esc(t("file.location"))}</button><button class="m-btn m-btn-primary m-btn-sm" data-slot="${ss.slot.index}" data-sact="open">${esc(ss.slot.is_dir ? t("file.view") : t("file.openShort"))}</button>`;
      }
      return `<div class="m-bundle-row"><div class="m-file-badge m-bundle-row-badge" style="background:${b.color}">${icon}</div><div class="m-bundle-row-meta"><div class="m-bundle-row-name">${esc(ss.slot.file_name)}</div><div class="m-bundle-row-sub"><span>${esc(sizeStr)}</span><span class="m-file-status ${stCls}">${esc(stTxt)}</span></div></div><div class="m-bundle-row-btns">${btns}</div></div>`;
    }).join("");
  }

  async function onFileAction(e, tid, roomId) {
    const mediaEl = e.target.closest(".m-media-thumb");
    if (mediaEl) {
      e.stopPropagation();
      openMobileMediaViewer(mediaEl.dataset.mediaPath, mediaEl.dataset.mediaKind, mediaEl.dataset.mediaName);
      return;
    }
    const btn = e.target.closest("[data-act]");
    if (!btn) return;
    const act = btn.dataset.act;
    const r = state.rooms.get(roomId);
    const it = r && r.idx.get(tid);
    try {
      if (act === "accept") { btn.disabled = true; await callNative("respond_file_offer", { transfer_id: tid, accept: true }); }
      else if (act === "decline") { btn.disabled = true; await callNative("respond_file_offer", { transfer_id: tid, accept: false }); }
      else if (act === "cancel") {
        btn.disabled = true;
        if (it && it.isGroupAgg && it.batch_id) await callNative("cancel_batch", { batch_id: it.batch_id });
        else await callNative("cancel_transfer", { transfer_id: tid });
      }
      else if (act === "open" && it && it.save_path) { await callNative("open_file", { path: it.save_path }); }
      else if (act === "reveal" && it && it.save_path) { await callNative("reveal_in_folder", { path: it.save_path }); }
    } catch (err) {
      toast(String(err), "error");
    }
  }

  // ---------- 文件卡片长按功能栏（分享给在线用户） ----------
  let cardLongPressSuppressUntil = 0;

  function mobileCardShareCtx(roomId, card) {
    const room = state.rooms.get(roomId);
    if (!room || !card) return null;
    if (card.dataset && card.dataset.bid) {
      const bundle = room.idx.get(`batch:${card.dataset.bid}`);
      if (!bundle) return null;
      const paths = [];
      for (const slot of bundle.slots.values()) {
        if (slot.save_path && !paths.includes(slot.save_path)) paths.push(slot.save_path);
      }
      if (!paths.length) return null;
      return { roomId, paths, label: t("shareFile.filesSummary", { n: paths.length }) };
    }
    const tid = card.dataset ? card.dataset.tid : "";
    if (!tid) return null;
    const item = room.idx.get(tid);
    if (!item || !item.save_path) return null;
    if (!(item.status === "completed" || item.outgoing)) return null;
    return { roomId, paths: [item.save_path], label: item.file_name || t("shareFile.filesSummary", { n: 1 }) };
  }

  let lastMobileCardActionOpenAt = 0;

  function openMobileCardActions(roomId, card) {
    const now = Date.now();
    if (now - lastMobileCardActionOpenAt < 650) return;
    const ctx = mobileCardShareCtx(roomId, card);
    if (!ctx) {
      toast(t("shareFile.noFile"), "info", 1800);
      return;
    }
    lastMobileCardActionOpenAt = now;
    const overlay = document.createElement("div");
    overlay.className = "m-dlg-overlay";
    overlay.style.zIndex = "220";
    const sheet = document.createElement("div");
    sheet.className = "m-dlg";
    sheet.style.maxWidth = "360px";
    const head = document.createElement("div");
    head.style.cssText = "font-size:13px;font-weight:600;color:var(--text,#111);margin-bottom:10px;word-break:break-all;";
    head.textContent = ctx.label || "";
    sheet.appendChild(head);

    let modal = null;
    const closeModal = () => { if (modal) modal.close(); };

    const shareBtn = document.createElement("button");
    shareBtn.type = "button";
    shareBtn.style.cssText =
      "width:100%;display:flex;align-items:center;gap:10px;padding:14px 12px;border:none;border-radius:12px;" +
      "background:var(--surface-2,#f1f5f9);color:var(--text,#111);font-size:15px;font-weight:600;text-align:left;";
    shareBtn.innerHTML = `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color:var(--primary,#2563eb);flex-shrink:0;"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg><span></span>`;
    shareBtn.querySelector("span").textContent = t("cardAction.share");
    shareBtn.addEventListener("click", () => {
      closeModal();
      openMobileSharePeersSheet(ctx);
    });
    sheet.appendChild(shareBtn);

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.style.cssText =
      "width:100%;margin-top:10px;padding:13px 12px;border:1px solid var(--border,#e2e8f0);border-radius:12px;background:transparent;color:var(--text-2,#475569);font-size:14px;";
    cancelBtn.textContent = t("cardAction.cancel");
    cancelBtn.addEventListener("click", closeModal);
    sheet.appendChild(cancelBtn);

    overlay.addEventListener("click", (e) => { if (e.target === overlay) closeModal(); });
    overlay.appendChild(sheet);
    modal = showMobileModal(overlay);
  }

  function openMobileSharePeersSheet(ctx) {
    const overlay = document.createElement("div");
    overlay.className = "m-dlg-overlay";
    overlay.style.zIndex = "225";
    const sheet = document.createElement("div");
    sheet.className = "m-dlg m-dlg-col";
    sheet.style.maxWidth = "440px";

    let modal = null;
    const closeModal = () => { if (modal) modal.close(); };

    const title = document.createElement("div");
    title.style.cssText = "font-size:16px;font-weight:600;margin-bottom:4px;";
    title.textContent = t("shareFile.title");
    sheet.appendChild(title);

    const desc = document.createElement("div");
    desc.style.cssText = "font-size:12px;color:var(--text-3,#94a3b8);margin-bottom:4px;word-break:break-all;";
    desc.textContent = `${t("shareFile.desc")}${ctx.label ? " · " + ctx.label : ""}`;
    sheet.appendChild(desc);

    const list = document.createElement("div");
    list.style.cssText = "flex:1;overflow-y:auto;display:flex;flex-direction:column;gap:8px;padding:8px 0;min-height:60px;";
    sheet.appendChild(list);

    const peerInputs = () => Array.from(list.querySelectorAll('input[type="checkbox"]:not([data-all])'));

    const renderPeers = () => {
      const peers = Array.from(state.peers.values()).sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
      if (!peers.length) {
        list.innerHTML = `<div style="padding:22px 8px;text-align:center;color:var(--text-3,#94a3b8);font-size:13px;">${esc(t("shareFile.empty"))}</div>`;
        return;
      }
      const allRow = `<label class="m-share-row m-share-all-row">
          <input type="checkbox" data-all="1" style="width:18px;height:18px;flex-shrink:0;accent-color:var(--primary,#2563eb);" />
          <span class="m-share-meta">
            <span class="m-share-name">${esc(t("shareFile.allOnline", { n: peers.length }))}</span>
          </span>
        </label>`;
      const rows = peers.map((p) => {
        const sub = p.ip ? `${p.ip}:${p.tcp_port || ""}`.replace(/:$/, "") : "";
        return `<label class="m-share-row">
          <input type="checkbox" value="${esc(p.id)}" style="width:18px;height:18px;flex-shrink:0;accent-color:var(--primary,#2563eb);" />
          <span class="m-share-meta">
            <span class="m-share-name">${esc(p.name || "")}</span>
            ${sub ? `<span class="m-share-sub">${esc(sub)}</span>` : ""}
          </span>
        </label>`;
      }).join("");
      list.innerHTML = allRow + rows;
    };
    renderPeers();

    const errEl = document.createElement("div");
    errEl.style.cssText = "font-size:12px;color:#dc2626;margin:2px 0 8px;min-height:0;";
    sheet.appendChild(errEl);

    const row = document.createElement("div");
    row.style.cssText = "display:flex;gap:10px;margin-top:4px;";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.style.cssText =
      "flex:1;padding:12px;border:1px solid var(--border,#e2e8f0);border-radius:12px;background:transparent;color:var(--text-2,#475569);font-size:14px;";
    cancel.textContent = t("cardAction.cancel");
    cancel.addEventListener("click", closeModal);

    const send = document.createElement("button");
    send.type = "button";
    send.disabled = true;
    send.style.cssText =
      "flex:1.6;padding:12px;border:none;border-radius:12px;background:var(--primary,#2563eb);color:#fff;font-size:14px;font-weight:600;opacity:.5;";
    send.textContent = t("shareFile.send");
    send.addEventListener("click", async () => {
      if (send.disabled) return;
      const selected = peerInputs().filter((c) => c.checked).map((c) => c.value);
      if (!selected.length) return;
      send.disabled = true;
      send.style.opacity = ".7";
      send.textContent = t("shareFile.sending");
      errEl.textContent = "";
      let okCount = 0;
      let lastErr = "";
      for (const peerId of selected) {
        try {
          const created = await callNative("send_card_files", { room_id: peerId, paths: ctx.paths });
          for (const tr of created || []) upsertTransfer(peerId, tr);
          if (created && created.length) okCount += 1;
        } catch (e) {
          lastErr = String(e || "");
        }
      }
      send.disabled = false;
      send.style.opacity = "1";
      send.textContent = t("shareFile.send");
      if (okCount > 0) {
        closeModal();
        toast(t("shareFile.sent", { n: okCount }), "success", 2200);
      } else {
        const msg = lastErr || t("shareFile.noFile");
        errEl.textContent = t("shareFile.failed", { err: msg });
        toast(t("shareFile.failed", { err: msg }), "error", 3000);
      }
    });

    const syncSendState = () => {
      const n = peerInputs().filter((c) => c.checked).length;
      send.disabled = n === 0;
      send.style.opacity = n === 0 ? ".5" : "1";
    };

    list.addEventListener("change", (e) => {
      const target = e.target;
      if (!target || target.type !== "checkbox") return;
      const inputs = peerInputs();
      const allInput = list.querySelector('input[data-all]');
      if (target.dataset && target.dataset.all) {
        inputs.forEach((c) => { c.checked = target.checked; });
      } else if (allInput) {
        allInput.checked = inputs.length > 0 && inputs.every((c) => c.checked);
      }
      syncSendState();
    });

    row.appendChild(cancel);
    row.appendChild(send);
    sheet.appendChild(row);

    overlay.addEventListener("click", (e) => { if (e.target === overlay) closeModal(); });
    overlay.appendChild(sheet);
    modal = showMobileModal(overlay);
  }

  function bindMobileCardLongPress(cardEl, roomId) {
    if (!cardEl) return;
    let timer = null;
    let startX = 0;
    let startY = 0;
    let fired = false;
    const clear = () => {
      if (timer) { clearTimeout(timer); timer = null; }
    };
    cardEl.addEventListener("touchstart", (e) => {
      if (e.touches.length !== 1) { clear(); return; }
      const t = e.touches[0];
      startX = t.clientX;
      startY = t.clientY;
      fired = false;
      clear();
      timer = setTimeout(() => {
        timer = null;
        fired = true;
        cardLongPressSuppressUntil = Date.now() + 800;
        try { if (navigator.vibrate) navigator.vibrate(15); } catch (_) {}
        openMobileCardActions(roomId, cardEl);
      }, 480);
    }, { passive: true });
    cardEl.addEventListener("touchmove", (e) => {
      if (!timer) return;
      const t = e.touches[0];
      if (Math.abs(t.clientX - startX) > 10 || Math.abs(t.clientY - startY) > 10) clear();
    }, { passive: true });
    cardEl.addEventListener("touchend", (e) => {
      const wasFired = fired;
      clear();
      fired = false;
      if (wasFired) e.preventDefault();
    }, { passive: false });
    cardEl.addEventListener("touchcancel", () => { fired = false; clear(); });
    cardEl.addEventListener("click", (e) => {
      if (Date.now() < cardLongPressSuppressUntil) {
        e.stopPropagation();
        e.preventDefault();
      }
    }, true);
    cardEl.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      if (Date.now() < cardLongPressSuppressUntil) return;
      openMobileCardActions(roomId, cardEl);
    });
  }

  function renderMessages(scrollBottom = false) {
    const r = ensureRoom(state.activeId);
    el.messages.innerHTML = "";
    if (!r.items.length) {
      el.messages.innerHTML = `<div class="m-msg-empty">${esc(t("chat.emptyLine1"))}<br/>${esc(t("chat.emptyLine2Mobile"))}</div>`;
      return;
    }
    const frag = document.createDocumentFragment();
    for (const it of r.items) frag.appendChild(createNode(it, state.activeId));
    el.messages.appendChild(frag);
    if (scrollBottom) el.messages.scrollTop = el.messages.scrollHeight;
  }

  function syncGroupAggItem(item) {
    const trs = Array.from(item.peerTransfers.values());
    const total = Math.max(Number(item.target_count) || 1, trs.length);
    let completed = 0, pending = 0, transferring = 0, declined = 0, cancelled = 0, failed = 0;
    let sumTransferred = 0, speedBps = 0;
    const singleSize = Number(item.file_size) || 0;
    for (const tr of trs) {
      if (tr.save_path && !item.save_path) item.save_path = tr.save_path;
      if (tr.status === "completed") { completed += 1; sumTransferred += singleSize; }
      else if (tr.status === "transferring") { transferring += 1; sumTransferred += Math.min(singleSize, Number(tr.transferred) || 0); speedBps += Number(tr.speed_bps) || 0; }
      else if (tr.status === "pending") pending += 1;
      else if (tr.status === "declined") declined += 1;
      else if (tr.status === "cancelled") cancelled += 1;
      else failed += 1;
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
      const r = ensureRoom(roomId);
      const key = `batch:${tr.batch_id}`;
      let bundle = r.idx.get(key);
      const active = state.activeId === roomId;
      const isNew = !bundle;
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
        r.items.push(bundle);
        r.idx.set(key, bundle);
        touchRoomActivity(roomId);
        if (!active && !bundle.outgoing) r.unread += 1;
      } else {
        bundle.batch_total = Math.max(bundle.batch_total, batchTotal);
        bundle.target_count = Math.max(bundle.target_count, Number(tr.target_count) || 1);
      }
      const slotIdx = (tr.batch_index !== undefined && tr.batch_index !== null) ? Number(tr.batch_index) : bundle.slots.size;
      let slot = bundle.slots.get(slotIdx);
      let changed = isNew;
      if (!slot) {
        slot = { index: slotIdx, file_name: tr.file_name, file_size: Number(tr.file_size) || 0, is_dir: !!tr.is_dir, file_count: tr.file_count ?? null, save_path: tr.save_path || null, transfers: new Map() };
        bundle.slots.set(slotIdx, slot);
        changed = true;
      }
      const prevTr = slot.transfers.get(tr.id);
      if (prevTr) {
        const oldR = STATUS_RANK[prevTr.status] || 0;
        const newR = STATUS_RANK[tr.status] || 0;
        if (newR < oldR) return;
        if (newR === oldR && tr.status === "transferring" && (Number(tr.transferred) || 0) < (Number(prevTr.transferred) || 0)) return;
        if (prevTr.status !== tr.status) changed = true;
        slot.transfers.set(tr.id, { ...prevTr, ...tr });
      } else {
        slot.transfers.set(tr.id, { ...tr });
        changed = true;
      }
      if (tr.save_path && (tr.status === "completed" || !slot.save_path)) slot.save_path = tr.save_path;

      if (active) {
        if (isNew) {
          el.messages.querySelector(".m-msg-empty")?.remove();
          el.messages.appendChild(createNode(bundle, roomId));
          el.messages.scrollTop = el.messages.scrollHeight;
        } else {
          const card = el.messages.querySelector(`.m-bundle-card[data-bid="${CSS.escape(bundle.batch_id)}"]`);
          if (card) {
            const stats = computeBundleStats(bundle);
            if (card.dataset.st === "transferring" && stats.status === "transferring" && card.dataset.sig === stats.actSig && card.dataset.sc === String(stats.slotStats.length)) {
              const st = buildBundleStatusText(bundle, stats);
              const bar = card.querySelector(".m-prog-bar");
              const stEl = card.querySelector(".m-file-status");
              if (bar) bar.style.width = `${stats.pct}%`;
              if (stEl) stEl.textContent = st.statusTxt;
            } else {
              const built = bundleCardHtml(bundle);
              card.className = `m-file-card m-bundle-card ${built.pendingIn ? "pending-in" : ""}`;
              card.dataset.st = built.stats.status;
              card.dataset.sig = built.stats.actSig;
              card.dataset.sc = String(built.stats.slotStats.length);
              card.innerHTML = built.html;
              hydrateMediaPreviews(card);
            }
          }
        }
      }
      if (state.openBundleModal && state.openBundleModal.roomId === roomId && state.openBundleModal.batchId === tr.batch_id) {
        renderBundleModal();
      }
      if (changed) renderPeers();
      return;
    }

    if (tr.outgoing && tr.is_group && tr.batch_id) {
      const r = ensureRoom(roomId);
      const key = `batch:${tr.batch_id}`;
      let item = r.idx.get(key);
      const active = state.activeId === roomId;
      const isNew = !item;
      if (!item) {
        item = { ...tr, kind: "file", isGroupAgg: true, id: key, batch_id: tr.batch_id, target_count: Number(tr.target_count) || 1, peerTransfers: new Map() };
        r.items.push(item);
        r.idx.set(key, item);
        touchRoomActivity(roomId);
      } else {
        item.target_count = Math.max(item.target_count, Number(tr.target_count) || 1);
      }
      const prevTr = item.peerTransfers.get(tr.id);
      if (prevTr) {
        const oldR = STATUS_RANK[prevTr.status] || 0;
        const newR = STATUS_RANK[tr.status] || 0;
        if (newR < oldR) return;
        if (newR === oldR && tr.status === "transferring" && (Number(tr.transferred) || 0) < (Number(prevTr.transferred) || 0)) return;
        item.peerTransfers.set(tr.id, { ...prevTr, ...tr });
      } else {
        item.peerTransfers.set(tr.id, { ...tr });
      }
      const prevSt = item.status;
      const prevDeliv = item.delivered_count;
      syncGroupAggItem(item);
      if (active) {
        if (isNew) {
          el.messages.querySelector(".m-msg-empty")?.remove();
          el.messages.appendChild(createNode(item, roomId));
          el.messages.scrollTop = el.messages.scrollHeight;
        } else {
          const card = el.messages.querySelector(`.m-file-card[data-tid="${CSS.escape(item.id)}"]`);
          if (card) {
            const built = fileCardHtml(item);
            card.className = `m-file-card ${built.pendingIn ? "pending-in" : ""}`;
            card.dataset.st = item.status;
            card.innerHTML = built.html;
            hydrateMediaPreviews(card);
          }
        }
      }
      if (isNew || prevSt !== item.status || prevDeliv !== item.delivered_count) renderPeers();
      return;
    }

    upsertItem(roomId, { kind: "file", ...tr });
  }

  function upsertItem(roomId, item) {
    const r = ensureRoom(roomId);
    const existing = r.idx.get(item.id);
    const active = state.activeId === roomId;
    if (existing) {
      if (item.kind === "file") {
        const oldR = STATUS_RANK[existing.status] || 0;
        const newR = STATUS_RANK[item.status] || 0;
        if (newR < oldR) return;
        if (newR === oldR && item.status === "transferring" && item.transferred < existing.transferred) return;
      }
      const changedSt = existing.status !== item.status;
      Object.assign(existing, item);
      if (active && item.kind === "file") {
        const card = el.messages.querySelector(`.m-file-card[data-tid="${CSS.escape(item.id)}"]`);
        if (card) {
          const built = fileCardHtml(existing);
          card.className = `m-file-card ${built.pendingIn ? "pending-in" : ""}`;
          card.dataset.st = existing.status;
          card.innerHTML = built.html;
          hydrateMediaPreviews(card);
        }
      }
      if (changedSt) renderPeers();
      return;
    }
    r.items.push(item);
    r.idx.set(item.id, item);
    touchRoomActivity(roomId);
    if (!active && !item.outgoing) r.unread += 1;
    if (active) {
      el.messages.querySelector(".m-msg-empty")?.remove();
      el.messages.appendChild(createNode(item, roomId));
      el.messages.scrollTop = el.messages.scrollHeight;
    }
    renderPeers();
  }

  // Switch NIC
  async function handleNicChange(val) {
    const next = val || "";
    const cur = state.self?.selected_nic || "";
    if (next === cur) {
      el.nicModal.classList.add("hidden");
      return;
    }
    el.btnOpenNicSheet.disabled = true;
    el.btnOpenNicSheetSettings.disabled = true;
    el.nicOptionList.querySelectorAll(".m-nic-item").forEach((b) => { b.disabled = true; });
    try {
      state.self = await callNative("select_interface", { ip: next || null });
      el.nicModal.classList.add("hidden");
      renderSelf();
      applyPeers(await callNative("get_peers"));
      toast(state.self.selected_nic ? t("nic.switched", { nic: state.self.selected_nic }) : t("nic.autoSwitched"), "success", 2000);
    } catch (e) {
      toast(String(e), "error");
      renderNicControls();
    } finally {
      el.btnOpenNicSheet.disabled = false;
      el.btnOpenNicSheetSettings.disabled = false;
      el.nicOptionList.querySelectorAll(".m-nic-item").forEach((b) => { b.disabled = false; });
    }
  }

  function applyPeers(list) {
    state.peers.clear();
    for (const p of list || []) {
      state.peers.set(p.id, p);
      state.knownPeers.set(p.id, p);
    }
    renderPeers();
    if (typeof shareSheetRefresh === "function") shareSheetRefresh();
  }

  function applyGroups(list) {
    state.groups.clear();
    for (const g of list || []) state.groups.set(g.id, g);
    renderPeers();
    if (typeof shareSheetRefresh === "function") shareSheetRefresh();
  }

  // Modals
  function openRenameModal() {
    el.renameErr.classList.add("hidden");
    el.inputRename.value = state.self ? state.self.name : "";
    el.renameModal.classList.remove("hidden");
    setTimeout(() => el.inputRename.focus(), 50);
  }

  function openAddPeerModal() {
    el.addPeerErr.classList.add("hidden");
    el.inputPeerIp.value = "";
    el.inputPeerPort.value = "45455";
    el.addPeerModal.classList.remove("hidden");
    setTimeout(() => el.inputPeerIp.focus(), 50);
  }

  function refreshGroupModalText() {
    const g = state.editingGroupId ? state.groups.get(state.editingGroupId) : null;
    el.groupModalTitle.textContent = g ? t("group.editTitle") : t("group.createTitle");
    el.btnConfirmGroup.textContent = g ? t("common.save") : t("group.createShort");
    el.btnLeaveGroup.textContent = t("group.leaveShort");
  }

  function openGroupModal(groupId = null) {
    state.editingGroupId = groupId;
    el.groupErr.classList.add("hidden");
    const myId = state.self?.id || "";
    const g = groupId ? state.groups.get(groupId) : null;
    refreshGroupModalText();
    el.inputGroupName.value = g ? g.name : "";
    el.btnLeaveGroup.classList.toggle("hidden", !g);
    const chosen = new Set(g ? (g.members || []).filter((m) => m !== myId) : []);
    const candidates = new Map();
    for (const p of state.peers.values()) candidates.set(p.id, { id: p.id, name: p.name, sub: p.ip });
    if (g) {
      for (const mid of g.members || []) {
        if (mid === myId || candidates.has(mid)) continue;
        candidates.set(mid, { id: mid, name: (g.member_names && g.member_names[mid]) || t("common.offlineDevice"), sub: t("group.memberOfflineShort") });
      }
    }
    const list = Array.from(candidates.values());
    el.groupMemberList.innerHTML = list.length
      ? list.map((m) => `<label class="m-member-opt"><input type="checkbox" value="${esc(m.id)}" ${chosen.has(m.id) ? "checked" : ""} /><span class="m-member-name">${esc(m.name)}</span><span class="m-member-sub">${esc(m.sub)}</span></label>`).join("")
      : `<div style="padding:18px;text-align:center;font-size:13px;color:var(--text-3)">${esc(t("group.memberEmptyShort"))}</div>`;
    el.groupModal.classList.remove("hidden");
  }

  // Handle native events
  window.__onBridgeEvent = (event, payloadStr) => {
    let payload = {};
    try { payload = JSON.parse(payloadStr); } catch {}
    if (event === "service-ready") {
      bootstrap();
    } else if (event === "peers-updated") {
      applyPeers(payload.list || []);
    } else if (event === "groups-updated") {
      applyGroups(payload.list || []);
    } else if (event === "chat-message") {
      if (payload.from_id && payload.from_name && !state.knownPeers.has(payload.from_id)) {
        state.knownPeers.set(payload.from_id, { id: payload.from_id, name: payload.from_name });
      }
      upsertItem(resolveRoomId(payload), { kind: "chat", ...payload });
    } else if (event === "transfer-update") {
      if (payload.from_id && payload.from_name && !payload.outgoing && !state.knownPeers.has(payload.from_id)) {
        state.knownPeers.set(payload.from_id, { id: payload.from_id, name: payload.from_name });
      }
      const rid = resolveRoomId(payload);
      const wasDone = state.received.some((x) => x.id === payload.id);
      upsertTransfer(rid, payload);
      if (!payload.outgoing && payload.status === "completed" && !wasDone) {
        state.received.push({ ...payload });
        renderReceived();
      }
    } else if (event === "transfers-created") {
      const rid = payload.roomId || state.activeId;
      for (const tr of payload.list || []) upsertTransfer(rid, tr);
    } else if (event === "open-room") {
      if (payload.roomId) openChat(payload.roomId);
    } else if (event === "toast") {
      toast(payload.msg || "", payload.kind || "info");
    } else if (event === "system-theme") {
      if (payload.theme === "dark" || payload.theme === "light") {
        systemTheme = payload.theme;
        if (themePref === "auto") applyTheme();
      }
    } else if (event === "share-incoming") {
      handleIncomingShare(payload);
    }
  };

  window.__handleAndroidBack = () => {
    if (closeMobileMediaViewer()) return true;
    if (closeActiveMobileModal()) return true;
    for (const m of [el.bundleModal, el.nicModal, el.groupModal, el.addPeerModal, el.renameModal]) {
      if (m && !m.classList.contains("hidden")) {
        if (m === el.bundleModal) closeBundleModal();
        else m.classList.add("hidden");
        return true;
      }
    }
    if (!el.attachDrawer.classList.contains("hidden")) { el.attachDrawer.classList.add("hidden"); return true; }
    if (!el.chatView.classList.contains("hidden")) { closeChat(); return true; }
    if (state.activeTab !== "tabDevices") { switchTab("tabDevices"); return true; }
    return false;
  };

  function switchTab(tabId) {
    state.activeTab = tabId;
    document.querySelectorAll(".tab-page").forEach((p) => p.classList.toggle("active", p.id === tabId));
    document.querySelectorAll(".m-tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === tabId));
    if (tabId === "tabFiles") renderReceived();
    if (tabId === "tabSettings") {
      selectSettingsTab(state.settingsTab);
      callNative("get_self_info").then((info) => { state.self = info; renderSelf(); }).catch(() => {});
    }
  }

  async function sendText() {
    const rid = state.activeId;
    const text = el.msgInput.value;
    if (!rid || !text.trim() || !canSendToActive()) return;
    el.msgInput.value = "";
    el.msgInput.style.height = "auto";
    try {
      const evt = await callNative("send_message", { peer_id: rid, text });
      upsertItem(rid, { kind: "chat", ...evt });
      if (evt.status === "failed") toast(evt.error || t("toast.sendFailed"), "error");
    } catch (e) {
      toast(String(e), "error");
      el.msgInput.value = text;
    }
  }

  async function bootstrap() {
    try {
      await initSystemTheme();
      state.self = await callNative("get_self_info");
      renderSelf();
      applyGroups(await callNative("get_groups"));
      applyPeers(await callNative("get_peers"));
      renderReceived();
      state.ready = true;
      setTimeout(() => { checkForUpdate(true).catch(() => {}); }, 3000);
    } catch (e) {
      setTimeout(bootstrap, 400);
    }
  }

  // ---------- 版本更新检查（GitHub Releases） ----------
  const GITHUB_REPO = "wangchenge6/LanDrop";
  const GITHUB_URL = `https://github.com/${GITHUB_REPO}`;
  const WEBSITE_URL = "https://landrop.wcg678.ccwu.cc";
  const GITHUB_RELEASES_PAGE = `${GITHUB_URL}/releases/latest`;
  const GITHUB_LATEST_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
  const GITHUB_RELEASES_API = `https://api.github.com/repos/${GITHUB_REPO}/releases?per_page=30`;

  function parseVersionParts(v) {
    return String(v || "0").trim().replace(/^v/i, "").split(/[.+\-]/).map((p) => parseInt(p, 10) || 0);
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

  function openUrl(url) {
    callNative("open_url", { url }).catch(() => {
      try { window.open(url, "_blank"); } catch (_) {}
    });
  }

  async function fetchGithubJson(url) {
    // 优先走原生请求：自动使用系统代理（Wi-Fi 代理 / 本地代理应用），失败回退直连
    try {
      const text = await callNative("http_get", { url });
      return JSON.parse(text);
    } catch (e) {
      console.warn("native http_get failed, fallback to web fetch:", e);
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

  let pendingUpdateTag = "";
  let updateInfo = null;   // { version, release, asset }

  function paintUpdateRow(desc, action, newTag) {
    const descEl = $("updateDesc");
    const actEl = $("updateAction");
    if (descEl) descEl.textContent = desc;
    if (actEl) actEl.textContent = action;
    pendingUpdateTag = newTag || "";
  }

  function setUpdateBadges(show) {
    const btnUpdate = $("btnUpdate");
    const dot = $("settingsUpdateDot");
    if (btnUpdate) btnUpdate.classList.toggle("hidden", !show);
    if (dot) dot.classList.toggle("hidden", !show);
    if (el.settingsAboutDot) el.settingsAboutDot.classList.toggle("hidden", !show);
    if (el.versionTag) el.versionTag.classList.toggle("has-update", show);
  }

  function pickApkAsset(release) {
    const assets = (release && release.assets) || [];
    const apks = assets.filter((a) => String(a.name || "").toLowerCase().endsWith(".apk"));
    if (!apks.length) return null;
    return (
      apks.find((a) => /arm64|universal|all/i.test(a.name)) || apks[0]
    );
  }

  async function checkForUpdate(silent) {
    const current = state.self?.version || "";
    if (!silent) paintUpdateRow(t("update.checking"), t("update.checking"), "");
    try {
      const release = await fetchLatestRelease();
      const tag = (release && (release.tag_name || release.name)) || "";
      const latest = String(tag).replace(/^v/i, "");
      if (latest && isNewerVersion(latest, current)) {
        updateInfo = { version: latest, release, asset: pickApkAsset(release) };
        paintUpdateRow(t("update.available", { ver: latest }), t("update.view"), latest);
        setUpdateBadges(true);
        if (!silent) openUpdateSheet();
      } else {
        updateInfo = null;
        paintUpdateRow(t("update.latest"), t("settings.checkUpdate"), "");
        setUpdateBadges(false);
        if (!silent) toast(t("toast.updateLatest"), "info", 2000);
      }
    } catch (err) {
      // 检查失败时“检查更新”按钮保留，方便重试；已发现的新版本信息也继续保留
      if (updateInfo && updateInfo.version) {
        paintUpdateRow(t("update.failed"), t("update.view"), updateInfo.version);
      } else {
        paintUpdateRow(t("update.failed"), t("settings.checkUpdate"), "");
      }
      if (!silent) toast(t("toast.updateFailed"), "error", 3200);
    }
  }

  function renderUpdateNotes(body) {
    const text = String(body || "").trim();
    if (!text) return t("update.noNotes");
    return text;
  }

  function openUpdateSheet() {
    if (!updateInfo) return;
    const current = state.self?.version || "";
    const overlay = document.createElement("div");
    overlay.className = "m-dlg-overlay";
    overlay.style.zIndex = "210";

    const sheet = document.createElement("div");
    sheet.className = "m-dlg";

    let modal = null;
    const closeModal = () => { if (modal) modal.close(); };

    const title = document.createElement("div");
    title.style.cssText = "font-size:16px;font-weight:600;margin-bottom:2px;";
    title.textContent = `v${current} → v${updateInfo.version}`;
    sheet.appendChild(title);

    const sub = document.createElement("div");
    sub.style.cssText = "font-size:12px;color:var(--text-3,#94a3b8);margin-bottom:10px;";
    sub.textContent = t("update.changelogTitle") || "更新内容";
    sheet.appendChild(sub);

    const notes = document.createElement("div");
    notes.style.cssText =
      "font-size:13px;line-height:1.7;color:var(--text-2,#475569);white-space:pre-wrap;word-break:break-word;" +
      "max-height:38vh;overflow-y:auto;background:var(--surface-2,#f8fafc);border-radius:12px;padding:10px 12px;margin-bottom:12px;";
    notes.textContent = renderUpdateNotes(updateInfo.release.body || updateInfo.release.name || "");
    sheet.appendChild(notes);

    const state_ = document.createElement("div");
    state_.style.cssText = "font-size:12px;color:var(--text-3,#94a3b8);margin-bottom:10px;min-height:16px;";
    sheet.appendChild(state_);

    const row = document.createElement("div");
    row.style.cssText = "display:flex;gap:10px;";

    const later = document.createElement("button");
    later.type = "button";
    later.style.cssText =
      "flex:1;padding:12px;border:1px solid var(--border,#e2e8f0);border-radius:12px;background:transparent;color:var(--text-2,#475569);font-size:14px;";
    later.textContent = t("update.later");
    later.addEventListener("click", () => closeModal());

    const now = document.createElement("button");
    now.type = "button";
    now.style.cssText =
      "flex:1.6;padding:12px;border:none;border-radius:12px;background:var(--primary,#2563eb);color:#fff;font-size:14px;font-weight:600;";
    now.textContent = t("update.now");
    now.addEventListener("click", async () => {
      if (!updateInfo.asset) {
        state_.textContent = t("update.noAsset");
        openUrl(GITHUB_RELEASES_PAGE);
        return;
      }
      now.disabled = true;
      now.style.opacity = "0.7";
      now.textContent = t("update.downloadingShort");
      state_.textContent = t("update.downloading");
      try {
        await callNative("install_update", {
          url: updateInfo.asset.browser_download_url,
          file_name: updateInfo.asset.name,
          version: updateInfo.version,
        });
        state_.textContent = t("update.installingHint");
        now.textContent = t("update.installed");
        setTimeout(() => closeModal(), 1200);
      } catch (e) {
        state_.textContent = `${t("update.failedPrefix")}${String(e)}`;
        now.disabled = false;
        now.style.opacity = "1";
        now.textContent = t("update.now");
      }
    });

    row.appendChild(later);
    row.appendChild(now);
    sheet.appendChild(row);

    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) closeModal();
    });
    overlay.appendChild(sheet);
    modal = showMobileModal(overlay);
  }

  function formatReleaseDate(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function openChangelogSheet() {
    const overlay = document.createElement("div");
    overlay.className = "m-dlg-overlay";
    overlay.style.zIndex = "215";

    const sheet = document.createElement("div");
    sheet.className = "m-dlg m-dlg-col";

    let modal = null;
    const closeModal = () => { if (modal) modal.close(); };

    const title = document.createElement("div");
    title.style.cssText = "font-size:16px;font-weight:600;margin-bottom:10px;display:flex;align-items:center;justify-content:space-between;";
    const titleText = document.createElement("span");
    titleText.textContent = t("settings.changelog");
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.textContent = "✕";
    closeBtn.style.cssText = "border:none;background:transparent;color:var(--text-3,#94a3b8);font-size:16px;padding:4px 6px;";
    closeBtn.addEventListener("click", () => closeModal());
    title.appendChild(titleText);
    title.appendChild(closeBtn);
    sheet.appendChild(title);

    const list = document.createElement("div");
    list.style.cssText = "flex:1;overflow-y:auto;display:flex;flex-direction:column;gap:10px;min-height:80px;";
    list.innerHTML = `<div style="padding:22px 8px;text-align:center;color:var(--text-3,#94a3b8);font-size:13px;">${esc(t("changelog.loading"))}</div>`;
    sheet.appendChild(list);

    const renderList = (releases) => {
      const current = state.self?.version || "";
      const items = (releases || []).filter((r) => r && (r.tag_name || r.name));
      if (!items.length) {
        list.innerHTML = `<div style="padding:22px 8px;text-align:center;color:var(--text-3,#94a3b8);font-size:13px;">${esc(t("changelog.empty"))}</div>`;
        return;
      }
      list.innerHTML = "";
      items.forEach((r, i) => {
        const tag = String(r.tag_name || r.name || "").replace(/^v/i, "");
        const date = formatReleaseDate(r.published_at || r.created_at);
        const card = document.createElement("div");
        card.style.cssText =
          "border:1px solid var(--border,#e2e8f0);border-radius:12px;background:var(--surface-2,#f8fafc);overflow:hidden;flex-shrink:0;";

        const head = document.createElement("button");
        head.type = "button";
        head.style.cssText =
          "width:100%;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px;border:none;background:transparent;color:var(--text,#111);text-align:left;";
        const left = document.createElement("span");
        left.style.cssText = "display:flex;align-items:center;gap:6px;font-size:14px;font-weight:600;";
        left.textContent = `v${tag}`;
        const badges = document.createElement("span");
        badges.style.cssText = "display:inline-flex;align-items:center;gap:6px;";
        const addTag = (txt) => {
          const b = document.createElement("span");
          b.textContent = txt;
          b.style.cssText =
            "font-size:10px;font-weight:600;color:var(--primary,#2563eb);background:rgba(37,99,235,.12);border-radius:999px;padding:1px 7px;";
          badges.appendChild(b);
        };
        if (i === 0) addTag(t("changelog.latest"));
        if (tag && current && tag === String(current)) addTag(t("changelog.current"));
        left.appendChild(badges);

        const right = document.createElement("span");
        right.style.cssText = "display:inline-flex;align-items:center;gap:6px;font-size:11px;color:var(--text-3,#94a3b8);flex-shrink:0;";
        right.textContent = date;
        const arrow = document.createElement("span");
        arrow.textContent = "›";
        arrow.style.cssText = "font-size:15px;line-height:1;transition:transform .16s;";
        right.appendChild(arrow);

        head.appendChild(left);
        head.appendChild(right);

        const body = document.createElement("div");
        const notes = renderUpdateNotes(r.body || r.name || "");
        body.textContent = notes;
        body.style.cssText =
          "display:none;padding:8px 12px 12px;border-top:1px solid var(--border,#e2e8f0);font-size:13px;line-height:1.65;color:var(--text-2,#475569);white-space:pre-wrap;word-break:break-word;max-height:240px;overflow-y:auto;";
        if (i === 0) {
          body.style.display = "block";
          arrow.style.transform = "rotate(90deg)";
        }
        head.addEventListener("click", () => {
          const open = body.style.display !== "none";
          body.style.display = open ? "none" : "block";
          arrow.style.transform = open ? "" : "rotate(90deg)";
        });
        card.appendChild(head);
        card.appendChild(body);
        list.appendChild(card);
      });
    };

    const load = async () => {
      list.innerHTML = `<div style="padding:22px 8px;text-align:center;color:var(--text-3,#94a3b8);font-size:13px;">${esc(t("changelog.loading"))}</div>`;
      try {
        const releases = await fetchAllReleases();
        renderList(releases);
      } catch (e) {
        console.warn("load changelog failed:", e);
        list.innerHTML = `<div style="padding:22px 8px;text-align:center;color:var(--text-3,#94a3b8);font-size:13px;">${esc(t("changelog.failed"))}</div>`;
        const retry = document.createElement("button");
        retry.type = "button";
        retry.textContent = t("changelog.retry");
        retry.style.cssText =
          "display:block;margin:10px auto 0;padding:7px 18px;border:1px solid var(--border,#e2e8f0);border-radius:10px;background:transparent;color:var(--primary,#2563eb);font-size:13px;";
        retry.addEventListener("click", load);
        list.appendChild(retry);
      }
    };

    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) closeModal();
    });
    overlay.appendChild(sheet);
    modal = showMobileModal(overlay);
    load();
  }

  // ---------- 从系统分享进来 ----------
  function collectShareTargets() {
    const targets = [{ id: GROUP_ALL_ID, name: t("allRoom.name"), sub: t("allRoom.onlineTagMobile", { n: state.peers.size }) }];
    const peersSorted = sortByRecentActivity(Array.from(state.peers.values()), (p) => p.id, (p) => p.name);
    for (const p of peersSorted) {
      targets.push({ id: p.id, name: p.name, sub: p.ip ? `${p.ip}:${p.tcp_port || ""}`.replace(/:$/, "") : "" });
    }
    const groupsSorted = sortByRecentActivity(Array.from(state.groups.values()), (g) => GROUP_PREFIX + g.id, (g) => g.name);
    for (const g of groupsSorted) {
      const onlineOthers = (g.members || []).filter((m) => m !== state.self?.id && state.peers.has(m)).length;
      const selfInGroup = Boolean(state.self?.id) && (g.members || []).includes(state.self.id);
      const onlineTotal = onlineOthers + (selfInGroup ? 1 : 0);
      targets.push({
        id: GROUP_PREFIX + g.id,
        name: g.name,
        sub: t("groups.onlineTag", { a: onlineTotal, b: (g.members || []).length }),
        disabled: onlineTotal === 0,
      });
    }
    return targets;
  }

  function openShareSheet(items, text) {
    const overlay = document.createElement("div");
    overlay.className = "m-dlg-overlay";
    overlay.style.zIndex = "200";

    const sheet = document.createElement("div");
    sheet.className = "m-dlg";

    let modal = null;
    let closed = false;
    const closeModal = () => { if (modal) modal.close(); };

    const title = document.createElement("div");
    title.style.cssText = "font-size:16px;font-weight:600;margin-bottom:4px;";
    title.textContent = t("share.title");
    sheet.appendChild(title);

    const hint = document.createElement("div");
    hint.style.cssText = "font-size:12px;color:var(--text-3,#888);margin-bottom:12px;";
    const names = items.slice(0, 3).map((i) => i.name).join("、");
    hint.textContent = items.length
      ? `${items.length} 个文件${names ? "：" + names + (items.length > 3 ? " 等" : "") : ""}`
      : t("share.hint");
    sheet.appendChild(hint);

    if (text) {
      const tEl = document.createElement("div");
      tEl.style.cssText = "font-size:12px;color:var(--text-3,#888);margin:-6px 0 12px;word-break:break-all;";
      tEl.textContent = text.slice(0, 120);
      sheet.appendChild(tEl);
    }

    // 目标列表：随时会因设备发现而更新，所以单独渲染，能重复调用
    const listEl = document.createElement("div");
    sheet.appendChild(listEl);

    const statusEl = document.createElement("div");
    statusEl.style.cssText = "font-size:12px;color:var(--text-3,#888);margin:2px 2px 10px;min-height:16px;";
    sheet.appendChild(statusEl);

    function renderShareTargets() {
      if (closed) return;
      const targets = collectShareTargets();
      listEl.innerHTML = "";
      for (const tg of targets) {
        const row = document.createElement("button");
        row.type = "button";
        row.style.cssText =
          "display:flex;width:100%;align-items:center;justify-content:space-between;gap:10px;padding:12px 12px;" +
          "margin-bottom:8px;border:none;border-radius:12px;background:var(--surface-2,#f5f6f8);color:inherit;" +
          "font-size:14px;text-align:left;" + (tg.disabled ? "opacity:.5;" : "");
        row.innerHTML =
          `<span style="display:flex;flex-direction:column;gap:2px;min-width:0">` +
          `<span style="font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(tg.name)}</span>` +
          `<span style="font-size:11px;color:var(--text-3,#888)">${esc(tg.sub || "")}</span></span>` +
          `<span style="font-size:12px;color:var(--primary,#2563eb)">发送</span>`;
        if (tg.disabled) {
          row.addEventListener("click", () => toast(t("peer.offlineDesc"), "info", 1600));
        } else {
          row.addEventListener("click", async () => {
            closeModal();
            await sendSharedTo(tg.id, items, text);
          });
        }
        listEl.appendChild(row);
      }
      const onlineCount = state.peers.size;
      statusEl.textContent = onlineCount
        ? t("share.onlineHint", { n: onlineCount })
        : t("share.searching");
    }

    shareSheetRefresh = renderShareTargets;
    renderShareTargets();

    // 冷启动从分享进来时设备还没发现完，主动触发一轮扫描，并在结果回来时刷新列表
    (async () => {
      try {
        state.self = await callNative("refresh_peers");
        renderSelf();
        applyPeers(await callNative("get_peers"));
      } catch (_) {}
      if (!closed) renderShareTargets();
    })();

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.style.cssText =
      "width:100%;padding:12px;margin-top:2px;border:none;border-radius:12px;background:transparent;color:var(--text-3,#888);font-size:13px;";
    cancel.textContent = t("common.cancel") || "取消";
    cancel.addEventListener("click", () => closeModal());
    sheet.appendChild(cancel);

    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) closeModal();
    });
    overlay.appendChild(sheet);
    modal = showMobileModal(overlay, () => {
      closed = true;
      shareSheetRefresh = null;
    });
  }

  async function sendSharedTo(roomId, items, text) {
    try {
      openChat(roomId);
      if (text) {
        try { await callNative("send_message", { peer_id: roomId, text }); } catch (_) {}
      }
      if (!items.length) return;
      const list = await callNative("send_shared_files", { room_id: roomId, paths: items.map((i) => i.path) });
      for (const tr of list || []) upsertTransfer(roomId, tr);
    } catch (e) {
      toast(String(e), "error", 3000);
    }
  }

  let lastIncomingShareKey = "";
  let lastIncomingShareAt = 0;

  function handleIncomingShare(payload) {
    const items = (payload.items || []).filter((i) => i && i.path);
    const text = (payload.text || "").trim();
    if (!items.length && !text) return;
    const key = `${items.map((i) => i.path).join("|")}#${text}`;
    const now = Date.now();
    if (key === lastIncomingShareKey && now - lastIncomingShareAt < 1500) return;
    lastIncomingShareKey = key;
    lastIncomingShareAt = now;
    openShareSheet(items, text);
  }

  const SETTINGS_TABS = ["general", "transfer", "network", "about"];
  function selectSettingsTab(tab) {
    const next = SETTINGS_TABS.includes(tab) ? tab : "general";
    state.settingsTab = next;
    document.querySelectorAll(".m-settings-nav-btn").forEach((b) => {
      const active = b.dataset.settingsTab === next;
      b.classList.toggle("active", active);
      b.setAttribute("aria-selected", active ? "true" : "false");
    });
    document.querySelectorAll(".m-settings-pane").forEach((p) => {
      p.classList.toggle("active", p.dataset.settingsPane === next);
    });
  }

  // Bind UI
  document.querySelectorAll("#themeSeg .m-seg-btn").forEach((b) => b.addEventListener("click", () => setThemePref(b.dataset.themeOpt)));
  document.querySelectorAll("#langSeg .m-seg-btn").forEach((b) => b.addEventListener("click", () => setLanguage(b.dataset.langOpt)));
  document.querySelectorAll(".m-tab").forEach((b) => b.addEventListener("click", () => switchTab(b.dataset.tab)));
  document.querySelectorAll(".m-settings-nav-btn").forEach((b) => b.addEventListener("click", () => selectSettingsTab(b.dataset.settingsTab)));
  el.btnSettingsRescan?.addEventListener("click", async () => {
    el.btnSettingsRescan.disabled = true;
    try {
      state.self = await callNative("refresh_peers");
      renderSelf();
      applyPeers(await callNative("get_peers"));
      toast(t("toast.scanned"), "info", 1500);
    } catch (e) {
      toast(String(e), "error");
    } finally {
      el.btnSettingsRescan.disabled = false;
    }
  });
  document.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => $(b.dataset.close).classList.add("hidden")));
  document.querySelectorAll(".m-modal-bg").forEach((bg) => bg.addEventListener("click", (e) => { if (e.target === bg) bg.classList.add("hidden"); }));

  $("btnTapSelf").addEventListener("click", openRenameModal);
  $("btnSetName").addEventListener("click", openRenameModal);
  $("btnCreateGroup").addEventListener("click", () => openGroupModal(null));
  $("btnAddPeer").addEventListener("click", openAddPeerModal);
  $("btnRefresh").addEventListener("click", async () => {
    $("btnRefresh").classList.add("spinning");
    try {
      state.self = await callNative("refresh_peers");
      renderSelf();
      applyPeers(await callNative("get_peers"));
    } catch {}
    setTimeout(() => $("btnRefresh").classList.remove("spinning"), 650);
    toast(t("toast.scanned"), "info", 1500);
  });

  el.btnOpenNicSheet.addEventListener("click", openNicModal);
  el.btnOpenNicSheetSettings.addEventListener("click", openNicModal);
  el.btnRefreshNics.addEventListener("click", async () => {
    el.btnRefreshNics.classList.add("spinning");
    try {
      state.self = await callNative("refresh_peers");
      renderSelf();
      applyPeers(await callNative("get_peers"));
      toast(t("nic.refreshed"), "info", 1400);
    } catch (e) {
      toast(String(e), "error");
    } finally {
      setTimeout(() => el.btnRefreshNics.classList.remove("spinning"), 650);
    }
  });

  $("btnCopyAddr").addEventListener("click", async () => {
    if (!state.self) return;
    const addr = `${state.self.primary_ip}:${state.self.tcp_port}`;
    await callNative("copy_text", { text: addr });
    toast(t("toast.copied", { addr }), "success", 1800);
  });

  const openDir = () => callNative("open_save_dir").catch((e) => toast(String(e), "error"));
  $("btnOpenDirTop").addEventListener("click", openDir);
  $("btnDirBanner").addEventListener("click", openDir);
  $("btnOpenDirSettings").addEventListener("click", openDir);

  el.chkAutoAccept.addEventListener("change", async () => {
    const ok = await callNative("set_auto_accept", { enabled: el.chkAutoAccept.checked });
    if (state.self) state.self.auto_accept = ok;
    toast(ok ? t("toast.autoAcceptOn") : t("toast.autoAcceptOff"), "info", 1600);
  });
  el.chkNotify.addEventListener("change", async () => {
    const ok = await callNative("set_notify_enabled", { enabled: el.chkNotify.checked });
    if (state.self) state.self.notify_enabled = ok;
    toast(ok ? t("toast.notifyOn") : t("toast.notifyOff"), "info", 1600);
  });
  $("btnQuitApp").addEventListener("click", () => callNative("quit_app"));

  $("btnAboutWebsite")?.addEventListener("click", () => openUrl(WEBSITE_URL));
  $("btnAboutGithub")?.addEventListener("click", () => openUrl(GITHUB_URL));
  $("btnAboutChangelog")?.addEventListener("click", openChangelogSheet);
  el.btnCloseBundleModal?.addEventListener("click", closeBundleModal);
  el.bundleModal?.addEventListener("click", (e) => {
    if (e.target === el.bundleModal) closeBundleModal();
  });
  el.bundleModalActions?.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-bulk]");
    if (!btn || !state.openBundleModal) return;
    const { batchId } = state.openBundleModal;
    const act = btn.dataset.bulk;
    try {
      if (act === "accept-all") { btn.disabled = true; await callNative("respond_batch_offer", { batch_id: batchId, accept: true }); }
      else if (act === "decline-all") { btn.disabled = true; await callNative("respond_batch_offer", { batch_id: batchId, accept: false }); }
      else if (act === "cancel-all") { btn.disabled = true; await callNative("cancel_batch", { batch_id: batchId }); }
      else if (act === "open-dir") { await callNative("open_save_dir"); }
    } catch (err) { toast(String(err), "error"); }
  });
  el.bundleModalList?.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-sact]");
    if (!btn || !state.openBundleModal) return;
    const { roomId, batchId } = state.openBundleModal;
    const room = state.rooms.get(roomId);
    const bundle = room && room.idx.get(`batch:${batchId}`);
    if (!bundle) return;
    const slot = bundle.slots.get(Number(btn.dataset.slot));
    if (!slot) return;
    const act = btn.dataset.sact;
    const trs = Array.from(slot.transfers.values());
    try {
      if (act === "accept" || act === "decline") {
        btn.disabled = true;
        for (const tr of trs) {
          if (tr.status === "pending") await callNative("respond_file_offer", { transfer_id: tr.id, accept: act === "accept" });
        }
      } else if (act === "cancel") {
        btn.disabled = true;
        for (const tr of trs) {
          if (tr.status === "pending" || tr.status === "transferring") await callNative("cancel_transfer", { transfer_id: tr.id });
        }
      } else if (act === "open" && slot.save_path) {
        await callNative("open_file", { path: slot.save_path });
      } else if (act === "reveal" && slot.save_path) {
        await callNative("reveal_in_folder", { path: slot.save_path });
      }
    } catch (err) { toast(String(err), "error"); }
  });

  const btnCheckUpdate = $("btnCheckUpdate");
  if (btnCheckUpdate) {
    btnCheckUpdate.addEventListener("click", () => {
      if (updateInfo) openUpdateSheet();
      else checkForUpdate(false);
    });
  }
  const btnUpdate = $("btnUpdate");
  if (btnUpdate) {
    btnUpdate.addEventListener("click", () => {
      if (updateInfo) openUpdateSheet();
      else checkForUpdate(false);
    });
  }

  $("btnBack").addEventListener("click", closeChat);
  el.btnManageGroup.addEventListener("click", () => {
    const gid = extractGroupId(state.activeId);
    if (gid) openGroupModal(gid);
  });
  $("btnClearChat").addEventListener("click", () => {
    if (!state.activeId) return;
    state.rooms.set(state.activeId, { items: [], idx: new Map(), unread: 0, lastActivity: 0 });
    renderMessages(true);
    renderPeers();
  });

  el.btnToggleDrawer.addEventListener("click", () => el.attachDrawer.classList.toggle("hidden"));
  $("actPickFiles").addEventListener("click", () => {
    el.attachDrawer.classList.add("hidden");
    callNative("pick_files", { room_id: state.activeId }).catch((e) => toast(String(e), "error"));
  });
  $("actPickFolder").addEventListener("click", () => {
    el.attachDrawer.classList.add("hidden");
    callNative("pick_folder", { room_id: state.activeId }).catch((e) => toast(String(e), "error"));
  });
  $("actTakePhoto")?.addEventListener("click", async () => {
    el.attachDrawer.classList.add("hidden");
    if (!state.activeId || !canSendToActive()) {
      toast(t("toast.needTarget"), "info", 1800);
      return;
    }
    try {
      await callNative("take_photo", { room_id: state.activeId });
    } catch (e) {
      toast(String(e), "error");
    }
  });

  el.msgInput.addEventListener("input", () => {
    el.msgInput.style.height = "auto";
    el.msgInput.style.height = `${Math.min(112, el.msgInput.scrollHeight)}px`;
  });
  el.msgInput.addEventListener("focus", () => el.attachDrawer.classList.add("hidden"));
  el.btnSend.addEventListener("click", sendText);

  $("btnConfirmRename").addEventListener("click", async () => {
    const v = el.inputRename.value.trim();
    if (!v) { el.renameErr.textContent = t("rename.errEmpty"); el.renameErr.classList.remove("hidden"); return; }
    try {
      const updated = await callNative("rename_device", { name: v });
      if (state.self) state.self.name = updated;
      renderSelf();
      el.renameModal.classList.add("hidden");
      toast(t("toast.nameChanged", { name: updated }), "success");
    } catch (e) { el.renameErr.textContent = String(e); el.renameErr.classList.remove("hidden"); }
  });

  $("btnConfirmAddPeer").addEventListener("click", async () => {
    let ip = el.inputPeerIp.value.trim();
    let port = parseInt(el.inputPeerPort.value, 10) || 45455;
    if (ip.includes(":")) {
      const parts = ip.split(":");
      ip = parts[0].trim();
      port = parseInt(parts[1], 10) || port;
    }
    if (!ip) { el.addPeerErr.textContent = t("addPeer.errIp"); el.addPeerErr.classList.remove("hidden"); return; }
    el.btnConfirmAddPeer.disabled = true;
    el.btnConfirmAddPeer.textContent = t("addPeer.connecting");
    try {
      const p = await callNative("add_peer_manual", { ip, port });
      state.peers.set(p.id, p);
      state.knownPeers.set(p.id, p);
      el.addPeerModal.classList.add("hidden");
      openChat(p.id);
      toast(t("toast.connected", { name: p.name }), "success");
    } catch (e) {
      el.addPeerErr.textContent = String(e);
      el.addPeerErr.classList.remove("hidden");
    } finally {
      el.btnConfirmAddPeer.disabled = false;
      el.btnConfirmAddPeer.textContent = t("addPeer.connect");
    }
  });

  $("btnConfirmGroup").addEventListener("click", async () => {
    const name = el.inputGroupName.value.trim();
    const memberIds = Array.from(el.groupMemberList.querySelectorAll('input:checked')).map((c) => c.value);
    if (!name) { el.groupErr.textContent = t("group.errName"); el.groupErr.classList.remove("hidden"); return; }
    if (!memberIds.length) { el.groupErr.textContent = t("group.errMembers"); el.groupErr.classList.remove("hidden"); return; }
    try {
      const g = state.editingGroupId
        ? await callNative("update_group", { group_id: state.editingGroupId, name, member_ids: memberIds })
        : await callNative("create_group", { name, member_ids: memberIds });
      state.groups.set(g.id, g);
      el.groupModal.classList.add("hidden");
      openChat(GROUP_PREFIX + g.id);
      toast(state.editingGroupId ? t("toast.groupUpdatedShort") : t("toast.groupCreatedShort"), "success");
    } catch (e) { el.groupErr.textContent = String(e); el.groupErr.classList.remove("hidden"); }
  });

  $("btnLeaveGroup").addEventListener("click", async () => {
    const gid = state.editingGroupId;
    if (!gid) return;
    await callNative("leave_group", { group_id: gid });
    state.groups.delete(gid);
    state.rooms.delete(GROUP_PREFIX + gid);
    el.groupModal.classList.add("hidden");
    if (state.activeId === GROUP_PREFIX + gid) closeChat();
    else renderPeers();
    toast(t("toast.groupLeft"), "info");
  });

  applyStaticI18n();
  applyTheme(false);
  bootstrap();
})();
