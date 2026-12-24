(() => {
  const GROUP_ALL_ID = "__all__";
  const GROUP_PREFIX = "group:";
  const COLORS = ["#2563eb", "#0891b2", "#059669", "#7c3aed", "#db2777", "#ea580c", "#4f46e5", "#0d9488"];
  const STATUS_RANK = { pending: 1, transferring: 2, completed: 3, declined: 3, cancelled: 3, failed: 3 };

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
    editingGroupId: null,
    ready: false,
  };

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
      r = { items: [], idx: new Map(), unread: 0 };
      state.rooms.set(id, r);
    }
    return r;
  }

  function roomPending(id) {
    const r = state.rooms.get(id);
    return r ? r.items.filter((x) => x.kind === "file" && !x.outgoing && x.status === "pending").length : 0;
  }

  function roomPreview(id) {
    const r = state.rooms.get(id);
    if (!r || !r.items.length) return null;
    const last = r.items[r.items.length - 1];
    return {
      text: last.kind === "file" ? `[${last.is_dir ? "文件夹" : "文件"}] ${last.file_name}` : last.text.replace(/\s+/g, " "),
      time: last.timestamp,
    };
  }

  function updateNavBadge() {
    let total = 0;
    for (const r of state.rooms.values()) total += r.unread || 0;
    el.navUnreadBadge.textContent = total > 99 ? "99+" : String(total);
    el.navUnreadBadge.classList.toggle("hidden", total === 0);
  }

  function nicMeta(nic) {
    const raw = `${nic?.name || ""} ${nic?.description || ""}`.toLowerCase();
    if (/^(ap|swlan|softap|wlan\d*ap)|hotspot|tether/.test(raw)) {
      return { kind: "hotspot", label: "热点" };
    }
    if (/^(tun|tap|wg|ppp|vpn|utun|clash|v2ray|tailscale|zerotier)|vpn/.test(raw)) {
      return { kind: "vpn", label: "VPN / 虚拟" };
    }
    if (/^(wlan|wifi|wlp)/.test(raw) || raw.includes("wi-fi")) {
      return { kind: "wifi", label: "Wi-Fi" };
    }
    if (/^(eth|enp|enx|rndis|usb)/.test(raw)) {
      return { kind: "eth", label: "有线 / USB" };
    }
    if (/^(rmnet|ccmni|pdp|wwan|lte|nr)/.test(raw)) {
      return { kind: "cell", label: "移动网络" };
    }
    if (nic?.is_virtual) {
      return { kind: "vpn", label: "虚拟网卡" };
    }
    return { kind: "other", label: "网络接口" };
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
            <span class="m-nic-name">自动（全部网卡）</span>
            <span class="m-nic-tags"><span class="m-nic-tag rec">推荐</span></span>
          </span>
          <span class="m-nic-sub">同时扫描并显示 ${ifaces.length} 个活跃网卡上的在线设备</span>
        </span>
        <span class="m-nic-radio" aria-hidden="true">${checkSvg}</span>
      </button>
    `];

    if (ifaces.length === 0) {
      items.push(`<div class="m-nic-empty">暂未检测到可用局域网网卡，请检查 Wi-Fi 或热点连接后点右上角刷新。</div>`);
    } else {
      for (const nic of ifaces) {
        const meta = nicMeta(nic);
        const isSel = nic.ip === sel;
        const cidr = nic.prefix_len ? `/${nic.prefix_len}` : "";
        const tags = [`<span class="m-nic-tag">${esc(meta.label)}</span>`];
        if (nic.is_virtual && meta.kind !== "vpn") {
          tags.push(`<span class="m-nic-tag virt">虚拟</span>`);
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
      el.nicCurrentBadge.textContent = "已锁定";
      el.nicCurrentBadge.classList.add("locked");
      el.settingNicDesc.textContent = `${label}（仅显示该网段）`;
    } else {
      el.nicCurrentLabel.textContent = `自动（全部网卡 · ${ifaces.length}）`;
      el.nicCurrentBadge.textContent = "全部";
      el.nicCurrentBadge.classList.remove("locked");
      el.settingNicDesc.textContent = `自动（全部网卡 · ${ifaces.length}）`;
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

  function renderSelf() {
    if (!state.self) return;
    el.selfName.textContent = state.self.name;
    el.selfAddr.textContent = `${state.self.primary_ip}:${state.self.tcp_port}`;
    el.settingNameVal.textContent = state.self.name;
    el.settingAddrVal.textContent = `${state.self.primary_ip}:${state.self.tcp_port}`;
    el.settingSaveDir.textContent = state.self.save_dir || "Download/LanDrop";
    el.filesDirText.textContent = state.self.save_dir || "Download/LanDrop";
    el.versionTag.textContent = `v${state.self.version || "0.4.0"}`;
    el.chkAutoAccept.checked = !!state.self.auto_accept;
    el.chkNotify.checked = state.self.notify_enabled !== false;
    renderNicControls();
  }

  function renderBadgeHtml(roomId) {
    const p = roomPending(roomId);
    if (p > 0) return `<span class="m-badge warn">${p}</span>`;
    const r = state.rooms.get(roomId);
    if (r && r.unread > 0) return `<span class="m-badge">${r.unread > 99 ? "99+" : r.unread}</span>`;
    return "";
  }

  function renderPeers() {
    const online = Array.from(state.peers.values());
    const groups = Array.from(state.groups.values());
    const parts = [];

    const allPrev = roomPreview(GROUP_ALL_ID);
    parts.push(`
      <div class="m-peer" data-room="${GROUP_ALL_ID}">
        <div class="m-avatar group-all">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
        </div>
        <div class="m-peer-body">
          <div class="m-peer-top">
            <span class="m-peer-name">全部在线设备</span>
            <span class="m-peer-time">${allPrev ? fmtTime(allPrev.time) : `${online.length} 台`}</span>
          </div>
          <div class="m-peer-sub">
            <span class="m-peer-preview">${allPrev ? esc(allPrev.text) : "群发消息、文件或文件夹给所有人"}</span>
            ${renderBadgeHtml(GROUP_ALL_ID)}
          </div>
        </div>
      </div>
    `);

    if (groups.length > 0) {
      parts.push(`<div class="m-section">我的群组 (${groups.length})</div>`);
      for (const g of groups) {
        const rid = GROUP_PREFIX + g.id;
        const prev = roomPreview(rid);
        const onlineOthers = (g.members || []).filter((m) => m !== state.self?.id && state.peers.has(m)).length;
        parts.push(`
          <div class="m-peer" data-room="${esc(rid)}">
            <div class="m-avatar group-custom">${esc(firstChar(g.name))}</div>
            <div class="m-peer-body">
              <div class="m-peer-top">
                <span class="m-peer-name">${esc(g.name)}</span>
                <span class="m-peer-time">${prev ? fmtTime(prev.time) : `${onlineOthers + 1}/${g.members.length}`}</span>
              </div>
              <div class="m-peer-sub">
                <span class="m-peer-preview">${prev ? esc(prev.text) : `${g.members.length} 位成员 · ${onlineOthers} 人在线`}</span>
                ${renderBadgeHtml(rid)}
              </div>
            </div>
          </div>
        `);
      }
    }

    parts.push(`<div class="m-section">在线设备 (${online.length})</div>`);
    if (online.length === 0) {
      parts.push(`
        <div class="m-empty">
          <div class="m-empty-title">正在搜索局域网设备...</div>
          <div class="m-empty-desc">请确保手机与电脑连接同一 Wi-Fi，且电脑防火墙已放行 LanDrop。</div>
          <button class="m-btn m-btn-primary" id="btnEmptyAdd">手动输入 IP 添加</button>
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
      offline.push(state.knownPeers.get(id) || { id, name: "离线设备" });
    }
    if (offline.length > 0) {
      parts.push(`<div class="m-section">离线会话</div>`);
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
                <span class="m-peer-preview">${prev ? esc(prev.text) : "已离线"}</span>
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
      el.receivedList.innerHTML = `<div class="m-empty"><div class="m-empty-title">暂无接收记录</div><div class="m-empty-desc">收到的文件和文件夹会保存在 Download/LanDrop。</div></div>`;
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
            <div class="m-file-size">${esc(`${it.from_name || "设备"} · ${it.is_dir ? `${it.file_count ?? 0} 个文件 · ` : ""}${fmtBytes(it.file_size)} · ${fmtTime(it.timestamp)}`)}</div>
          </div>
          <button class="m-btn m-btn-primary m-btn-sm" data-open-recv="${esc(it.save_path || "")}">打开</button>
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
      el.chatTitle.textContent = "全部在线设备";
      el.chatTag.className = `m-tag ${state.peers.size > 0 ? "" : "off"}`;
      el.chatTag.textContent = `${state.peers.size} 台在线`;
      el.chatSub.textContent = "消息与文件将同时发送给所有在线设备";
      el.btnManageGroup.classList.add("hidden");
    } else if (gid) {
      const g = state.groups.get(gid);
      if (!g) { closeChat(); return; }
      const onlineOthers = (g.members || []).filter((m) => m !== state.self?.id && state.peers.has(m)).length;
      el.chatTitle.textContent = g.name;
      el.chatTag.className = `m-tag ${onlineOthers > 0 ? "" : "off"}`;
      el.chatTag.textContent = `${onlineOthers + 1}/${g.members.length} 在线`;
      el.chatSub.textContent = `${g.members.length} 位成员`;
      el.btnManageGroup.classList.remove("hidden");
    } else {
      const p = state.peers.get(id);
      const known = p || state.knownPeers.get(id) || { name: "离线设备" };
      el.chatTitle.textContent = known.name;
      el.chatTag.className = `m-tag ${p ? "" : "off"}`;
      el.chatTag.textContent = p ? "在线" : "离线";
      el.chatSub.textContent = p ? `${p.os ? p.os + " · " : ""}${p.ip}:${p.tcp_port}` : "对方当前离线";
      el.btnManageGroup.classList.add("hidden");
    }
    const ok = canSendToActive();
    el.btnToggleDrawer.disabled = !ok;
    el.msgInput.disabled = !ok;
    el.btnSend.disabled = !ok;
  }

  function fileCardHtml(item) {
    const b = badgeInfo(item.file_name, item.is_dir);
    const pct = item.file_size > 0 ? Math.min(100, Math.round((item.transferred / item.file_size) * 100)) : item.status === "completed" ? 100 : 0;
    let statusTxt = "", cls = "", showProg = false, barCls = "", width = `${pct}%`;
    if (item.status === "pending") {
      if (item.outgoing) { statusTxt = "等待对方确认..."; showProg = true; barCls = "indet"; width = ""; }
      else { statusTxt = item.is_dir ? "等待确认接收文件夹" : "等待确认接收"; cls = "warn"; }
    } else if (item.status === "transferring") {
      statusTxt = `${item.outgoing ? "发送中" : "接收中"} ${pct}%${item.speed_bps > 0 ? " · " + fmtBytes(item.speed_bps) + "/s" : ""}`;
      showProg = true;
    } else if (item.status === "completed") {
      statusTxt = item.outgoing ? "发送完成" : "已保存"; cls = "ok"; showProg = true; barCls = "done"; width = "100%";
    } else if (item.status === "declined") {
      statusTxt = item.outgoing ? "对方已拒绝" : "已拒绝"; cls = "err";
    } else if (item.status === "cancelled") {
      statusTxt = item.error || "已取消"; cls = "err";
    } else if (item.status === "failed") {
      statusTxt = item.error || "传输失败"; cls = "err"; showProg = true; barCls = "err";
    }
    let btns = "";
    if (item.status === "pending" && !item.outgoing) {
      btns = `<button class="m-btn m-btn-ghost m-btn-sm" data-act="decline">拒绝</button><button class="m-btn m-btn-primary m-btn-sm" data-act="accept">接收</button>`;
    } else if (item.status === "pending" || item.status === "transferring") {
      btns = `<button class="m-btn m-btn-danger m-btn-sm" data-act="cancel">取消</button>`;
    } else if (item.status === "completed" && !item.outgoing && item.save_path) {
      btns = `<button class="m-btn m-btn-primary m-btn-sm" data-act="open">${item.is_dir ? "查看" : "打开"}</button>`;
    }
    const sizeLine = item.is_dir
      ? `${item.file_count ?? 0} 个文件 · ${item.status === "transferring" ? fmtBytes(item.transferred) + " / " : ""}${fmtBytes(item.file_size)}`
      : `${item.status === "transferring" ? fmtBytes(item.transferred) + " / " : ""}${fmtBytes(item.file_size)}`;
    const icon = b.isDir
      ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>`
      : esc(b.label);
    return {
      pendingIn: !item.outgoing && item.status === "pending",
      html: `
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
    const showSender = isGroupRoom(roomId) && (!item.outgoing || item.kind === "file");
    const senderText = item.outgoing ? `发给 ${item.peer_name || "设备"}` : (item.from_name || "设备");
    if (item.kind === "chat") {
      const meta = item.outgoing
        ? (item.status === "failed" ? `<span class="err">${esc(item.error || "失败")}</span>` : `<span>${esc(item.error || "已送达")}</span>`)
        : "";
      row.innerHTML = `${showSender ? `<div class="m-sender">${esc(senderText)}</div>` : ""}<div class="m-bubble">${esc(item.text)}</div><div class="m-meta"><span>${fmtTime(item.timestamp)}</span>${meta}</div>`;
    } else {
      const built = fileCardHtml(item);
      row.innerHTML = `${showSender ? `<div class="m-sender">${esc(senderText)}</div>` : ""}<div class="m-file-card ${built.pendingIn ? "pending-in" : ""}" data-tid="${esc(item.id)}" data-st="${esc(item.status)}">${built.html}</div><div class="m-meta"><span>${fmtTime(item.timestamp)}</span></div>`;
      row.querySelector(".m-file-card").addEventListener("click", (e) => onFileAction(e, item.id, roomId));
    }
    return row;
  }

  async function onFileAction(e, tid, roomId) {
    const btn = e.target.closest("[data-act]");
    if (!btn) return;
    const act = btn.dataset.act;
    const r = state.rooms.get(roomId);
    const it = r && r.idx.get(tid);
    try {
      if (act === "accept") { btn.disabled = true; await callNative("respond_file_offer", { transfer_id: tid, accept: true }); }
      else if (act === "decline") { btn.disabled = true; await callNative("respond_file_offer", { transfer_id: tid, accept: false }); }
      else if (act === "cancel") { btn.disabled = true; await callNative("cancel_transfer", { transfer_id: tid }); }
      else if (act === "open" && it && it.save_path) { await callNative("open_file", { path: it.save_path }); }
    } catch (err) {
      toast(String(err), "error");
    }
  }

  function renderMessages(scrollBottom = false) {
    const r = ensureRoom(state.activeId);
    el.messages.innerHTML = "";
    if (!r.items.length) {
      el.messages.innerHTML = `<div class="m-msg-empty">还没有消息记录<br/>输入文字聊天，或点击左下角「+」发送文件 / 文件夹</div>`;
      return;
    }
    const frag = document.createDocumentFragment();
    for (const it of r.items) frag.appendChild(createNode(it, state.activeId));
    el.messages.appendChild(frag);
    if (scrollBottom) el.messages.scrollTop = el.messages.scrollHeight;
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
        }
      }
      if (changedSt) renderPeers();
      return;
    }
    r.items.push(item);
    r.idx.set(item.id, item);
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
      toast(state.self.selected_nic ? `已切换网卡：${state.self.selected_nic}` : "已切换为自动（全部网卡）", "success", 2000);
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
  }

  function applyGroups(list) {
    state.groups.clear();
    for (const g of list || []) state.groups.set(g.id, g);
    renderPeers();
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

  function openGroupModal(groupId = null) {
    state.editingGroupId = groupId;
    el.groupErr.classList.add("hidden");
    const myId = state.self?.id || "";
    const g = groupId ? state.groups.get(groupId) : null;
    el.groupModalTitle.textContent = g ? "管理群组" : "创建群组";
    el.inputGroupName.value = g ? g.name : "";
    el.btnConfirmGroup.textContent = g ? "保存" : "创建";
    el.btnLeaveGroup.classList.toggle("hidden", !g);
    const chosen = new Set(g ? (g.members || []).filter((m) => m !== myId) : []);
    const candidates = new Map();
    for (const p of state.peers.values()) candidates.set(p.id, { id: p.id, name: p.name, sub: p.ip });
    if (g) {
      for (const mid of g.members || []) {
        if (mid === myId || candidates.has(mid)) continue;
        candidates.set(mid, { id: mid, name: (g.member_names && g.member_names[mid]) || "离线设备", sub: "离线" });
      }
    }
    const list = Array.from(candidates.values());
    el.groupMemberList.innerHTML = list.length
      ? list.map((m) => `<label class="m-member-opt"><input type="checkbox" value="${esc(m.id)}" ${chosen.has(m.id) ? "checked" : ""} /><span class="m-member-name">${esc(m.name)}</span><span class="m-member-sub">${esc(m.sub)}</span></label>`).join("")
      : `<div style="padding:18px;text-align:center;font-size:13px;color:#94a3b8">当前暂无其他在线设备</div>`;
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
      upsertItem(rid, { kind: "file", ...payload });
      if (!payload.outgoing && payload.status === "completed" && !wasDone) {
        state.received.push({ ...payload });
        renderReceived();
      }
    } else if (event === "transfers-created") {
      const rid = payload.roomId || state.activeId;
      for (const tr of payload.list || []) upsertItem(rid, { kind: "file", ...tr });
    } else if (event === "open-room") {
      if (payload.roomId) openChat(payload.roomId);
    } else if (event === "toast") {
      toast(payload.msg || "", payload.kind || "info");
    }
  };

  window.__handleAndroidBack = () => {
    for (const m of [el.nicModal, el.groupModal, el.addPeerModal, el.renameModal]) {
      if (!m.classList.contains("hidden")) { m.classList.add("hidden"); return true; }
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
      if (evt.status === "failed") toast(evt.error || "发送失败", "error");
    } catch (e) {
      toast(String(e), "error");
      el.msgInput.value = text;
    }
  }

  async function bootstrap() {
    try {
      state.self = await callNative("get_self_info");
      renderSelf();
      applyGroups(await callNative("get_groups"));
      applyPeers(await callNative("get_peers"));
      renderReceived();
      state.ready = true;
    } catch (e) {
      setTimeout(bootstrap, 400);
    }
  }

  // Bind UI
  document.querySelectorAll(".m-tab").forEach((b) => b.addEventListener("click", () => switchTab(b.dataset.tab)));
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
    toast("已重新扫描局域网", "info", 1500);
  });

  el.btnOpenNicSheet.addEventListener("click", openNicModal);
  el.btnOpenNicSheetSettings.addEventListener("click", openNicModal);
  el.btnRefreshNics.addEventListener("click", async () => {
    el.btnRefreshNics.classList.add("spinning");
    try {
      state.self = await callNative("refresh_peers");
      renderSelf();
      applyPeers(await callNative("get_peers"));
      toast("已刷新网卡列表", "info", 1400);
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
    toast(`已复制：${addr}`, "success", 1800);
  });

  const openDir = () => callNative("open_save_dir").catch((e) => toast(String(e), "error"));
  $("btnOpenDirTop").addEventListener("click", openDir);
  $("btnDirBanner").addEventListener("click", openDir);
  $("btnOpenDirSettings").addEventListener("click", openDir);

  el.chkAutoAccept.addEventListener("change", async () => {
    const ok = await callNative("set_auto_accept", { enabled: el.chkAutoAccept.checked });
    if (state.self) state.self.auto_accept = ok;
    toast(ok ? "已开启自动接收" : "已改为手动确认接收", "info", 1600);
  });
  el.chkNotify.addEventListener("change", async () => {
    const ok = await callNative("set_notify_enabled", { enabled: el.chkNotify.checked });
    if (state.self) state.self.notify_enabled = ok;
    toast(ok ? "已开启消息通知" : "已关闭消息通知", "info", 1600);
  });
  $("btnQuitApp").addEventListener("click", () => callNative("quit_app"));

  $("btnBack").addEventListener("click", closeChat);
  el.btnManageGroup.addEventListener("click", () => {
    const gid = extractGroupId(state.activeId);
    if (gid) openGroupModal(gid);
  });
  $("btnClearChat").addEventListener("click", () => {
    if (!state.activeId) return;
    state.rooms.set(state.activeId, { items: [], idx: new Map(), unread: 0 });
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
  $("actPasteClipboard").addEventListener("click", async () => {
    el.attachDrawer.classList.add("hidden");
    if (!state.activeId || !canSendToActive()) return;
    try {
      const res = await callNative("read_clipboard_image");
      if (res && res.kind === "uri" && res.uri) {
        const list = await callNative("send_clipboard_uri", { room_id: state.activeId, uri: res.uri });
        for (const tr of list || []) upsertItem(state.activeId, { kind: "file", ...tr });
      } else if (res && res.kind === "text" && res.text) {
        el.msgInput.value += res.text;
        el.msgInput.focus();
      } else {
        toast("剪贴板里没有可粘贴的内容", "info", 1800);
      }
    } catch (e) {
      toast(String(e), "error");
    }
  });

  el.msgInput.addEventListener("input", () => {
    el.msgInput.style.height = "auto";
    el.msgInput.style.height = `${Math.min(112, el.msgInput.scrollHeight)}px`;
  });
  el.msgInput.addEventListener("focus", () => el.attachDrawer.classList.add("hidden"));
  el.msgInput.addEventListener("paste", async (e) => {
    const cd = e.clipboardData;
    if (!cd || !cd.items) return;
    for (const it of Array.from(cd.items)) {
      if (it.kind === "file" && it.type && it.type.startsWith("image/")) {
        e.preventDefault();
        const f = it.getAsFile();
        if (!f || !state.activeId || !canSendToActive()) return;
        const reader = new FileReader();
        reader.onload = async () => {
          const b64 = String(reader.result || "").split(",")[1] || "";
          try {
            const list = await callNative("save_pasted_image_send", { room_id: state.activeId, base64: b64, mime: f.type });
            for (const tr of list || []) upsertItem(state.activeId, { kind: "file", ...tr });
          } catch (err) { toast(String(err), "error"); }
        };
        reader.readAsDataURL(f);
        return;
      }
    }
  });
  el.btnSend.addEventListener("click", sendText);

  $("btnConfirmRename").addEventListener("click", async () => {
    const v = el.inputRename.value.trim();
    if (!v) { el.renameErr.textContent = "名称不能为空"; el.renameErr.classList.remove("hidden"); return; }
    try {
      const updated = await callNative("rename_device", { name: v });
      if (state.self) state.self.name = updated;
      renderSelf();
      el.renameModal.classList.add("hidden");
      toast(`已改名为「${updated}」`, "success");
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
    if (!ip) { el.addPeerErr.textContent = "请输入 IP 地址"; el.addPeerErr.classList.remove("hidden"); return; }
    el.btnConfirmAddPeer.disabled = true;
    el.btnConfirmAddPeer.textContent = "连接中...";
    try {
      const p = await callNative("add_peer_manual", { ip, port });
      state.peers.set(p.id, p);
      state.knownPeers.set(p.id, p);
      el.addPeerModal.classList.add("hidden");
      openChat(p.id);
      toast(`已连接「${p.name}」`, "success");
    } catch (e) {
      el.addPeerErr.textContent = String(e);
      el.addPeerErr.classList.remove("hidden");
    } finally {
      el.btnConfirmAddPeer.disabled = false;
      el.btnConfirmAddPeer.textContent = "连接";
    }
  });

  $("btnConfirmGroup").addEventListener("click", async () => {
    const name = el.inputGroupName.value.trim();
    const memberIds = Array.from(el.groupMemberList.querySelectorAll('input:checked')).map((c) => c.value);
    if (!name) { el.groupErr.textContent = "请输入群组名称"; el.groupErr.classList.remove("hidden"); return; }
    if (!memberIds.length) { el.groupErr.textContent = "请至少选择 1 台其他设备"; el.groupErr.classList.remove("hidden"); return; }
    try {
      const g = state.editingGroupId
        ? await callNative("update_group", { group_id: state.editingGroupId, name, member_ids: memberIds })
        : await callNative("create_group", { name, member_ids: memberIds });
      state.groups.set(g.id, g);
      el.groupModal.classList.add("hidden");
      openChat(GROUP_PREFIX + g.id);
      toast(state.editingGroupId ? "群组已更新" : "群组已创建", "success");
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
    toast("已退出群组", "info");
  });

  bootstrap();
})();
