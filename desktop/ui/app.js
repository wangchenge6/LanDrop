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

  const state = {
    self: null,
    peers: new Map(),        // id -> PeerInfo (currently online / direct)
    knownPeers: new Map(),   // id -> { id, name, os, ip, tcp_port }
    groups: new Map(),       // groupId -> GroupInfo
    activeId: null,          // null | GROUP_ALL_ID | "group:<id>" | peerId
    rooms: new Map(),        // roomId -> { items: [], itemIndex: Map<id, obj>, unread: 0 }
    staged: [],              // [{ path, name, size, is_dir, previewUrl? }]
    hidden: false,
    editingGroupId: null,    // null = create, string = edit
  };

  function isWindowActive() {
    return !state.hidden && !document.hidden && document.hasFocus();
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
    const names = [];
    for (const mid of group.members || []) {
      total += 1;
      if (mid === myId) {
        names.push(state.self ? state.self.name : "本机");
      } else if (state.peers.has(mid)) {
        onlineOthers += 1;
        names.push(state.peers.get(mid).name);
      } else {
        const known = state.knownPeers.get(mid);
        names.push((known && known.name) || (group.member_names && group.member_names[mid]) || "离线设备");
      }
    }
    return { onlineOthers, onlineTotal: onlineOthers + 1, total, names };
  }

  function ensureRoom(roomId) {
    let room = state.rooms.get(roomId);
    if (!room) {
      room = { items: [], itemIndex: new Map(), unread: 0 };
      state.rooms.set(roomId, room);
    }
    return room;
  }

  function roomPendingCount(roomId) {
    const room = state.rooms.get(roomId);
    if (!room) return 0;
    return room.items.filter((x) => x.kind === "file" && !x.outgoing && x.status === "pending").length;
  }

  function roomLastPreview(roomId) {
    const room = state.rooms.get(roomId);
    if (!room || room.items.length === 0) return null;
    const last = room.items[room.items.length - 1];
    const text = last.kind === "file"
      ? `[${last.is_dir ? "文件夹" : "文件"}] ${last.file_name}`
      : last.text.replace(/\s+/g, " ");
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
    if (!state.self || !el.nicSelect) return;
    const ifaces = state.self.interfaces || [];
    const selected = state.self.selected_nic || "";
    const opts = [`<option value="">自动（全部网卡 · ${ifaces.length}）</option>`];
    for (const nic of ifaces) {
      const vtag = nic.is_virtual ? " [虚拟]" : "";
      const label = `${nic.name}${vtag} · ${nic.ip}`;
      const sel = nic.ip === selected ? " selected" : "";
      opts.push(`<option value="${escapeHtml(nic.ip)}"${sel}>${escapeHtml(label)}</option>`);
    }
    el.nicSelect.innerHTML = opts.join("");
    el.nicSelect.value = ifaces.some((i) => i.ip === selected) ? selected : "";
  }

  function renderSelf() {
    if (!state.self) return;
    el.selfName.textContent = state.self.name;
    el.selfAvatar.textContent = firstChar(state.self.name);
    el.selfAvatar.style.background = hashColor(state.self.id);
    el.selfAddr.textContent = `${state.self.primary_ip}:${state.self.tcp_port}`;
    const allIps = (state.self.local_ips || []).join(" / ");
    const nicMode = state.self.selected_nic ? `已锁定网卡: ${state.self.selected_nic}` : "网卡模式: 自动（全部网卡）";
    el.btnCopyAddr.title = `点击复制地址\n${nicMode}\n本机 IP: ${allIps}\nTCP 端口: ${state.self.tcp_port} · UDP 发现端口: ${state.self.discovery_port}`;
    el.multiTag.classList.toggle("hidden", state.self.is_primary);
    el.chkAutoAccept.checked = !!state.self.auto_accept;
    el.chkNotify.checked = state.self.notify_enabled !== false;
    el.chkCloseToTray.checked = state.self.close_to_tray !== false;
    if (el.chkAutoStart) el.chkAutoStart.checked = !!state.self.auto_start;
    el.saveDirText.textContent = state.self.save_dir;
    el.saveDirText.title = state.self.save_dir;
    el.btnOpenSaveDirMain.title = `打开接收目录\n${state.self.save_dir}`;
    if (el.configPathText) {
      el.configPathText.textContent = `配置：${state.self.config_path || "--"}`;
      el.configPathText.title = state.self.config_path || "";
    }
    if (el.versionText && state.self.version) {
      el.versionText.textContent = `v${state.self.version}`;
    }
    renderNicOptions();
  }

  function renderBadge(roomId) {
    const room = state.rooms.get(roomId);
    const pending = roomPendingCount(roomId);
    if (pending > 0) return `<span class="badge badge-warn" title="${pending} 个待接收">${pending}</span>`;
    if (room && room.unread > 0) return `<span class="badge">${room.unread > 99 ? "99+" : room.unread}</span>`;
    return "";
  }

  function renderPeers() {
    const online = Array.from(state.peers.values());
    const customGroups = Array.from(state.groups.values());
    el.peerCount.textContent = String(online.length);

    const offlineWithHistory = [];
    for (const [id, room] of state.rooms.entries()) {
      if (isGroupRoom(id) || state.peers.has(id) || room.items.length === 0) continue;
      const info = state.knownPeers.get(id) || { id, name: "离线设备", os: "", ip: "", tcp_port: 0 };
      offlineWithHistory.push(info);
    }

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
            <span class="peer-name">全部在线设备</span>
            <span class="peer-time">${grpPreview ? formatTime(grpPreview.time) : `${online.length} 台`}</span>
          </div>
          <div class="peer-sub">
            <span class="peer-preview">${grpPreview ? escapeHtml(grpPreview.text) : "群发消息或文件给所有人"}</span>
            ${renderBadge(GROUP_ALL_ID)}
          </div>
        </div>
      </div>
    `);

    // Custom groups
    if (customGroups.length > 0) {
      parts.push(`<div class="section-divider">我的群组 (${customGroups.length})</div>`);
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
                <span class="peer-preview">${preview ? escapeHtml(preview.text) : escapeHtml(`${stats.total} 位成员 · ${stats.onlineOthers} 人在线`)}</span>
                ${renderBadge(roomId)}
              </div>
            </div>
          </div>
        `);
      }
    }

    // Online peers
    parts.push(`<div class="section-divider">在线设备 (${online.length})</div>`);
    if (online.length === 0) {
      parts.push(`
        <div class="empty-peers">
          <div class="empty-peers-title">正在搜索局域网设备...</div>
          <div class="empty-peers-desc">请在另一台电脑运行 LanDrop，并在防火墙弹窗中点击“允许访问”。</div>
          <button class="btn btn-ghost btn-xs" id="btnEmptyAdd">手动输入 IP 添加</button>
        </div>
      `);
    } else {
      for (const p of online) {
        parts.push(renderPeerRow(p, true));
      }
    }

    // Offline history
    if (offlineWithHistory.length > 0) {
      parts.push(`<div class="section-divider">离线会话</div>`);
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
    const manualTag = isOnline && p.manual ? `<span class="tag tag-manual" title="手动添加或 TCP 直连发现">直连</span>` : "";
    const removeBtn = isOnline && p.manual
      ? `<button class="icon-btn icon-btn-xs peer-remove" data-remove-peer="${escapeHtml(p.id)}" title="移除设备" aria-label="移除">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>`
      : "";
    const subText = preview
      ? escapeHtml(preview.text)
      : isOnline
        ? escapeHtml(`${p.os ? p.os + " · " : ""}${p.ip}`)
        : "已离线";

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
    const online = Array.from(state.peers.values());
    const btns = online.slice(0, 5).map((p) => `
      <button class="quick-chip" data-quick="${escapeHtml(p.id)}">
        <span class="quick-dot"></span>
        ${escapeHtml(p.name)}
      </button>
    `);
    btns.push(`<button class="btn btn-ghost btn-sm" id="btnWelcomeAdd">手动输入 IP</button>`);
    btns.push(`<button class="btn btn-ghost btn-sm" id="btnWelcomeDir">打开接收目录</button>`);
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
    if (state.activeId === GROUP_ALL_ID) return "全部在线设备";
    const gid = extractGroupId(state.activeId);
    if (gid) {
      const g = state.groups.get(gid);
      return g ? g.name : "群组";
    }
    const p = state.peers.get(state.activeId) || state.knownPeers.get(state.activeId);
    return p ? p.name : "该设备";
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
      el.chatTitle.textContent = "全部在线设备";
      el.chatStatusTag.className = `tag ${count > 0 ? "tag-online" : "tag-offline"}`;
      el.chatStatusTag.textContent = count > 0 ? `${count} 台在线` : "暂无设备";
      el.chatSubtitle.textContent = "发送的消息、文件与文件夹将同时投递给当前所有在线设备";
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
      el.chatStatusTag.textContent = `${stats.onlineTotal}/${stats.total} 在线`;
      const memberStr = stats.names.join("、");
      el.chatSubtitle.textContent = `成员：${memberStr}`;
      el.chatSubtitle.title = memberStr;
      el.btnManageGroup.classList.remove("hidden");
    } else {
      const online = state.peers.get(id);
      const p = online || state.knownPeers.get(id) || { id, name: "离线设备", os: "", ip: "", tcp_port: 0 };
      el.chatAvatar.className = "avatar avatar-sm";
      el.chatAvatar.style.background = hashColor(p.id);
      el.chatAvatar.textContent = firstChar(p.name);
      el.chatTitle.textContent = p.name;
      el.chatStatusTag.className = `tag ${online ? "tag-online" : "tag-offline"}`;
      el.chatStatusTag.textContent = online ? (online.manual ? "直连" : "在线") : "已离线";
      const allPeerIps = (online && online.ips && online.ips.length > 1) ? online.ips.join(", ") : "";
      el.chatSubtitle.textContent = online
        ? `${p.os ? p.os + " · " : ""}${p.ip}:${p.tcp_port}`
        : "设备当前离线，仅可查看历史记录或打开已接收文件";
      el.chatSubtitle.title = allPeerIps ? `当前使用: ${p.ip}\n全部候选 IP: ${allPeerIps}` : "";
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
      ? "输入消息，Enter 发送，Ctrl+V 粘贴文字/截图/文件"
      : id === GROUP_ALL_ID
        ? "等待其他设备上线后即可群发"
        : gid
          ? "群内暂无其他在线成员"
          : "对方已离线，无法发送新消息或文件";
  }

  function isNearBottom() {
    const m = el.messages;
    return m.scrollHeight - m.scrollTop - m.clientHeight < 90;
  }

  function scrollToBottom() {
    el.messages.scrollTop = el.messages.scrollHeight;
  }

  function formatTransferSizeLine(item) {
    if (item.is_dir) {
      const cnt = Number(item.file_count ?? 0);
      if (item.status === "transferring") {
        return `${cnt} 个文件 · ${formatBytes(item.transferred)} / ${formatBytes(item.file_size)}`;
      }
      return cnt === 0 ? "空文件夹" : `${cnt} 个文件 · ${formatBytes(item.file_size)}`;
    }
    return item.status === "transferring"
      ? `${formatBytes(item.transferred)} / ${formatBytes(item.file_size)}`
      : formatBytes(item.file_size);
  }

  function buildFileCardInner(item) {
    const badge = fileBadgeInfo(item.file_name, item.is_dir);
    const pct = item.file_size > 0
      ? Math.min(100, Math.round((item.transferred / item.file_size) * 100))
      : item.status === "completed" ? 100 : 0;

    let statusText = "";
    let statusClass = "";
    let showProgress = false;
    let barClass = "";
    let barWidth = `${pct}%`;

    switch (item.status) {
      case "pending":
        if (item.outgoing) {
          statusText = "等待对方确认接收...";
          showProgress = true;
          barClass = "indeterminate";
          barWidth = "";
        } else {
          statusText = item.is_dir ? "等待你确认接收文件夹" : "等待你确认接收";
          statusClass = "warn";
        }
        break;
      case "transferring": {
        const spd = formatSpeed(item.speed_bps);
        statusText = `${item.outgoing ? "发送中" : "接收中"} · ${pct}%${spd ? " · " + spd : ""}`;
        showProgress = true;
        break;
      }
      case "completed":
        statusText = item.outgoing ? "发送完成" : "接收完成";
        statusClass = "ok";
        showProgress = true;
        barClass = "done";
        barWidth = "100%";
        break;
      case "declined":
        statusText = item.outgoing ? "对方已拒绝" : "已拒绝";
        statusClass = "err";
        break;
      case "cancelled":
        statusText = item.error || "已取消";
        statusClass = "err";
        break;
      case "failed":
        statusText = item.error || "传输失败";
        statusClass = "err";
        showProgress = true;
        barClass = "error";
        break;
    }

    let btns = "";
    if (item.status === "pending" && !item.outgoing) {
      btns = `
        <button class="btn btn-ghost btn-xs" data-act="decline">拒绝</button>
        <button class="btn btn-primary btn-xs" data-act="accept">接收</button>
      `;
    } else if (item.status === "pending" || item.status === "transferring") {
      btns = `<button class="btn btn-danger-ghost btn-xs" data-act="cancel">取消</button>`;
    } else if (item.status === "completed" && item.save_path) {
      const openLabel = item.is_dir ? "打开文件夹" : "打开文件";
      btns = item.outgoing
        ? `<button class="btn btn-ghost btn-xs" data-act="reveal">打开位置</button>`
        : `<button class="btn btn-ghost btn-xs" data-act="reveal">打开位置</button>
           <button class="btn btn-primary btn-xs" data-act="open">${openLabel}</button>`;
    }

    const iconHtml = badge.isDir
      ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>`
      : escapeHtml(badge.label);

    return {
      pendingIn: !item.outgoing && item.status === "pending",
      html: `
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
    if (isGrp) {
      if (item.kind === "file" && item.outgoing) {
        senderLabel = `发送给 ${item.peer_name || "设备"}`;
      } else if (!item.outgoing) {
        senderLabel = item.from_name || "未知设备";
      }
    }

    if (item.kind === "chat") {
      const statusHtml = item.outgoing
        ? item.status === "failed"
          ? `<span class="err">${escapeHtml(item.error || "发送失败")}</span>`
          : item.error
            ? `<span>${escapeHtml(item.error)}</span>`
            : `<span>已送达</span>`
        : "";
      row.innerHTML = `
        ${senderLabel ? `<div class="msg-sender">${escapeHtml(senderLabel)}</div>` : ""}
        <div class="bubble">${escapeHtml(item.text)}</div>
        <div class="msg-meta"><span>${formatTime(item.timestamp)}</span>${statusHtml}</div>
      `;
    } else {
      const built = buildFileCardInner(item);
      row.innerHTML = `
        ${senderLabel ? `<div class="msg-sender">${escapeHtml(senderLabel)}</div>` : ""}
        <div class="file-card ${built.pendingIn ? "pending-in" : ""}" data-transfer-id="${escapeHtml(item.id)}">${built.html}</div>
        <div class="msg-meta"><span>${formatTime(item.timestamp)}</span></div>
      `;
      const card = row.querySelector(".file-card");
      card.addEventListener("click", (e) => onFileCardAction(e, item.id, roomId));
    }
    return row;
  }

  function updateFileCardInPlace(item) {
    const card = el.messages.querySelector(`.file-card[data-transfer-id="${CSS.escape(item.id)}"]`);
    if (!card) return false;
    const prevStatus = card.dataset.status;
    if (prevStatus === "transferring" && item.status === "transferring") {
      const pct = item.file_size > 0
        ? Math.min(100, Math.round((item.transferred / item.file_size) * 100))
        : 0;
      const bar = card.querySelector(".progress-bar");
      const sizeEl = card.querySelector(".file-size");
      const statusEl = card.querySelector(".file-status");
      if (bar) bar.style.width = `${pct}%`;
      if (sizeEl) sizeEl.textContent = formatTransferSizeLine(item);
      if (statusEl) {
        const spd = formatSpeed(item.speed_bps);
        statusEl.textContent = `${item.outgoing ? "发送中" : "接收中"} · ${pct}%${spd ? " · " + spd : ""}`;
      }
      return true;
    }
    const built = buildFileCardInner(item);
    card.className = `file-card ${built.pendingIn ? "pending-in" : ""}`;
    card.dataset.status = item.status;
    card.innerHTML = built.html;
    return true;
  }

  async function onFileCardAction(e, transferId, roomId) {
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
        await invoke("cancel_transfer", { transferId });
      } else if (act === "open" && item.save_path) {
        await invoke("open_file", { path: item.save_path });
      } else if (act === "reveal" && item.save_path) {
        await invoke("reveal_in_folder", { path: item.save_path });
      }
    } catch (err) {
      toast(String(err), "error");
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
          还没有消息记录<br/>输入文字开始聊天，可直接 Ctrl+V 粘贴截图/文件，或拖入任意文件与文件夹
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
      const sub = it.is_dir ? "文件夹" : formatBytes(it.size);
      return `
        <div class="staged-chip" title="${escapeHtml(it.path)}">
          ${media}
          <div class="staged-meta">
            <span class="staged-name">${escapeHtml(it.name)}</span>
            <span class="staged-sub">${escapeHtml(sub)}</span>
          </div>
          <button class="staged-remove" data-rm-staged="${idx}" title="移除" aria-label="移除">×</button>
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
          toast("当前目标不可发送（设备离线或暂无在线成员）", "warn");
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
      toast("设备名称不能为空", "warn");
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
      toast(`设备名称已改为「${updated}」`, "success");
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
    toast(`已复制地址：${text}`, "success", 2000);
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
          toast(evt.error || "发送失败", "error");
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
      toast("请先在左侧选择目标设备或群组", "warn");
      return;
    }
    if (!canSendToActive()) {
      toast("当前目标不可发送（设备离线或暂无在线成员）", "warn");
      return;
    }
    try {
      const res = await invoke("send_files", { peerId: roomId, paths });
      for (const tr of res.transfers || []) {
        upsertRoomItem(roomId, { kind: "file", ...tr });
      }
      for (const err of res.errors || []) {
        toast(err, "warn", 3600);
      }
    } catch (err) {
      toast(String(err), "error");
    }
  }

  // Settings Modal
  function openSettingsModal() {
    renderSelf();
    el.settingsModal.classList.remove("hidden");
  }

  function closeSettingsModal() {
    el.settingsModal.classList.add("hidden");
  }

  // Group Modal (create or edit)
  function openGroupModal(groupId = null) {
    state.editingGroupId = groupId;
    el.groupError.classList.add("hidden");
    const myId = state.self ? state.self.id : "";
    const existing = groupId ? state.groups.get(groupId) : null;

    if (existing) {
      el.groupHeading.textContent = "管理群组";
      el.groupHint.textContent = "修改群名称或调整成员后，将自动同步给所有在线成员。";
      el.inputGroupName.value = existing.name;
      el.btnConfirmGroup.textContent = "保存修改";
      el.btnLeaveGroup.classList.remove("hidden");
    } else {
      el.groupHeading.textContent = "创建群组";
      el.groupHint.textContent = "选择局域网设备创建专属群组，消息与文件仅发送给群内成员并自动同步到各端。";
      el.inputGroupName.value = "";
      el.btnConfirmGroup.textContent = "创建群组";
      el.btnLeaveGroup.classList.add("hidden");
    }

    const selectedSet = new Set(existing ? (existing.members || []).filter((m) => m !== myId) : []);
    const candidates = new Map();
    for (const p of state.peers.values()) {
      candidates.set(p.id, { id: p.id, name: p.name, sub: p.ip, online: true });
    }
    if (existing) {
      for (const mid of existing.members || []) {
        if (mid === myId || candidates.has(mid)) continue;
        const known = state.knownPeers.get(mid);
        const name = (known && known.name) || (existing.member_names && existing.member_names[mid]) || "离线设备";
        candidates.set(mid, { id: mid, name, sub: "当前离线", online: false });
      }
    }

    const list = Array.from(candidates.values());
    if (list.length === 0) {
      el.groupMemberList.innerHTML = `<div class="member-empty">当前暂无其他在线设备，请先等对方上线或手动添加 IP</div>`;
    } else {
      el.groupMemberList.innerHTML = list.map((m) => `
        <label class="member-option">
          <input type="checkbox" value="${escapeHtml(m.id)}" ${selectedSet.has(m.id) ? "checked" : ""} />
          <span class="member-option-name">${escapeHtml(m.name)}</span>
          <span class="member-option-sub">${escapeHtml(m.online ? m.sub : "离线")}</span>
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
      el.groupError.textContent = "请输入群组名称";
      el.groupError.classList.remove("hidden");
      el.inputGroupName.focus();
      return;
    }
    if (memberIds.length === 0) {
      el.groupError.textContent = "请至少选择 1 台其他设备";
      el.groupError.classList.remove("hidden");
      return;
    }

    el.groupError.classList.add("hidden");
    el.btnConfirmGroup.disabled = true;
    try {
      let group;
      if (state.editingGroupId) {
        group = await invoke("update_group", { groupId: state.editingGroupId, name, memberIds });
        toast(`群组「${group.name}」已更新`, "success");
      } else {
        group = await invoke("create_group", { name, memberIds });
        toast(`已创建群组「${group.name}」`, "success");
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
      toast("已退出群组", "info");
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
      el.addPeerError.textContent = "请输入对方的局域网 IP 地址";
      el.addPeerError.classList.remove("hidden");
      return;
    }
    el.addPeerError.classList.add("hidden");
    el.btnConfirmAddPeer.disabled = true;
    el.btnConfirmAddPeer.textContent = "连接中...";
    try {
      const peer = await invoke("add_peer_manual", { ip: rawIp, port });
      state.peers.set(peer.id, peer);
      state.knownPeers.set(peer.id, peer);
      closeAddModal();
      selectRoom(peer.id);
      toast(`已连接「${peer.name}」`, "success");
    } catch (err) {
      el.addPeerError.textContent = String(err);
      el.addPeerError.classList.remove("hidden");
    } finally {
      el.btnConfirmAddPeer.disabled = false;
      el.btnConfirmAddPeer.textContent = "连接并添加";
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

  el.nicSelect.addEventListener("change", async () => {
    const chosen = el.nicSelect.value || null;
    el.nicSelect.disabled = true;
    try {
      state.self = await invoke("select_interface", { ip: chosen });
      renderSelf();
      applyPeers(await invoke("get_peers"));
      if (state.self.selected_nic) {
        const nic = (state.self.interfaces || []).find((i) => i.ip === state.self.selected_nic);
        toast(`已切换网卡：${nic ? nic.name + " (" + nic.ip + ")" : state.self.selected_nic}`, "success", 2400);
      } else {
        toast("已切换为自动（全部网卡）", "success", 2200);
      }
    } catch (err) {
      toast(String(err), "error");
      try {
        state.self = await invoke("get_self_info");
        renderSelf();
      } catch {}
    } finally {
      el.nicSelect.disabled = false;
    }
  });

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
    toast("已重新发送局域网扫描请求", "info", 1500);
  });

  el.btnOpenSaveDirMain.addEventListener("click", () => invoke("open_save_dir").catch((e) => toast(String(e), "error")));
  el.btnOpenSettings.addEventListener("click", openSettingsModal);
  el.btnCloseSettings.addEventListener("click", closeSettingsModal);
  el.btnDoneSettings.addEventListener("click", closeSettingsModal);
  el.settingsModal.addEventListener("click", (e) => {
    if (e.target === el.settingsModal) closeSettingsModal();
  });

  el.chkAutoAccept.addEventListener("change", async () => {
    const enabled = await invoke("set_auto_accept", { enabled: el.chkAutoAccept.checked });
    if (state.self) state.self.auto_accept = enabled;
    toast(enabled ? "已开启自动接收文件" : "已切换为手动确认接收", "info", 1800);
  });
  el.chkNotify.addEventListener("change", async () => {
    const enabled = await invoke("set_notify_enabled", { enabled: el.chkNotify.checked });
    if (state.self) state.self.notify_enabled = enabled;
    toast(enabled ? "已开启消息通知" : "已关闭消息通知", "info", 1800);
  });
  el.chkCloseToTray.addEventListener("change", async () => {
    const enabled = await invoke("set_close_to_tray", { enabled: el.chkCloseToTray.checked });
    if (state.self) state.self.close_to_tray = enabled;
    toast(enabled ? "关闭窗口时将最小化到系统托盘" : "关闭窗口时将直接退出程序", "info", 2000);
  });
  el.chkAutoStart.addEventListener("change", async () => {
    const desired = el.chkAutoStart.checked;
    try {
      const actual = await invoke("set_auto_start", { enabled: desired });
      if (state.self) state.self.auto_start = actual;
      el.chkAutoStart.checked = actual;
      toast(actual ? "已开启开机自启" : "已关闭开机自启", "success", 2000);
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
        toast("接收文件夹已更新", "success", 1800);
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
    state.rooms.set(state.activeId, { items: [], itemIndex: new Map(), unread: 0 });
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
      if (!el.settingsModal.classList.contains("hidden")) closeSettingsModal();
      if (!el.groupModal.classList.contains("hidden")) closeGroupModal();
      if (!el.addPeerModal.classList.contains("hidden")) closeAddModal();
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

  async function init() {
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

      if (!msg.outgoing && state.self && state.self.notify_enabled !== false) {
        let title = msg.from_name || "新消息";
        if (msg.group_id) {
          const g = state.groups.get(msg.group_id);
          title = `${msg.from_name || "成员"} · ${g ? g.name : "群组"}`;
        } else if (msg.is_group) {
          title = `${msg.from_name || "设备"}（全员）`;
        }
        const focused = isWindowActive();
        if (!focused) {
          invoke("trigger_notification", { title, body: msg.text || "", roomId }).catch(() => {});
        } else if (state.activeId !== roomId) {
          toast(`${title}：${(msg.text || "").slice(0, 40)}`, "info", 3200);
          invoke("trigger_notification", { title, body: "", roomId, forceSoundOnly: true }).catch(() => {});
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
      const isNewPending = !tr.outgoing && tr.status === "pending" && !room.itemIndex.has(tr.id);
      const wasNotDone = !tr.outgoing && tr.status === "completed" &&
        (!room.itemIndex.has(tr.id) || room.itemIndex.get(tr.id).status !== "completed");

      upsertRoomItem(roomId, { kind: "file", ...tr });

      const notifyOn = state.self && state.self.notify_enabled !== false;
      const focused = isWindowActive();
      const noun = tr.is_dir ? "文件夹" : "文件";
      if (isNewPending) {
        const title = `${tr.from_name || "设备"} 发来${noun}`;
        const detail = tr.is_dir
          ? `${tr.file_name} (${tr.file_count ?? 0} 个文件 · ${formatBytes(tr.file_size)}) · 点击查看`
          : `${tr.file_name} (${formatBytes(tr.file_size)}) · 点击查看`;
        if (notifyOn && !focused) {
          invoke("trigger_notification", { title, body: detail, roomId }).catch(() => {});
        } else if (state.activeId !== roomId) {
          toast(`${title}「${tr.file_name}」`, "warn", 4000);
          if (notifyOn) {
            invoke("trigger_notification", { title, body: "", roomId, forceSoundOnly: true }).catch(() => {});
          }
        }
      } else if (wasNotDone && state.self && state.self.auto_accept) {
        const title = `已自动接收${noun}`;
        const body = `${tr.from_name || "设备"}：${tr.file_name} (${formatBytes(tr.file_size)})`;
        if (notifyOn && !focused) {
          invoke("trigger_notification", { title, body, roomId }).catch(() => {});
        } else if (state.activeId !== roomId) {
          toast(`已自动接收「${tr.file_name}」`, "success", 3200);
          if (notifyOn) {
            invoke("trigger_notification", { title, body: "", roomId, forceSoundOnly: true }).catch(() => {});
          }
        }
      }
    });

    await listen("hidden-to-tray", () => {
      state.hidden = true;
    });

    await listen("open-room", (e) => {
      state.hidden = false;
      const roomId = e.payload && e.payload.roomId;
      if (roomId) selectRoom(roomId);
    });

    const clearActiveUnread = () => {
      state.hidden = false;
      if (!state.activeId) return;
      const room = state.rooms.get(state.activeId);
      if (room && room.unread > 0) {
        room.unread = 0;
        renderPeers();
        syncUnread();
      }
    };
    await listen("window-focused", clearActiveUnread);
    window.addEventListener("focus", clearActiveUnread);

    await listen("app-drag-enter", (e) => {
      const count = (e.payload && e.payload.count) || 1;
      if (state.activeId && canSendToActive()) {
        el.dropTitle.textContent = `松开即可发送 ${count} 个项目`;
        el.dropSub.textContent = `接收方：${getActiveTargetLabel()}（支持文件与文件夹）`;
      } else if (!state.activeId) {
        el.dropTitle.textContent = "请先选择接收对象";
        el.dropSub.textContent = "在左侧点击目标设备或群组后再拖入";
      } else {
        el.dropTitle.textContent = "当前目标不可发送";
        el.dropSub.textContent = "对方已离线或群内暂无在线成员";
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

    state.self = await invoke("get_self_info");
    renderSelf();
    applyGroups(await invoke("get_groups"));
    applyPeers(await invoke("get_peers"));
  }

  init().catch((err) => {
    console.error(err);
    toast(`初始化失败: ${err}`, "error", 8000);
  });
})();
