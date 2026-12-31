use crate::config::{save_config, AppConfig};
use crate::network::{ip_matches_interface, list_active_interfaces_for, list_interfaces, same_subnet, NetInterface};
use crate::protocol::{sanitize_device_name, GroupInfo};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::HashMap;
use std::fs::File;
use std::net::Ipv4Addr;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, RwLock};
use std::time::{Duration, Instant};
use tokio::sync::{broadcast, oneshot, Mutex as AsyncMutex, Notify};

pub trait EventSink: Send + Sync + 'static {
    fn emit(&self, event: &str, payload: serde_json::Value);
}

#[derive(Default)]
pub struct NoopSink;
impl EventSink for NoopSink {
    fn emit(&self, _event: &str, _payload: serde_json::Value) {}
}

pub struct CancelHandle {
    cancelled: AtomicBool,
    notify: Notify,
}

impl CancelHandle {
    pub fn new() -> Self {
        Self {
            cancelled: AtomicBool::new(false),
            notify: Notify::new(),
        }
    }

    pub fn cancel(&self) {
        if !self.cancelled.swap(true, Ordering::SeqCst) {
            self.notify.notify_waiters();
        }
    }

    pub fn is_cancelled(&self) -> bool {
        self.cancelled.load(Ordering::SeqCst)
    }

    pub async fn cancelled(&self) {
        if self.is_cancelled() {
            return;
        }
        let notified = self.notify.notified();
        tokio::pin!(notified);
        notified.as_mut().enable();
        if self.is_cancelled() {
            return;
        }
        notified.await;
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SelfInfo {
    pub id: String,
    pub name: String,
    pub os: String,
    pub tcp_port: u16,
    pub discovery_port: u16,
    pub local_ips: Vec<String>,
    pub primary_ip: String,
    pub interfaces: Vec<NetInterface>,
    pub selected_nic: Option<String>,
    pub save_dir: String,
    pub auto_accept: bool,
    pub close_to_tray: bool,
    pub notify_enabled: bool,
    pub notify_supported: bool,
    pub auto_start: bool,
    pub is_primary: bool,
    pub config_path: String,
    pub version: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PeerInfo {
    pub id: String,
    pub name: String,
    pub os: String,
    pub ip: String,
    #[serde(default)]
    pub ips: Vec<String>,
    pub tcp_port: u16,
    pub manual: bool,
    #[serde(skip)]
    pub user_manual: bool,
    #[serde(skip)]
    pub verified_ip: Option<String>,
    #[serde(skip)]
    pub last_udp_src: Option<String>,
    #[serde(skip, default = "Instant::now")]
    pub last_seen: Instant,
}

pub enum OfferPreDecision {
    Accepted,
    Declined,
    Cancelled,
}

const BATCH_DECISION_TTL: Duration = Duration::from_secs(600);

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatEvent {
    pub id: String,
    pub peer_id: String,
    pub from_id: String,
    pub from_name: String,
    pub text: String,
    pub is_group: bool,
    #[serde(default)]
    pub group_id: Option<String>,
    pub outgoing: bool,
    pub timestamp: i64,
    pub status: String,
    pub error: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub delivered_count: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub total_count: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub offline_count: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TransferEvent {
    pub id: String,
    pub peer_id: String,
    pub peer_name: String,
    pub from_id: String,
    pub from_name: String,
    pub file_name: String,
    pub file_size: u64,
    #[serde(default)]
    pub is_dir: bool,
    #[serde(default)]
    pub file_count: Option<u64>,
    pub is_group: bool,
    #[serde(default)]
    pub group_id: Option<String>,
    pub outgoing: bool,
    pub status: String,
    pub transferred: u64,
    pub speed_bps: u64,
    pub save_path: Option<String>,
    pub timestamp: i64,
    pub error: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub batch_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub batch_index: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub batch_total: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub target_count: Option<u32>,
}

pub fn ipv4_priority(ip: &str) -> u8 {
    let Ok(addr) = ip.parse::<Ipv4Addr>() else {
        return 0;
    };
    let o = addr.octets();
    if addr.is_loopback() {
        5
    } else if o[0] == 192 && o[1] == 168 {
        4
    } else if o[0] == 10 {
        3
    } else if o[0] == 172 && (16..=31).contains(&o[1]) {
        2
    } else if o[0] == 100 && (64..=127).contains(&o[1]) {
        2
    } else if addr.is_link_local() || (o[0] == 198 && (o[1] == 18 || o[1] == 19)) {
        0
    } else {
        1
    }
}

/// 本机网卡自身的 IP（非回环）不可能是对端地址：VMware NAT 等环境可能把对端广播
/// 以本机另一块网卡的源 IP 送回，若当候选会把本机 IP 误判为对端（导致连到自己）。
pub(crate) fn is_local_non_loopback(ip: &str, local_ifaces: &[NetInterface]) -> bool {
    let Ok(v4) = ip.trim().parse::<Ipv4Addr>() else {
        return false;
    };
    if v4.is_loopback() || v4.is_unspecified() {
        return false;
    }
    local_ifaces
        .iter()
        .any(|i| i.ip.parse::<Ipv4Addr>().ok() == Some(v4))
}

fn score_candidate_ip(
    ip: &str,
    verified_ip: Option<&str>,
    last_udp_src: Option<&str>,
    local_ifaces: &[NetInterface],
    selected_nic: Option<&str>,
) -> i32 {
    let mut score: i32 = ipv4_priority(ip) as i32;
    if verified_ip == Some(ip) {
        score += 120;
    }
    if let Ok(addr) = ip.parse::<Ipv4Addr>() {
        if addr.is_loopback() {
            score += 45;
        } else {
            for iface in local_ifaces {
                if same_subnet(addr, iface) {
                    if selected_nic == Some(iface.ip.as_str()) {
                        score += 70;
                    } else if !iface.is_virtual {
                        score += 60;
                    } else if iface.is_vpn {
                        score += 40;
                    } else {
                        score += 30;
                    }
                    break;
                }
            }
        }
    }
    if last_udp_src == Some(ip) {
        score += 10;
    }
    score
}

fn merge_and_rank_ips(
    existing: &[String],
    incoming: &[String],
    verified_ip: Option<&str>,
    last_udp_src: Option<&str>,
    local_ifaces: &[NetInterface],
    selected_nic: Option<&str>,
) -> Vec<String> {
    let mut list: Vec<String> = Vec::with_capacity(existing.len() + incoming.len() + 2);
    let all_local = list_interfaces();
    for ip in incoming.iter().chain(existing.iter()) {
        let trimmed = ip.trim();
        if trimmed.is_empty() || trimmed == "0.0.0.0" {
            continue;
        }
        if is_local_non_loopback(trimmed, &all_local) {
            continue;
        }
        if let Ok(v4) = trimmed.parse::<Ipv4Addr>() {
            if v4.is_unspecified() || v4.is_multicast() || v4.is_broadcast() {
                continue;
            }
        }
        if !list.iter().any(|x| x == trimmed) {
            list.push(trimmed.to_string());
        }
    }
    list.sort_by(|a, b| {
        let sa = score_candidate_ip(a, verified_ip, last_udp_src, local_ifaces, selected_nic);
        let sb = score_candidate_ip(b, verified_ip, last_udp_src, local_ifaces, selected_nic);
        sb.cmp(&sa).then_with(|| a.cmp(b))
    });
    list.truncate(12);
    list
}

pub struct AppState {
    pub id: String,
    pub os: String,
    pub tcp_port: u16,
    pub discovery_port: u16,
    pub is_primary: bool,
    config_path: Option<PathBuf>,
    name: RwLock<String>,
    save_dir: RwLock<PathBuf>,
    selected_nic: RwLock<Option<String>>,
    auto_accept: AtomicBool,
    close_to_tray: AtomicBool,
    notify_enabled: AtomicBool,
    auto_start: AtomicBool,
    peers: RwLock<HashMap<String, PeerInfo>>,
    groups: RwLock<HashMap<String, GroupInfo>>,
    pending_offers: RwLock<HashMap<String, (Option<String>, oneshot::Sender<bool>)>>,
    cancellations: RwLock<HashMap<String, (Option<String>, Arc<CancelHandle>)>>,
    batch_decisions: RwLock<HashMap<String, (bool, Instant)>>,
    cancelled_batches: RwLock<HashMap<String, Instant>>,
    known_files: RwLock<HashMap<String, PathBuf>>,
    pub save_lock: AsyncMutex<()>,
    pub announce_notify: Arc<Notify>,
    pub rebind_notify: Arc<Notify>,
    stopped: AtomicBool,
    sink: Arc<dyn EventSink>,
    events: broadcast::Sender<(String, serde_json::Value)>,
    _lock_file: Mutex<Option<File>>,
}

impl AppState {
    #[allow(clippy::too_many_arguments)]
    pub fn new(
        id: String,
        name: String,
        os: String,
        tcp_port: u16,
        discovery_port: u16,
        save_dir: PathBuf,
        auto_accept: bool,
        selected_nic: Option<String>,
        close_to_tray: bool,
        notify_enabled: bool,
        auto_start: bool,
        initial_groups: Vec<GroupInfo>,
        is_primary: bool,
        config_path: Option<PathBuf>,
        lock_file: Option<File>,
        sink: Arc<dyn EventSink>,
    ) -> Self {
        let mut group_map = HashMap::new();
        for g in initial_groups {
            if !g.id.trim().is_empty() {
                group_map.insert(g.id.clone(), g);
            }
        }
        Self {
            id,
            os,
            tcp_port,
            discovery_port,
            is_primary,
            config_path,
            name: RwLock::new(name),
            save_dir: RwLock::new(save_dir),
            selected_nic: RwLock::new(selected_nic),
            auto_accept: AtomicBool::new(auto_accept),
            close_to_tray: AtomicBool::new(close_to_tray),
            notify_enabled: AtomicBool::new(notify_enabled),
            auto_start: AtomicBool::new(auto_start),
            peers: RwLock::new(HashMap::new()),
            groups: RwLock::new(group_map),
            pending_offers: RwLock::new(HashMap::new()),
            cancellations: RwLock::new(HashMap::new()),
            batch_decisions: RwLock::new(HashMap::new()),
            cancelled_batches: RwLock::new(HashMap::new()),
            known_files: RwLock::new(HashMap::new()),
            save_lock: AsyncMutex::new(()),
            announce_notify: Arc::new(Notify::new()),
            rebind_notify: Arc::new(Notify::new()),
            stopped: AtomicBool::new(false),
            sink,
            events: broadcast::channel(512).0,
            _lock_file: Mutex::new(lock_file),
        }
    }

    pub fn name(&self) -> String {
        self.name.read().unwrap().clone()
    }

    pub fn save_dir(&self) -> PathBuf {
        self.save_dir.read().unwrap().clone()
    }

    pub fn selected_nic(&self) -> Option<String> {
        self.selected_nic.read().unwrap().clone()
    }

    pub fn auto_accept(&self) -> bool {
        self.auto_accept.load(Ordering::Relaxed)
    }

    pub fn close_to_tray(&self) -> bool {
        self.close_to_tray.load(Ordering::Relaxed)
    }

    pub fn notify_enabled(&self) -> bool {
        self.notify_enabled.load(Ordering::Relaxed)
    }

    pub fn auto_start(&self) -> bool {
        self.auto_start.load(Ordering::Relaxed)
    }

    pub fn stop(&self) {
        self.stopped.store(true, Ordering::SeqCst);
        self.announce_notify.notify_waiters();
        self.rebind_notify.notify_waiters();
    }

    pub fn is_stopped(&self) -> bool {
        self.stopped.load(Ordering::SeqCst)
    }

    fn persist_if_primary(&self) {
        if !self.is_primary {
            return;
        }
        let Some(ref path) = self.config_path else {
            return;
        };
        let cfg = AppConfig {
            device_id: self.id.clone(),
            device_name: self.name(),
            save_dir: self.save_dir(),
            auto_accept: self.auto_accept(),
            selected_nic: self.selected_nic(),
            close_to_tray: self.close_to_tray(),
            notify_enabled: self.notify_enabled(),
            auto_start: self.auto_start(),
            groups: self.list_groups(),
        };
        let _ = save_config(path, &cfg);
    }

    pub fn set_name(&self, raw: &str) -> Result<String, String> {
        let clean = sanitize_device_name(raw)?;
        *self.name.write().unwrap() = clean.clone();
        self.persist_if_primary();
        self.announce_notify.notify_one();
        Ok(clean)
    }

    pub fn set_save_dir(&self, dir: PathBuf) -> Result<String, String> {
        if dir.as_os_str().is_empty() {
            return Err("保存目录不能为空".to_string());
        }
        std::fs::create_dir_all(&dir).map_err(|e| format!("无法创建保存目录: {e}"))?;
        let display = dir.to_string_lossy().to_string();
        *self.save_dir.write().unwrap() = dir;
        self.persist_if_primary();
        Ok(display)
    }

    pub fn set_auto_accept(&self, enabled: bool) -> bool {
        self.auto_accept.store(enabled, Ordering::Relaxed);
        self.persist_if_primary();
        enabled
    }

    pub fn set_close_to_tray(&self, enabled: bool) -> bool {
        self.close_to_tray.store(enabled, Ordering::Relaxed);
        self.persist_if_primary();
        enabled
    }

    pub fn set_notify_enabled(&self, enabled: bool) -> bool {
        self.notify_enabled.store(enabled, Ordering::Relaxed);
        self.persist_if_primary();
        enabled
    }

    pub fn set_auto_start(&self, enabled: bool) -> bool {
        self.auto_start.store(enabled, Ordering::Relaxed);
        self.persist_if_primary();
        enabled
    }

    pub fn set_selected_nic(&self, ip: Option<String>, persist: bool) -> Option<String> {
        let normalized = ip
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());
        *self.selected_nic.write().unwrap() = normalized.clone();
        if persist {
            self.persist_if_primary();
        }
        normalized
    }

    pub fn prune_peers_for_selected_nic(&self) {
        let selected = self.selected_nic();
        let active_iface = selected
            .as_deref()
            .and_then(|sel| list_active_interfaces_for(Some(sel)).into_iter().next());
        {
            let mut map = self.peers.write().unwrap();
            if let Some(ref iface) = active_iface {
                map.retain(|_, p| {
                    p.ips
                        .iter()
                        .chain(std::iter::once(&p.ip))
                        .filter_map(|s| s.parse::<Ipv4Addr>().ok())
                        .any(|addr| ip_matches_interface(addr, iface))
                });
            } else if selected.is_some() {
                map.clear();
            }
            for p in map.values_mut() {
                p.verified_ip = None;
            }
        }
        self.rerank_all_peers();
        self.emit_peers();
    }

    pub fn rerank_all_peers(&self) {
        let selected = self.selected_nic();
        let local_ifaces = list_active_interfaces_for(selected.as_deref());
        let mut changed = false;
        {
            let mut map = self.peers.write().unwrap();
            for p in map.values_mut() {
                let ranked = merge_and_rank_ips(
                    &p.ips,
                    &[],
                    p.verified_ip.as_deref(),
                    p.last_udp_src.as_deref(),
                    &local_ifaces,
                    selected.as_deref(),
                );
                if let Some(best) = ranked.first() {
                    if &p.ip != best {
                        p.ip = best.clone();
                        changed = true;
                    }
                }
                p.ips = ranked;
            }
        }
        if changed {
            self.emit_peers();
        }
    }

    pub fn self_info(&self, interfaces: Vec<NetInterface>) -> SelfInfo {
        let selected = self.selected_nic();
        let local_ips: Vec<String> = if interfaces.is_empty() {
            vec!["127.0.0.1".to_string()]
        } else {
            interfaces.iter().map(|i| i.ip.clone()).collect()
        };
        let primary_ip = selected
            .as_deref()
            .filter(|sel| local_ips.iter().any(|ip| ip == sel))
            .map(ToString::to_string)
            .unwrap_or_else(|| local_ips[0].clone());

        SelfInfo {
            id: self.id.clone(),
            name: self.name(),
            os: self.os.clone(),
            tcp_port: self.tcp_port,
            discovery_port: self.discovery_port,
            local_ips,
            primary_ip,
            interfaces,
            selected_nic: selected,
            save_dir: self.save_dir().to_string_lossy().to_string(),
            auto_accept: self.auto_accept(),
            close_to_tray: self.close_to_tray(),
            notify_enabled: self.notify_enabled(),
            notify_supported: crate::notify::supports_notifications(),
            auto_start: self.auto_start(),
            is_primary: self.is_primary,
            config_path: self
                .config_path
                .as_ref()
                .map(|p| p.to_string_lossy().to_string())
                .unwrap_or_default(),
            version: env!("CARGO_PKG_VERSION").to_string(),
        }
    }

    pub fn emit(&self, event: &str, payload: serde_json::Value) {
        let _ = self.events.send((event.to_string(), payload.clone()));
        self.sink.emit(event, payload);
    }

    pub fn subscribe_events(&self) -> broadcast::Receiver<(String, serde_json::Value)> {
        self.events.subscribe()
    }

    pub fn emit_peers(&self) {
        let list = self.list_peers();
        self.emit("peers-updated", json!(list));
    }

    pub fn emit_groups(&self) {
        let list = self.list_groups();
        self.emit("groups-updated", json!(list));
    }

    pub fn list_groups(&self) -> Vec<GroupInfo> {
        let peers = self.peers.read().unwrap();
        let my_name = self.name();
        let mut list: Vec<GroupInfo> = self
            .groups
            .read()
            .unwrap()
            .values()
            .cloned()
            .map(|mut g| {
                g.member_names.insert(self.id.clone(), my_name.clone());
                for mid in &g.members {
                    if let Some(p) = peers.get(mid) {
                        g.member_names.insert(mid.clone(), p.name.clone());
                    }
                }
                g
            })
            .collect();
        list.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()).then(a.id.cmp(&b.id)));
        list
    }

    pub fn get_group(&self, id: &str) -> Option<GroupInfo> {
        self.groups.read().unwrap().get(id).cloned()
    }

    pub fn upsert_group(&self, mut group: GroupInfo) -> GroupInfo {
        if !group.members.iter().any(|m| m == &self.id) {
            group.members.insert(0, self.id.clone());
        }
        let mut dedup = Vec::with_capacity(group.members.len());
        for m in group.members {
            if !m.trim().is_empty() && !dedup.iter().any(|x| x == &m) {
                dedup.push(m);
            }
        }
        group.members = dedup;
        group.member_names.insert(self.id.clone(), self.name());
        {
            let peers = self.peers.read().unwrap();
            for mid in &group.members {
                if let Some(p) = peers.get(mid) {
                    group.member_names.insert(mid.clone(), p.name.clone());
                }
            }
        }
        let saved = group.clone();
        self.groups.write().unwrap().insert(group.id.clone(), group);
        self.persist_if_primary();
        self.emit_groups();
        saved
    }

    pub fn ensure_group_stub(
        &self,
        group_id: &str,
        group_name: Option<&str>,
        sender_id: &str,
        sender_name: &str,
    ) {
        if group_id.trim().is_empty() {
            return;
        }
        let mut changed = false;
        {
            let mut map = self.groups.write().unwrap();
            match map.get_mut(group_id) {
                Some(existing) => {
                    if let Some(gn) = group_name.filter(|s| !s.trim().is_empty()) {
                        if existing.name != gn {
                            existing.name = gn.to_string();
                            changed = true;
                        }
                    }
                    if !sender_id.is_empty() && !existing.members.iter().any(|m| m == sender_id) {
                        existing.members.push(sender_id.to_string());
                        changed = true;
                    }
                    if !sender_id.is_empty() && !sender_name.is_empty() {
                        existing
                            .member_names
                            .insert(sender_id.to_string(), sender_name.to_string());
                    }
                }
                None => {
                    let mut members = vec![self.id.clone()];
                    let mut names = HashMap::new();
                    names.insert(self.id.clone(), self.name());
                    if !sender_id.is_empty() && sender_id != self.id {
                        members.push(sender_id.to_string());
                        if !sender_name.is_empty() {
                            names.insert(sender_id.to_string(), sender_name.to_string());
                        }
                    }
                    map.insert(
                        group_id.to_string(),
                        GroupInfo {
                            id: group_id.to_string(),
                            name: group_name
                                .filter(|s| !s.trim().is_empty())
                                .unwrap_or("局域网群组")
                                .to_string(),
                            members,
                            member_names: names,
                            creator_id: sender_id.to_string(),
                        },
                    );
                    changed = true;
                }
            }
        }
        if changed {
            self.persist_if_primary();
            self.emit_groups();
        }
    }

    pub fn remove_group(&self, group_id: &str) -> Option<GroupInfo> {
        let removed = self.groups.write().unwrap().remove(group_id);
        if removed.is_some() {
            self.persist_if_primary();
            self.emit_groups();
        }
        removed
    }

    pub fn remove_group_member(&self, group_id: &str, member_id: &str) {
        let mut changed = false;
        {
            let mut map = self.groups.write().unwrap();
            if let Some(g) = map.get_mut(group_id) {
                let before = g.members.len();
                g.members.retain(|m| m != member_id);
                if g.members.len() != before {
                    changed = true;
                }
            }
        }
        if changed {
            self.persist_if_primary();
            self.emit_groups();
        }
    }

    pub fn filter_peer_for_nic(mut peer: PeerInfo, active_iface: Option<&NetInterface>) -> Option<PeerInfo> {
        let Some(iface) = active_iface else {
            return Some(peer);
        };
        let mut matched: Vec<String> = Vec::new();
        let mut loopback: Vec<String> = Vec::new();
        for raw in std::iter::once(&peer.ip).chain(peer.ips.iter()) {
            let Ok(v4) = raw.parse::<Ipv4Addr>() else {
                continue;
            };
            if !ip_matches_interface(v4, iface) {
                continue;
            }
            let s = v4.to_string();
            if v4.is_loopback() {
                if !loopback.contains(&s) {
                    loopback.push(s);
                }
            } else if !matched.contains(&s) {
                matched.push(s);
            }
        }
        matched.extend(loopback);
        if matched.is_empty() {
            return None;
        }
        peer.ip = matched[0].clone();
        peer.ips = matched;
        Some(peer)
    }

    pub fn list_peers(&self) -> Vec<PeerInfo> {
        let selected = self.selected_nic();
        let active_iface = selected
            .as_deref()
            .and_then(|sel| list_active_interfaces_for(Some(sel)).into_iter().next());
        if selected.is_some() && active_iface.is_none() {
            return Vec::new();
        }
        let mut list: Vec<PeerInfo> = self
            .peers
            .read()
            .unwrap()
            .values()
            .cloned()
            .filter_map(|p| Self::filter_peer_for_nic(p, active_iface.as_ref()))
            .collect();
        list.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()).then(a.id.cmp(&b.id)));
        list
    }

    pub fn get_peer(&self, id: &str) -> Option<PeerInfo> {
        let selected = self.selected_nic();
        let active_iface = selected
            .as_deref()
            .and_then(|sel| list_active_interfaces_for(Some(sel)).into_iter().next());
        if selected.is_some() && active_iface.is_none() {
            return None;
        }
        let raw = self.peers.read().unwrap().get(id).cloned()?;
        Self::filter_peer_for_nic(raw, active_iface.as_ref())
    }

    /// Returns `(is_new, changed)`.
    #[allow(clippy::too_many_arguments)]
    pub fn upsert_peer(
        &self,
        id: String,
        name: String,
        os: String,
        observed_ip: String,
        advertised_ips: Vec<String>,
        tcp_port: u16,
        from_manual: bool,
        tcp_verified: bool,
    ) -> (bool, bool) {
        if id == self.id || id.is_empty() || tcp_port == 0 {
            return (false, false);
        }
        let selected = self.selected_nic();
        let local_ifaces = list_active_interfaces_for(selected.as_deref());
        let observed_is_local = is_local_non_loopback(observed_ip.trim(), &list_interfaces());
        let mut incoming_ips = Vec::with_capacity(advertised_ips.len() + 1);
        if !observed_ip.trim().is_empty() {
            incoming_ips.push(observed_ip.trim().to_string());
        }
        incoming_ips.extend(advertised_ips);

        let now = Instant::now();
        let (is_new, changed) = {
            let mut map = self.peers.write().unwrap();
            match map.get_mut(&id) {
                Some(existing) => {
                    let mut changed = false;
                    if !name.is_empty() && existing.name != name {
                        existing.name = name;
                        changed = true;
                    }
                    if !os.is_empty() && existing.os != os {
                        existing.os = os;
                        changed = true;
                    }
                    if existing.tcp_port != tcp_port {
                        existing.tcp_port = tcp_port;
                        changed = true;
                    }
                    if tcp_verified && !observed_is_local && !observed_ip.is_empty() {
                        existing.verified_ip = Some(observed_ip.clone());
                    } else if !from_manual && !observed_is_local && !observed_ip.is_empty() {
                        existing.last_udp_src = Some(observed_ip.clone());
                    }

                    let ranked = merge_and_rank_ips(
                        &existing.ips,
                        &incoming_ips,
                        existing.verified_ip.as_deref(),
                        existing.last_udp_src.as_deref(),
                        &local_ifaces,
                        selected.as_deref(),
                    );
                    if let Some(best) = ranked.first() {
                        if &existing.ip != best {
                            existing.ip = best.clone();
                            changed = true;
                        }
                    }
                    if !from_manual && !existing.user_manual && !tcp_verified && existing.manual {
                        existing.manual = false;
                        changed = true;
                    }
                    if from_manual && tcp_verified {
                        existing.user_manual = true;
                        existing.manual = true;
                    }
                    existing.ips = ranked;
                    existing.last_seen = now;
                    (false, changed)
                }
                None => {
                    let verified = if tcp_verified && !observed_is_local && !observed_ip.is_empty() {
                        Some(observed_ip.clone())
                    } else {
                        None
                    };
                    let udp_src = if !from_manual && !tcp_verified && !observed_is_local && !observed_ip.is_empty() {
                        Some(observed_ip.clone())
                    } else {
                        None
                    };
                    let ranked = merge_and_rank_ips(
                        &[],
                        &incoming_ips,
                        verified.as_deref(),
                        udp_src.as_deref(),
                        &local_ifaces,
                        selected.as_deref(),
                    );
                    let Some(best) = ranked.first().cloned() else {
                        return (false, false);
                    };
                    if best.is_empty() {
                        return (false, false);
                    }
                    map.insert(
                        id.clone(),
                        PeerInfo {
                            id,
                            name,
                            os,
                            ip: best,
                            ips: ranked,
                            tcp_port,
                            manual: from_manual,
                            user_manual: from_manual && tcp_verified,
                            verified_ip: verified,
                            last_udp_src: udp_src,
                            last_seen: now,
                        },
                    );
                    (true, true)
                }
            }
        };

        if is_new || changed {
            self.emit_peers();
        }
        (is_new, changed)
    }

    pub fn mark_peer_verified_ip(&self, peer_id: &str, ip: &str) {
        if is_local_non_loopback(ip, &list_interfaces()) {
            return;
        }
        let selected = self.selected_nic();
        let local_ifaces = list_active_interfaces_for(selected.as_deref());
        let mut changed = false;
        {
            let mut map = self.peers.write().unwrap();
            if let Some(p) = map.get_mut(peer_id) {
                p.verified_ip = Some(ip.to_string());
                p.last_seen = Instant::now();
                let ranked = merge_and_rank_ips(
                    &p.ips,
                    &[ip.to_string()],
                    Some(ip),
                    p.last_udp_src.as_deref(),
                    &local_ifaces,
                    selected.as_deref(),
                );
                if p.ip != ip {
                    p.ip = ip.to_string();
                    changed = true;
                }
                p.ips = ranked;
            }
        }
        if changed {
            self.emit_peers();
        }
    }

    pub fn clear_peer_verified_ip(&self, peer_id: &str) {
        if let Some(p) = self.peers.write().unwrap().get_mut(peer_id) {
            p.verified_ip = None;
        }
    }

    pub fn remove_peer(&self, id: &str) -> bool {
        let removed = self.peers.write().unwrap().remove(id).is_some();
        if removed {
            self.emit_peers();
        }
        removed
    }

    pub fn stale_non_manual_peer_ids(&self, idle_threshold: Duration) -> Vec<String> {
        let now = Instant::now();
        let selected = self.selected_nic();
        let active_iface = selected
            .as_deref()
            .and_then(|sel| list_active_interfaces_for(Some(sel)).into_iter().next());
        if selected.is_some() && active_iface.is_none() {
            return Vec::new();
        }
        self.peers
            .read()
            .unwrap()
            .values()
            .filter(|p| {
                !p.manual
                    && now.saturating_duration_since(p.last_seen) >= idle_threshold
                    && Self::filter_peer_for_nic((*p).clone(), active_iface.as_ref()).is_some()
            })
            .map(|p| p.id.clone())
            .collect()
    }

    pub fn prune_stale_peers(&self, ttl: Duration) -> bool {
        let now = Instant::now();
        let removed = {
            let mut map = self.peers.write().unwrap();
            let before = map.len();
            map.retain(|_, p| p.manual || now.saturating_duration_since(p.last_seen) <= ttl);
            map.len() != before
        };
        if removed {
            self.emit_peers();
        }
        removed
    }

    pub fn is_batch_cancelled(&self, batch_id: &str) -> bool {
        let now = Instant::now();
        let mut cancelled = self.cancelled_batches.write().unwrap();
        cancelled.retain(|_, ts| now.saturating_duration_since(*ts) <= BATCH_DECISION_TTL);
        cancelled.contains_key(batch_id)
    }

    pub fn register_offer_or_decide(
        &self,
        transfer_id: String,
        batch_id: Option<String>,
        tx: oneshot::Sender<bool>,
    ) -> Option<OfferPreDecision> {
        let now = Instant::now();
        // Consistent lock order: cancelled_batches -> batch_decisions -> pending_offers
        let mut cancelled = self.cancelled_batches.write().unwrap();
        cancelled.retain(|_, ts| now.saturating_duration_since(*ts) <= BATCH_DECISION_TTL);
        let mut decisions = self.batch_decisions.write().unwrap();
        decisions.retain(|_, (_, ts)| now.saturating_duration_since(*ts) <= BATCH_DECISION_TTL);
        if let Some(ref bid) = batch_id {
            if cancelled.contains_key(bid) {
                return Some(OfferPreDecision::Cancelled);
            }
            if let Some((accept, _)) = decisions.get(bid) {
                return Some(if *accept {
                    OfferPreDecision::Accepted
                } else {
                    OfferPreDecision::Declined
                });
            }
        }
        let mut pending = self.pending_offers.write().unwrap();
        pending.insert(transfer_id, (batch_id, tx));
        None
    }

    pub fn register_offer(&self, transfer_id: String, tx: oneshot::Sender<bool>) {
        self.pending_offers
            .write()
            .unwrap()
            .insert(transfer_id, (None, tx));
    }

    pub fn take_offer(&self, transfer_id: &str) -> Option<oneshot::Sender<bool>> {
        self.pending_offers
            .write()
            .unwrap()
            .remove(transfer_id)
            .map(|(_, tx)| tx)
    }

    pub fn respond_offer(&self, transfer_id: &str, accept: bool) -> Result<(), String> {
        let tx = self
            .take_offer(transfer_id)
            .ok_or_else(|| "该文件请求已过期或已处理".to_string())?;
        tx.send(accept).map_err(|_| "传输连接已关闭".to_string())
    }

    pub fn respond_batch_offer(&self, batch_id: &str, accept: bool) -> usize {
        if batch_id.trim().is_empty() {
            return 0;
        }
        let now = Instant::now();
        let senders: Vec<oneshot::Sender<bool>> = {
            let mut decisions = self.batch_decisions.write().unwrap();
            decisions.retain(|_, (_, ts)| now.saturating_duration_since(*ts) <= BATCH_DECISION_TTL);
            decisions.insert(batch_id.to_string(), (accept, now));
            let mut pending = self.pending_offers.write().unwrap();
            let keys: Vec<String> = pending
                .iter()
                .filter(|(_, (bid, _))| bid.as_deref() == Some(batch_id))
                .map(|(k, _)| k.clone())
                .collect();
            let mut out = Vec::with_capacity(keys.len());
            for k in keys {
                if let Some((_, tx)) = pending.remove(&k) {
                    out.push(tx);
                }
            }
            out
        };
        let mut count = 0usize;
        for tx in senders {
            if tx.send(accept).is_ok() {
                count += 1;
            }
        }
        count
    }

    pub fn register_cancel(&self, transfer_id: String) -> Arc<CancelHandle> {
        self.register_cancel_with_batch(transfer_id, None)
    }

    pub fn register_cancel_with_batch(
        &self,
        transfer_id: String,
        batch_id: Option<String>,
    ) -> Arc<CancelHandle> {
        let handle = Arc::new(CancelHandle::new());
        let pre_cancelled = if let Some(ref bid) = batch_id {
            self.is_batch_cancelled(bid)
        } else {
            false
        };
        if pre_cancelled {
            handle.cancel();
        }
        self.cancellations
            .write()
            .unwrap()
            .insert(transfer_id, (batch_id, handle.clone()));
        handle
    }

    pub fn remove_cancel(&self, transfer_id: &str) {
        self.cancellations.write().unwrap().remove(transfer_id);
    }

    pub fn cancel_transfer(&self, transfer_id: &str) -> bool {
        if let Some(tx) = self.take_offer(transfer_id) {
            let _ = tx.send(false);
            return true;
        }
        if let Some((_, handle)) = self.cancellations.read().unwrap().get(transfer_id).cloned() {
            handle.cancel();
            return true;
        }
        false
    }

    pub fn cancel_batch(&self, batch_id: &str) -> usize {
        if batch_id.trim().is_empty() {
            return 0;
        }
        let now = Instant::now();
        let (senders, handles): (Vec<oneshot::Sender<bool>>, Vec<Arc<CancelHandle>>) = {
            let mut cancelled = self.cancelled_batches.write().unwrap();
            cancelled.retain(|_, ts| now.saturating_duration_since(*ts) <= BATCH_DECISION_TTL);
            cancelled.insert(batch_id.to_string(), now);
            let mut pending = self.pending_offers.write().unwrap();
            let pending_keys: Vec<String> = pending
                .iter()
                .filter(|(_, (bid, _))| bid.as_deref() == Some(batch_id))
                .map(|(k, _)| k.clone())
                .collect();
            let mut senders = Vec::with_capacity(pending_keys.len());
            for k in pending_keys {
                if let Some((_, tx)) = pending.remove(&k) {
                    senders.push(tx);
                }
            }
            let cancels = self.cancellations.read().unwrap();
            let handles = cancels
                .values()
                .filter(|(bid, _)| bid.as_deref() == Some(batch_id))
                .map(|(_, h)| h.clone())
                .collect();
            (senders, handles)
        };
        let mut count = 0usize;
        for tx in senders {
            if tx.send(false).is_ok() {
                count += 1;
            }
        }
        for h in handles {
            h.cancel();
            count += 1;
        }
        count
    }

    pub fn record_known_file(&self, path: &Path) {
        if let Ok(canon) = std::fs::canonicalize(path) {
            let key = path.to_string_lossy().to_string();
            let canon_key = canon.to_string_lossy().to_string();
            let mut map = self.known_files.write().unwrap();
            map.insert(key, path.to_path_buf());
            map.insert(canon_key, path.to_path_buf());
        } else {
            self.known_files
                .write()
                .unwrap()
                .insert(path.to_string_lossy().to_string(), path.to_path_buf());
        }
    }

    pub fn resolve_allowed_file(&self, raw: &str) -> Option<PathBuf> {
        if let Some(p) = self.known_files.read().unwrap().get(raw).cloned() {
            if p.exists() {
                return Some(p);
            }
        }
        let candidate = PathBuf::from(raw);
        let save_dir = self.save_dir();
        if let (Ok(canon_file), Ok(canon_dir)) = (
            std::fs::canonicalize(&candidate),
            std::fs::canonicalize(&save_dir),
        ) {
            if canon_file.starts_with(&canon_dir) && candidate.exists() {
                return Some(candidate);
            }
        }
        None
    }
}
