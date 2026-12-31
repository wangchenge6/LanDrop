#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use lan_drop::autostart;
use lan_drop::cli;
use lan_drop::clipboard::{self, StagedItem};
use lan_drop::config::{self, current_os};
use lan_drop::firewall::{self, FirewallStatus};
use lan_drop::network::{self, list_interfaces, DiscoveryConfig, NetInterface};
use lan_drop::notify;
use lan_drop::ops;
use lan_drop::protocol::{
    normalize_windows_path, sanitize_device_name, GroupInfo, DEFAULT_DISCOVERY_PORT,
    DEFAULT_TCP_PORT,
};
use lan_drop::state::{AppState, ChatEvent, EventSink, PeerInfo, SelfInfo};
use lan_drop::transfer::{
    self, bind_tcp_listener, connect_peer_manual, notify_group_leave, notify_rename_to_peers,
    sync_group_to_members,
};
use serde_json::json;
use std::collections::HashMap;
#[cfg(not(target_os = "windows"))]
use std::process::Command;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::Arc;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{
    AppHandle, DragDropEvent, Emitter, Manager, State, UserAttentionType, WindowEvent,
};
use uuid::Uuid;

const TRAY_ID: &str = "main-tray";
const APP_ICON_PNG: &[u8] = include_bytes!("../icons/128x128.png");

struct TauriSink(AppHandle);

impl EventSink for TauriSink {
    fn emit(&self, event: &str, payload: serde_json::Value) {
        let _ = self.0.emit(event, payload);
    }
}

struct RuntimeFlags {
    quitting: AtomicBool,
    unread: AtomicU32,
    tray_available: AtomicBool,
}

impl RuntimeFlags {
    fn new(tray_available: bool) -> Self {
        Self {
            quitting: AtomicBool::new(false),
            unread: AtomicU32::new(0),
            tray_available: AtomicBool::new(tray_available),
        }
    }
}

fn show_and_focus_main(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.show();
        let _ = win.unminimize();
        let _ = win.set_focus();
    }
}

/// 单实例 IPC + 本地 CLI 桥接：本机再次启动时通过 `instance.ipc` 里的端口唤醒已有窗口；
/// `LanDrop cli ...` 也走这个端口，把操作转发给正在运行的 GUI。
fn start_instance_ipc(cfg_dir: std::path::PathBuf, handle: AppHandle) {
    let Ok(listener) = std::net::TcpListener::bind(("127.0.0.1", 0)) else {
        return;
    };
    let Ok(addr) = listener.local_addr() else {
        return;
    };
    let _ = std::fs::write(cfg_dir.join("instance.ipc"), addr.port().to_string());
    std::thread::spawn(move || {
        for stream in listener.incoming() {
            let Ok(stream) = stream else {
                continue;
            };
            let handle = handle.clone();
            std::thread::spawn(move || handle_ipc_connection(stream, handle));
        }
    });
}

fn handle_ipc_connection(mut stream: std::net::TcpStream, handle: AppHandle) {
    use std::io::{BufRead, BufReader, Write};
    use std::time::Duration;

    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(30)));
    let mut reader = match stream.try_clone() {
        Ok(s) => BufReader::new(s),
        Err(_) => return,
    };
    let mut line = String::new();
    if reader.read_line(&mut line).is_err() {
        return;
    }
    let line = line.trim();
    if line.is_empty() {
        return;
    }
    if line == "SHOW" {
        std::thread::spawn(move || {
            // 主实例可能刚启动、窗口尚未创建，短暂重试直到窗口可用。
            for _ in 0..50 {
                if handle.get_webview_window("main").is_some() {
                    show_and_focus_main(&handle);
                    let _ = handle.emit("window-focused", json!({}));
                    return;
                }
                std::thread::sleep(Duration::from_millis(100));
            }
        });
        return;
    }

    let req: serde_json::Value = match serde_json::from_str(line) {
        Ok(v) => v,
        Err(e) => {
            let resp = json!({ "ok": false, "error": format!("无效的 IPC 请求: {e}") });
            let _ = writeln!(stream, "{resp}");
            let _ = stream.flush();
            return;
        }
    };
    let Some(app_state) = handle.try_state::<Arc<AppState>>() else {
        let resp = json!({ "ok": false, "error": "LanDrop 仍在启动中，请稍后重试" });
        let _ = writeln!(stream, "{resp}");
        let _ = stream.flush();
        return;
    };
    let state = app_state.inner().clone();
    let cmd = req.get("cmd").and_then(|v| v.as_str()).unwrap_or("");
    match cmd {
        "snapshot" => {
            let resp = json!({
                "ok": true,
                "self": state.self_info(list_interfaces()),
                "peers": state.list_peers(),
                "groups": state.list_groups(),
            });
            let _ = writeln!(stream, "{resp}");
        }
        "send_text" => {
            let peer_id = req
                .get("peer_id")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let text = req
                .get("text")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let resp = if peer_id.is_empty() {
                json!({ "ok": false, "error": "缺少 peer_id" })
            } else {
                match tauri::async_runtime::block_on(ops::send_text_to(state, peer_id, text)) {
                    Ok(evt) => ops::send_text_response(evt),
                    Err(e) => json!({ "ok": false, "error": e }),
                }
            };
            let _ = writeln!(stream, "{resp}");
        }
        "send_files" => {
            let peer_id = req
                .get("peer_id")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let paths: Vec<String> = req
                .get("paths")
                .and_then(|v| v.as_array())
                .map(|a| {
                    a.iter()
                        .filter_map(|v| v.as_str().map(ToString::to_string))
                        .collect()
                })
                .unwrap_or_default();
            let wait = req.get("wait").and_then(|v| v.as_bool()).unwrap_or(true);
            let timeout_secs = req
                .get("timeout_secs")
                .and_then(|v| v.as_u64())
                .unwrap_or(300);
            let resp = if peer_id.is_empty() || paths.is_empty() {
                json!({ "ok": false, "error": "缺少 peer_id 或 paths" })
            } else {
                let rx = state.subscribe_events();
                match tauri::async_runtime::block_on(ops::send_files_to(
                    state.clone(),
                    peer_id,
                    paths,
                )) {
                    Ok(ops::SendFilesResult {
                        transfers: initial,
                        errors,
                    }) => {
                        let (transfers, timed_out) = if wait && !initial.is_empty() {
                            let dur = if timeout_secs == 0 {
                                Duration::from_secs(60 * 60 * 24 * 7)
                            } else {
                                Duration::from_secs(timeout_secs)
                            };
                            tauri::async_runtime::block_on(ops::wait_transfers(
                                rx, &initial, dur,
                            ))
                        } else {
                            (initial, false)
                        };
                        ops::send_files_response(errors, transfers, timed_out, wait)
                    }
                    Err(e) => json!({ "ok": false, "error": e }),
                }
            };
            let _ = writeln!(stream, "{resp}");
        }
        "listen" => {
            let once = req.get("once").and_then(|v| v.as_bool()).unwrap_or(false);
            let timeout_secs = req
                .get("timeout_secs")
                .and_then(|v| v.as_u64())
                .unwrap_or(60);
            handle_ipc_listen(stream, state, once, timeout_secs);
            return;
        }
        other => {
            let resp = json!({ "ok": false, "error": format!("未知的 IPC 命令: {other}") });
            let _ = writeln!(stream, "{resp}");
        }
    }
    let _ = stream.flush();
}

fn handle_ipc_listen(
    mut stream: std::net::TcpStream,
    state: Arc<AppState>,
    once: bool,
    timeout_secs: u64,
) {
    use std::io::Write;
    use std::time::{Duration, Instant};

    let mut rx = state.subscribe_events();
    let deadline = if timeout_secs == 0 {
        None
    } else {
        Some(Instant::now() + Duration::from_secs(timeout_secs))
    };
    tauri::async_runtime::block_on(async move {
        loop {
            let recv = match deadline {
                Some(dl) => {
                    let rem = dl.saturating_duration_since(Instant::now());
                    if rem.is_zero() {
                        break;
                    }
                    match tokio::time::timeout(rem, rx.recv()).await {
                        Err(_) => break,
                        Ok(r) => r,
                    }
                }
                None => rx.recv().await,
            };
            match recv {
                Ok((event, payload)) => {
                    if let Some(data) = ops::listen_event_payload(&event, &payload) {
                        let line = json!({ "event": event, "data": data });
                        if writeln!(stream, "{line}")
                            .and_then(|_| stream.flush())
                            .is_err()
                        {
                            break;
                        }
                        if once {
                            break;
                        }
                    }
                }
                Err(tokio::sync::broadcast::error::RecvError::Lagged(_)) => continue,
                Err(tokio::sync::broadcast::error::RecvError::Closed) => break,
            }
        }
    });
}

fn refresh_tray_and_title(app: &AppHandle) {
    let Some(state) = app.try_state::<Arc<AppState>>() else {
        return;
    };
    let unread = app
        .try_state::<Arc<RuntimeFlags>>()
        .map(|f| f.unread.load(Ordering::Relaxed))
        .unwrap_or(0);

    let name = state.name();
    let tooltip = if unread > 0 {
        format!("LanDrop - {name}（{unread} 条未读）")
    } else {
        format!("LanDrop - {name}")
    };
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let _ = tray.set_tooltip(Some(&tooltip));
    }

    if let Some(win) = app.get_webview_window("main") {
        let base = if state.is_primary {
            "LanDrop - 局域网快传".to_string()
        } else {
            format!("LanDrop - {} (:{})", name, state.tcp_port)
        };
        let title = if unread > 0 {
            format!("({unread}) {base}")
        } else {
            base
        };
        let _ = win.set_title(&title);
    }
}

fn quit_app(app: &AppHandle) {
    if let Some(flags) = app.try_state::<Arc<RuntimeFlags>>() {
        flags.quitting.store(true, Ordering::SeqCst);
    }
    if let Some(tray) = app.remove_tray_by_id(TRAY_ID) {
        drop(tray);
    }
    app.exit(0);
}

#[tauri::command]
fn get_self_info(state: State<'_, Arc<AppState>>) -> SelfInfo {
    state.self_info(list_interfaces())
}

#[tauri::command]
fn get_interfaces() -> Vec<NetInterface> {
    list_interfaces()
}

#[tauri::command]
async fn select_interface(
    state: State<'_, Arc<AppState>>,
    ip: Option<String>,
) -> Result<SelfInfo, String> {
    let normalized = ip.map(|s| s.trim().to_string()).filter(|s| !s.is_empty());
    let ifaces = list_interfaces();
    if let Some(ref target_ip) = normalized {
        if !ifaces.iter().any(|i| &i.ip == target_ip) {
            return Err("所选网卡当前不可用或已断开，请刷新后再试".to_string());
        }
    }

    let prev = state.selected_nic();
    if prev != normalized {
        let st_bye = state.inner().clone();
        let cfg = DiscoveryConfig::with_port(st_bye.discovery_port);
        let _ = tokio::task::spawn_blocking(move || {
            network::send_bye_sync(&st_bye, &cfg);
        })
        .await;

        state.set_selected_nic(normalized, true);
        state.prune_peers_for_selected_nic();
        state.rebind_notify.notify_waiters();
        tokio::time::sleep(std::time::Duration::from_millis(60)).await;
        state.announce_notify.notify_one();
    } else {
        state.prune_peers_for_selected_nic();
        state.announce_notify.notify_one();
    }

    Ok(state.self_info(ifaces))
}

#[tauri::command]
fn get_peers(state: State<'_, Arc<AppState>>) -> Vec<PeerInfo> {
    state.list_peers()
}

#[tauri::command]
fn get_groups(state: State<'_, Arc<AppState>>) -> Vec<GroupInfo> {
    state.list_groups()
}

#[tauri::command]
async fn create_group(
    state: State<'_, Arc<AppState>>,
    name: String,
    member_ids: Vec<String>,
) -> Result<GroupInfo, String> {
    let clean_name = sanitize_device_name(&name).map_err(|_| "群组名称不能为空".to_string())?;
    let mut members = vec![state.id.clone()];
    for mid in member_ids {
        let m = mid.trim().to_string();
        if !m.is_empty() && !members.iter().any(|x| x == &m) {
            members.push(m);
        }
    }
    if members.len() < 2 {
        return Err("请至少选择 1 台其他设备加入群组".to_string());
    }

    let mut member_names = HashMap::new();
    member_names.insert(state.id.clone(), state.name());
    for mid in &members {
        if let Some(p) = state.get_peer(mid) {
            member_names.insert(mid.clone(), p.name);
        }
    }

    let group = GroupInfo {
        id: Uuid::new_v4().to_string(),
        name: clean_name,
        members,
        member_names,
        creator_id: state.id.clone(),
    };
    let saved = state.upsert_group(group);
    let _ = sync_group_to_members(state.inner().clone(), saved.clone(), Vec::new()).await;
    Ok(saved)
}

#[tauri::command]
async fn update_group(
    state: State<'_, Arc<AppState>>,
    group_id: String,
    name: String,
    member_ids: Vec<String>,
) -> Result<GroupInfo, String> {
    let clean_name = sanitize_device_name(&name).map_err(|_| "群组名称不能为空".to_string())?;
    let existing = state
        .get_group(&group_id)
        .ok_or_else(|| "群组不存在或已退出".to_string())?;

    let mut members = vec![state.id.clone()];
    for mid in member_ids {
        let m = mid.trim().to_string();
        if !m.is_empty() && !members.iter().any(|x| x == &m) {
            members.push(m);
        }
    }
    if members.len() < 2 {
        return Err("群组内至少需要包含 1 台其他设备".to_string());
    }

    let removed_members: Vec<String> = existing
        .members
        .iter()
        .filter(|m| !members.iter().any(|x| x == *m))
        .cloned()
        .collect();

    let mut member_names = existing.member_names.clone();
    member_names.insert(state.id.clone(), state.name());
    for mid in &members {
        if let Some(p) = state.get_peer(mid) {
            member_names.insert(mid.clone(), p.name);
        }
    }

    let updated = GroupInfo {
        id: existing.id,
        name: clean_name,
        members,
        member_names,
        creator_id: existing.creator_id,
    };
    let saved = state.upsert_group(updated);
    let _ = sync_group_to_members(state.inner().clone(), saved.clone(), removed_members).await;
    Ok(saved)
}

#[tauri::command]
async fn leave_group(state: State<'_, Arc<AppState>>, group_id: String) -> Result<(), String> {
    let Some(removed) = state.remove_group(&group_id) else {
        return Ok(());
    };
    notify_group_leave(state.inner().clone(), removed).await;
    Ok(())
}

#[tauri::command]
async fn rename_device(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    name: String,
) -> Result<String, String> {
    let updated = state.set_name(&name)?;
    notify_rename_to_peers(state.inner().clone());
    refresh_tray_and_title(&app);
    Ok(updated)
}

#[tauri::command]
fn refresh_peers(state: State<'_, Arc<AppState>>) {
    state.rerank_all_peers();
    state.announce_notify.notify_one();
    state.emit_peers();
    state.emit_groups();
}

#[tauri::command]
fn set_auto_accept(state: State<'_, Arc<AppState>>, enabled: bool) -> bool {
    state.set_auto_accept(enabled)
}

#[tauri::command]
fn set_close_to_tray(state: State<'_, Arc<AppState>>, enabled: bool) -> bool {
    state.set_close_to_tray(enabled)
}

#[tauri::command]
fn set_notify_enabled(state: State<'_, Arc<AppState>>, enabled: bool) -> bool {
    state.set_notify_enabled(enabled)
}

#[tauri::command]
fn set_auto_start(state: State<'_, Arc<AppState>>, enabled: bool) -> Result<bool, String> {
    let actual = autostart::set_auto_start(enabled)?;
    Ok(state.set_auto_start(actual))
}

#[tauri::command]
fn update_unread_count(
    app: AppHandle,
    flags: State<'_, Arc<RuntimeFlags>>,
    count: u32,
) {
    flags.unread.store(count, Ordering::Relaxed);
    refresh_tray_and_title(&app);
}

#[tauri::command]
async fn check_firewall_status(state: State<'_, Arc<AppState>>) -> Result<FirewallStatus, String> {
    let tcp_port = state.tcp_port;
    let udp_port = state.discovery_port;
    tauri::async_runtime::spawn_blocking(move || firewall::check_firewall_status(tcp_port, udp_port))
        .await
        .map_err(|e| format!("检测防火墙失败: {e}"))
}

#[tauri::command]
async fn repair_firewall(state: State<'_, Arc<AppState>>) -> Result<FirewallStatus, String> {
    let tcp_port = state.tcp_port;
    let udp_port = state.discovery_port;
    let st = state.inner().clone();
    let res = tauri::async_runtime::spawn_blocking(move || firewall::repair_firewall(tcp_port, udp_port))
        .await
        .map_err(|e| format!("修复防火墙失败: {e}"))??;
    st.announce_notify.notify_one();
    Ok(res)
}

#[tauri::command]
fn trigger_notification(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    title: String,
    body: String,
    room_id: String,
    force_sound_only: Option<bool>,
) {
    if !notify::supports_notifications() || !state.notify_enabled() {
        return;
    }

    if force_sound_only.unwrap_or(false) {
        notify::play_subtle_beep();
        return;
    }

    let (is_visible, is_focused) = app
        .get_webview_window("main")
        .map(|w| {
            let vis = w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(false);
            let foc = w.is_focused().unwrap_or(false);
            (vis, foc)
        })
        .unwrap_or((false, false));

    if is_visible && is_focused {
        notify::play_subtle_beep();
        return;
    }

    if let Some(win) = app.get_webview_window("main") {
        if win.is_visible().unwrap_or(false) {
            let _ = win.request_user_attention(Some(UserAttentionType::Informational));
        }
    }

    let app_clone = app.clone();
    notify::show_notification(title, body, false, move || {
        show_and_focus_main(&app_clone);
        let _ = app_clone.emit("open-room", json!({ "roomId": room_id }));
    });
}

#[tauri::command]
async fn pick_save_dir(state: State<'_, Arc<AppState>>) -> Result<Option<String>, String> {
    let current = state.save_dir();
    let _ = std::fs::create_dir_all(&current);
    let picked = rfd::AsyncFileDialog::new()
        .set_title("选择接收文件保存目录")
        .set_directory(&current)
        .pick_folder()
        .await;
    match picked {
        Some(handle) => {
            let updated = state.set_save_dir(handle.path().to_path_buf())?;
            Ok(Some(updated))
        }
        None => Ok(None),
    }
}

#[tauri::command]
async fn pick_files() -> Vec<String> {
    let picked = rfd::AsyncFileDialog::new()
        .set_title("选择要发送的任意文件")
        .pick_files()
        .await;
    picked
        .unwrap_or_default()
        .into_iter()
        .map(|h| h.path().to_string_lossy().to_string())
        .collect()
}

#[tauri::command]
async fn pick_folders() -> Vec<String> {
    let picked = rfd::AsyncFileDialog::new()
        .set_title("选择要发送的文件夹")
        .pick_folders()
        .await;
    picked
        .unwrap_or_default()
        .into_iter()
        .map(|h| h.path().to_string_lossy().to_string())
        .collect()
}

#[tauri::command]
fn read_clipboard_items() -> Vec<StagedItem> {
    let paths = clipboard::read_clipboard_paths();
    clipboard::inspect_paths(&paths)
}

#[tauri::command]
fn save_pasted_image(bytes: Vec<u8>, mime: String) -> Result<StagedItem, String> {
    clipboard::save_pasted_image(&bytes, &mime)
}

#[tauri::command]
async fn add_peer_manual(
    state: State<'_, Arc<AppState>>,
    ip: String,
    port: u16,
) -> Result<PeerInfo, String> {
    connect_peer_manual(state.inner().clone(), ip, port).await
}

#[tauri::command]
fn remove_peer(state: State<'_, Arc<AppState>>, peer_id: String) -> bool {
    state.remove_peer(&peer_id)
}

#[tauri::command]
async fn send_message(
    state: State<'_, Arc<AppState>>,
    peer_id: String,
    text: String,
) -> Result<ChatEvent, String> {
    ops::send_text_to(state.inner().clone(), peer_id, text).await
}

#[tauri::command]
async fn send_files(
    state: State<'_, Arc<AppState>>,
    peer_id: String,
    paths: Vec<String>,
) -> Result<ops::SendFilesResult, String> {
    ops::send_files_to(state.inner().clone(), peer_id, paths).await
}

#[tauri::command]
fn respond_file_offer(
    state: State<'_, Arc<AppState>>,
    transfer_id: String,
    accept: bool,
) -> Result<(), String> {
    state.respond_offer(&transfer_id, accept)
}

#[tauri::command]
fn respond_batch_offer(
    state: State<'_, Arc<AppState>>,
    batch_id: String,
    accept: bool,
) -> usize {
    state.respond_batch_offer(&batch_id, accept)
}

#[tauri::command]
fn cancel_transfer(state: State<'_, Arc<AppState>>, transfer_id: String) -> bool {
    state.cancel_transfer(&transfer_id)
}

#[tauri::command]
fn cancel_batch(state: State<'_, Arc<AppState>>, batch_id: String) -> usize {
    state.cancel_batch(&batch_id)
}

#[tauri::command]
fn open_save_dir(state: State<'_, Arc<AppState>>) -> Result<(), String> {
    let dir = normalize_windows_path(&state.save_dir());
    std::fs::create_dir_all(&dir).map_err(|e| format!("无法创建目录: {e}"))?;
    open_path_in_os(&dir, false)
}

#[tauri::command]
fn open_file(state: State<'_, Arc<AppState>>, path: String) -> Result<(), String> {
    let allowed = state
        .resolve_allowed_file(&path)
        .ok_or_else(|| "文件不存在或不在允许范围内".to_string())?;
    open_path_in_os(&allowed, false)
}

#[tauri::command]
fn reveal_in_folder(state: State<'_, Arc<AppState>>, path: String) -> Result<(), String> {
    if let Some(allowed) = state.resolve_allowed_file(&path) {
        return open_path_in_os(&allowed, true);
    }
    let dir = normalize_windows_path(&state.save_dir());
    if dir.exists() {
        open_path_in_os(&dir, false)
    } else {
        Err("文件已移动或被删除，且接收目录不存在".to_string())
    }
}

#[tauri::command]
fn update_platform() -> String {
    lan_drop::update::platform_tag()
}

#[tauri::command]
async fn install_update(url: String, file_name: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        lan_drop::update::download_and_install(&url, &file_name)
    })
    .await
    .map_err(|e| format!("更新任务异常: {e}"))?
}

/// 读取 GitHub API 等文本接口（自动走本机代理，失败回退直连）
#[tauri::command]
async fn github_fetch(url: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || lan_drop::update::fetch_text(&url, 8, 25))
        .await
        .map_err(|e| format!("网络请求异常: {e}"))?
}

/// 用系统默认浏览器打开外部链接（仅允许 http/https，避免被当成任意命令执行器）
#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    let trimmed = url.trim();
    if !(trimmed.starts_with("https://") || trimmed.starts_with("http://")) {
        return Err("只允许打开 http/https 链接".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        // 直接调用 ShellExecuteW，不经过 cmd，避免弹出命令行窗口。
        use windows::core::PCWSTR;
        use windows::Win32::UI::Shell::ShellExecuteW;
        use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

        let op = to_wide_null("open");
        let target = to_wide_null(trimmed);
        let hinst = unsafe {
            ShellExecuteW(
                None,
                PCWSTR(op.as_ptr()),
                PCWSTR(target.as_ptr()),
                None,
                None,
                SW_SHOWNORMAL,
            )
        };
        if (hinst.0 as isize) <= 32 {
            return Err(format!("打开浏览器失败（错误码 {}）", hinst.0 as isize));
        }
        return Ok(());
    }

    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(trimmed)
            .spawn()
            .map_err(|e| format!("打开浏览器失败: {e}"))?;
        return Ok(());
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open")
            .arg(trimmed)
            .spawn()
            .map_err(|e| format!("打开浏览器失败（需要 xdg-utils）: {e}"))?;
        return Ok(());
    }

    #[allow(unreachable_code)]
    Ok(())
}

#[cfg(target_os = "windows")]
fn to_wide_null(s: &str) -> Vec<u16> {
    use std::os::windows::ffi::OsStrExt;
    std::ffi::OsStr::new(s).encode_wide().chain(std::iter::once(0)).collect()
}

#[cfg(target_os = "windows")]
fn shell_execute_open(path: &std::path::Path) -> Result<(), String> {
    use windows::core::PCWSTR;
    use windows::Win32::UI::Shell::ShellExecuteW;
    use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

    let clean = normalize_windows_path(path);
    let op = to_wide_null("open");
    let target = to_wide_null(&clean.to_string_lossy());
    let hinst = unsafe {
        ShellExecuteW(
            None,
            PCWSTR(op.as_ptr()),
            PCWSTR(target.as_ptr()),
            None,
            None,
            SW_SHOWNORMAL,
        )
    };
    if (hinst.0 as isize) <= 32 {
        return Err(format!("打开失败（错误码 {}）: {}", hinst.0 as isize, clean.display()));
    }
    Ok(())
}

fn open_path_in_os(path: &std::path::Path, reveal: bool) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let clean = normalize_windows_path(path);
        if !clean.exists() {
            return Err(format!("路径不存在: {}", clean.display()));
        }
        if !reveal {
            return shell_execute_open(&clean);
        }

        // Run SHParseDisplayName + SHOpenFolderAndSelectItems on a dedicated STA thread
        // so COM never collides with WebView2 and Explorer never falls back to C:\Documents.
        let target = clean.clone();
        let res = std::thread::spawn(move || -> Result<(), String> {
            use windows::core::PCWSTR;
            use windows::Win32::System::Com::{
                CoInitializeEx, CoTaskMemFree, CoUninitialize, COINIT_APARTMENTTHREADED,
            };
            use windows::Win32::UI::Shell::Common::ITEMIDLIST;
            use windows::Win32::UI::Shell::{SHOpenFolderAndSelectItems, SHParseDisplayName};

            let wide = to_wide_null(&target.to_string_lossy());
            let com_hr = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) };
            let mut pidl: *mut ITEMIDLIST = std::ptr::null_mut();
            let parse_res = unsafe {
                SHParseDisplayName(PCWSTR(wide.as_ptr()), None, &mut pidl, 0, None)
            };
            let result = if parse_res.is_ok() && !pidl.is_null() {
                let open_res = unsafe { SHOpenFolderAndSelectItems(pidl, None, 0) };
                unsafe { CoTaskMemFree(Some(pidl.cast())) };
                open_res.map_err(|e| e.to_string())
            } else {
                Err(parse_res
                    .err()
                    .map(|e| e.to_string())
                    .unwrap_or_else(|| "无法解析目录项".to_string()))
            };
            if com_hr.is_ok() {
                unsafe { CoUninitialize() };
            }
            result
        })
        .join()
        .map_err(|_| "打开目录线程异常".to_string())?;

        match res {
            Ok(()) => Ok(()),
            Err(_) => {
                // Fall back to opening the actual parent directory (or folder itself) directly.
                let fallback = if clean.is_dir() {
                    clean.as_path()
                } else {
                    clean.parent().unwrap_or(clean.as_path())
                };
                shell_execute_open(fallback)
            }
        }
    }
    #[cfg(target_os = "macos")]
    {
        let mut cmd = Command::new("open");
        if reveal {
            cmd.arg("-R");
        }
        cmd.arg(path);
        cmd.spawn().map_err(|e| format!("打开失败: {e}"))?;
        Ok(())
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let target = if reveal {
            path.parent().unwrap_or(path)
        } else {
            path
        };
        // 某些环境（Live 镜像 / 精简桌面）里 xdg-open 可能把目录交给浏览器打开；
        // 目录优先直接调用常见文件管理器，找不到再回退 xdg-open。
        if target.is_dir() {
            for fm in ["nautilus", "dolphin", "thunar", "pcmanfm", "nemo", "caja"] {
                if let Ok(mut child) = Command::new(fm).arg(target).spawn() {
                    let _ = child.try_wait();
                    return Ok(());
                }
            }
        }
        Command::new("xdg-open")
            .arg(target)
            .spawn()
            .map_err(|e| format!("打开失败: {e}"))?;
        Ok(())
    }
}

/// Linux 上托盘依赖 libappindicator-sys：库不存在时它是 dlopen 失败直接 panic，
/// 而 release 构建是 `panic = "abort"`，catch_unwind 兜不住，进程会直接被打死
/// （AppImage 在精简版 Ubuntu / 服务器系统上双击“没反应”就是这个原因）。
/// 所以启动托盘之前先探测库是否真的可加载。
#[cfg(target_os = "linux")]
fn tray_libs_present() -> bool {
    const LIB_NAMES: &[&str] = &["libayatana-appindicator3.so.1", "libappindicator3.so.1"];
    const LIB_DIRS: &[&str] = &[
        "/usr/lib/x86_64-linux-gnu",
        "/lib/x86_64-linux-gnu",
        "/usr/lib64",
        "/usr/lib",
        "/usr/local/lib",
        "/usr/lib/aarch64-linux-gnu",
        "/lib/aarch64-linux-gnu",
    ];
    for dir in LIB_DIRS {
        for name in LIB_NAMES {
            if std::path::Path::new(dir).join(name).exists() {
                return true;
            }
        }
    }
    // 非标准安装位置：查 ldconfig 缓存。缓存可能过期（库刚被卸载/移动），
    // 所以只认 `=> 路径` 里真实存在的文件，避免“检查通过但一启动就 abort”。
    if let Ok(out) = std::process::Command::new("ldconfig").arg("-p").output() {
        let text = String::from_utf8_lossy(&out.stdout);
        for line in text.lines() {
            if !LIB_NAMES.iter().any(|name| line.contains(name)) {
                continue;
            }
            if let Some((_, path)) = line.split_once("=>") {
                if std::path::Path::new(path.trim()).exists() {
                    return true;
                }
            }
        }
    }
    false
}

#[cfg(not(target_os = "linux"))]
fn tray_libs_present() -> bool {
    true
}

fn build_tray(app: &tauri::App, tooltip: &str) -> bool {
    // 托盘是可选功能：库缺失时跳过托盘、正常开窗口，而不是让整个程序起不来。
    // 想强制尝试（例如库放在非常规位置）可设 LANDROP_TRAY=1。
    let force_tray = std::env::var("LANDROP_TRAY").map(|v| v == "1").unwrap_or(false);
    if !force_tray && !tray_libs_present() {
        eprintln!(
            "系统缺少 libayatana-appindicator3 / libappindicator3，本次以普通窗口模式运行（无系统托盘）"
        );
        return false;
    }
    let Ok(item_show) = MenuItem::with_id(app, "show", "显示主窗口", true, None::<&str>) else {
        return false;
    };
    let Ok(item_dir) = MenuItem::with_id(app, "open_dir", "打开接收目录", true, None::<&str>) else {
        return false;
    };
    let Ok(sep) = PredefinedMenuItem::separator(app) else {
        return false;
    };
    let Ok(item_quit) = MenuItem::with_id(app, "quit", "退出 LanDrop", true, None::<&str>) else {
        return false;
    };
    let Ok(menu) = Menu::with_items(app, &[&item_show, &item_dir, &sep, &item_quit]) else {
        return false;
    };

    let mut tray_builder = TrayIconBuilder::with_id(TRAY_ID)
        .menu(&menu)
        .tooltip(tooltip)
        .show_menu_on_left_click(false)
        .on_menu_event(|app_handle, event| match event.id.as_ref() {
            "show" => show_and_focus_main(app_handle),
            "open_dir" => {
                if let Some(st) = app_handle.try_state::<Arc<AppState>>() {
                    let dir = st.save_dir();
                    let _ = std::fs::create_dir_all(&dir);
                    let _ = open_path_in_os(&dir, false);
                }
            }
            "quit" => quit_app(app_handle),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| match event {
            TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            }
            | TrayIconEvent::DoubleClick {
                button: MouseButton::Left,
                ..
            } => {
                show_and_focus_main(tray.app_handle());
            }
            _ => {}
        });

    if let Some(icon) = app.default_window_icon().cloned() {
        tray_builder = tray_builder.icon(icon);
    }
    // libappindicator-sys 在缺少 libayatana-appindicator3 / libappindicator3 时是
    // dlopen 失败直接 panic，不会走 build() 的 Err 分支——精简版 Ubuntu、部分
    // 容器/服务器系统就是这种情况。这里统一兜住：托盘不可用就降级为普通窗口模式，
    // 绝不因为一个可选组件让整个程序打不开。
    let prev_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(|_| {}));
    let built = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| tray_builder.build(app)));
    std::panic::set_hook(prev_hook);
    match built {
        Ok(Ok(_)) => true,
        Ok(Err(e)) => {
            eprintln!("系统托盘初始化失败（将以普通窗口模式运行）: {e}");
            false
        }
        Err(_) => {
            eprintln!(
                "系统托盘组件不可用（缺少 libayatana-appindicator3 等库），将以普通窗口模式运行"
            );
            false
        }
    }
}

/// Linux 图形栈兼容性配置（在启动 GUI 前调用，AppImage 与 deb 走同一套逻辑）。
///
/// 1) WebKitGTK 的 DMA-BUF 零拷贝渲染在真实机器上很容易直接黑屏 / 白屏：
///    虚拟机（VMware / VirtualBox / QEMU）、老 Intel / AMD 核显搭配旧 Mesa、
///    NVIDIA 专有驱动都会踩到。默认关闭，代价只是多一次内存拷贝，界面观感无差别。
/// 2) at-spi 无障碍桥在部分环境会在 input.focus() 时卡死界面，LanDrop 用不到，默认关闭。
///
/// 想要硬件加速：`LANDROP_GPU=1 ./LanDrop`；想用最保守的软件渲染：`LANDROP_SAFE_RENDER=1`。
/// 用户已显式设置 WEBKIT_* 环境变量时一律尊重原值。
#[cfg(target_os = "linux")]
fn configure_linux_webkit_env() {
    if std::env::var_os("NO_AT_BRIDGE").is_none() {
        std::env::set_var("NO_AT_BRIDGE", "1");
    }

    let flag_set = |key: &str| std::env::var(key).map(|v| v == "1").unwrap_or(false);
    let force_gpu = flag_set("LANDROP_GPU");
    let safe_render = flag_set("LANDROP_SAFE_RENDER");

    const VM_MARKERS: &[&str] = &[
        "vmware", "virtualbox", "innotek", "qemu", "kvm", "bochs", "xen", "hyper-v", "parallels",
    ];
    let is_vm = [
        "/sys/class/dmi/id/product_name",
        "/sys/class/dmi/id/sys_vendor",
        "/sys/class/dmi/id/board_vendor",
    ]
    .iter()
    .filter_map(|path| std::fs::read_to_string(path).ok())
    .any(|value| {
        let lower = value.to_lowercase();
        VM_MARKERS.iter().any(|marker| lower.contains(marker))
    });
    let has_drm = std::path::Path::new("/dev/dri").exists();
    let is_nvidia = std::path::Path::new("/proc/driver/nvidia/version").exists()
        || std::fs::read_to_string("/proc/modules")
            .map(|modules| modules.lines().any(|line| line.starts_with("nvidia ")))
            .unwrap_or(false);

    // DMA-BUF：默认关闭，除非用户明确要求硬件加速。
    if !force_gpu && std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
        std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
    }

    // 加速合成：仅在风险最高的环境（虚拟机 / 无 DRM 设备 / NVIDIA 专有驱动 / 用户要求最保守）关闭。
    let risky_gpu = is_vm || !has_drm || is_nvidia;
    if (safe_render || risky_gpu)
        && !force_gpu
        && std::env::var_os("WEBKIT_DISABLE_COMPOSITING_MODE").is_none()
    {
        std::env::set_var("WEBKIT_DISABLE_COMPOSITING_MODE", "1");
    }

    if safe_render || risky_gpu {
        eprintln!(
            "图形兼容模式：DMA-BUF={} 加速合成={}（虚拟机/驱动风险检测：vm={} drm={} nvidia={}）",
            if force_gpu { "开启" } else { "关闭" },
            if safe_render || risky_gpu { "关闭" } else { "开启" },
            is_vm,
            has_drm,
            is_nvidia
        );
    }
}

#[cfg(not(target_os = "linux"))]
fn configure_linux_webkit_env() {}

/// 以 AppImage 方式启动时，首次运行自动写入应用菜单与桌面图标（指向当前 AppImage），
/// 后续可从桌面/应用菜单直接启动；不会覆盖已有的桌面图标文件。
#[cfg(target_os = "linux")]
fn integrate_linux_desktop() {
    let Ok(appimage) = std::env::var("APPIMAGE") else {
        return;
    };
    let appimage = appimage.trim().to_string();
    if appimage.is_empty() || !std::path::Path::new(&appimage).exists() {
        return;
    }
    let Some(data_dir) = dirs::data_dir() else {
        return;
    };
    let apps_dir = data_dir.join("applications");
    let icons_dir = data_dir.join("icons/hicolor/128x128/apps");
    let _ = std::fs::create_dir_all(&apps_dir);
    let _ = std::fs::create_dir_all(&icons_dir);
    let icon_path = icons_dir.join("LanDrop.png");
    let _ = std::fs::write(&icon_path, APP_ICON_PNG);
    let desktop_content = format!(
        "[Desktop Entry]\nType=Application\nName=LanDrop\nComment=去中心化局域网聊天与任意文件/文件夹快传工具\nExec=\"{}\" %U\nIcon={}\nTerminal=false\nCategories=Network;Utility;\nStartupWMClass=LanDrop\n",
        appimage.replace('"', "\\\""),
        icon_path.display()
    );
    let app_desktop = apps_dir.join("LanDrop.desktop");
    let _ = std::fs::write(&app_desktop, &desktop_content);
    // 中文环境里 XDG_DESKTOP_DIR 可能是 ~/桌面，而 GNOME 实际显示的桌面目录是 ~/Desktop；
    // 对所有真实存在的候选目录（~/Desktop、XDG 指定的目录、~/桌面）各写一份图标。
    let mut desktop_candidates: Vec<std::path::PathBuf> = Vec::new();
    if let Some(home) = dirs::home_dir() {
        desktop_candidates.push(home.join("Desktop"));
    }
    if let Some(dir) = dirs::desktop_dir() {
        if !desktop_candidates.contains(&dir) {
            desktop_candidates.push(dir);
        }
    }
    if let Some(home) = dirs::home_dir() {
        let localized = home.join("桌面");
        if !desktop_candidates.contains(&localized) {
            desktop_candidates.push(localized);
        }
    }
    for desktop_dir in desktop_candidates.into_iter().filter(|dir| dir.is_dir()) {
        let desktop_file = desktop_dir.join("LanDrop.desktop");
        if desktop_file.exists() {
            continue;
        }
        if std::fs::write(&desktop_file, &desktop_content).is_err() {
            continue;
        }
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&desktop_file, std::fs::Permissions::from_mode(0o755));
        // GNOME 桌面需要 trusted 元数据才允许双击启动；失败也不影响应用菜单入口。
        let _ = std::process::Command::new("gio")
            .args([
                "set",
                &desktop_file.to_string_lossy(),
                "metadata::trusted",
                "true",
            ])
            .status();
    }
}

#[cfg(not(target_os = "linux"))]
fn integrate_linux_desktop() {}

fn main() {
    #[cfg(target_os = "windows")]
    if let Some(code) = lan_drop::update::maybe_run_update_helper() {
        std::process::exit(code);
    }
    if let Some(code) = cli::maybe_run_cli() {
        std::process::exit(code);
    }
    configure_linux_webkit_env();
    #[cfg(target_os = "linux")]
    integrate_linux_desktop();
    let cfg_dir = config::config_dir();
    notify::init_app_id(&cfg_dir, APP_ICON_PNG);

    // 单实例：已有实例在运行则唤醒它的主窗口并退出，不再开第二个进程。
    let Some(lock_file) = config::try_acquire_instance_lock(&cfg_dir) else {
        config::signal_existing_instance(&cfg_dir);
        return;
    };
    lan_drop::update::cleanup_update_temp_async();

    let app = tauri::Builder::default()
        .setup(move |app| {
            let handle = app.handle().clone();
            let loaded = config::load_or_init(Some(lock_file));

            let launched_via_autostart = std::env::args().any(|a| a == "--autostart");
            let available_ifaces = list_interfaces();
            let initial_nic = loaded
                .config
                .selected_nic
                .filter(|sel| available_ifaces.iter().any(|i| &i.ip == sel));
            let initial_auto_start = if loaded.is_primary {
                let os_enabled = autostart::is_auto_start_enabled();
                if os_enabled {
                    autostart::sync_auto_start_if_enabled(true);
                }
                os_enabled
            } else {
                loaded.config.auto_start
            };

            let state = tauri::async_runtime::block_on(async move {
                let listener = bind_tcp_listener(DEFAULT_TCP_PORT).await?;
                let tcp_port = listener.local_addr()?.port();
                let sink: Arc<dyn EventSink> = Arc::new(TauriSink(handle));
                let state = Arc::new(AppState::new(
                    loaded.config.device_id,
                    loaded.config.device_name,
                    current_os().to_string(),
                    tcp_port,
                    DEFAULT_DISCOVERY_PORT,
                    loaded.config.save_dir,
                    loaded.config.auto_accept,
                    initial_nic,
                    loaded.config.close_to_tray,
                    loaded.config.notify_enabled,
                    initial_auto_start,
                    loaded.config.groups,
                    loaded.is_primary,
                    Some(loaded.config_path),
                    loaded.lock_file,
                    sink,
                ));
                transfer::spawn_tcp_server(state.clone(), listener);
                network::spawn_discovery(
                    state.clone(),
                    DiscoveryConfig::with_port(DEFAULT_DISCOVERY_PORT),
                );
                Ok::<_, std::io::Error>(state)
            })?;

            // WebView 可能在 setup 结束前就开始调用 get_self_info 等命令；先 manage 状态，
            // 避免前端遇到 “state not managed” 后一直停在“加载中...”。
            app.manage(state.clone());
            let flags = Arc::new(RuntimeFlags::new(false));
            app.manage(flags.clone());

            let tray_ok = build_tray(app, &format!("LanDrop - {}", state.name()));
            flags.tray_available.store(tray_ok, Ordering::SeqCst);

            if launched_via_autostart && state.close_to_tray() && tray_ok {
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.hide();
                }
            }

            start_instance_ipc(cfg_dir.clone(), app.handle().clone());
            refresh_tray_and_title(app.handle());
            Ok(())
        })
        .on_window_event(|window, event| match event {
            WindowEvent::CloseRequested { api, .. } => {
                let handle = window.app_handle();
                let (quitting, tray_ok) = handle
                    .try_state::<Arc<RuntimeFlags>>()
                    .map(|f| {
                        (
                            f.quitting.load(Ordering::SeqCst),
                            f.tray_available.load(Ordering::SeqCst),
                        )
                    })
                    .unwrap_or((false, false));
                let close_to_tray = handle
                    .try_state::<Arc<AppState>>()
                    .map(|s| s.close_to_tray())
                    .unwrap_or(false);
                if !quitting && close_to_tray && tray_ok {
                    api.prevent_close();
                    let _ = window.hide();
                    let _ = handle.emit("hidden-to-tray", json!({}));
                }
            }
            WindowEvent::Focused(focused) => {
                if *focused {
                    let _ = window.app_handle().emit("window-focused", json!({}));
                } else {
                    let _ = window.app_handle().emit("window-blurred", json!({}));
                }
            }
            WindowEvent::DragDrop(ev) => {
                let handle = window.app_handle();
                match ev {
                    DragDropEvent::Enter { paths, .. } => {
                        let _ = handle.emit("app-drag-enter", json!({ "count": paths.len() }));
                    }
                    DragDropEvent::Drop { paths, .. } => {
                        let list: Vec<String> = paths
                            .iter()
                            .map(|p| p.to_string_lossy().to_string())
                            .collect();
                        let _ = handle.emit("app-drag-drop", json!({ "paths": list }));
                    }
                    DragDropEvent::Leave => {
                        let _ = handle.emit("app-drag-leave", json!({}));
                    }
                    _ => {}
                }
            }
            _ => {}
        })
        .invoke_handler(tauri::generate_handler![
            get_self_info,
            get_interfaces,
            select_interface,
            get_peers,
            get_groups,
            create_group,
            update_group,
            leave_group,
            rename_device,
            refresh_peers,
            set_auto_accept,
            set_close_to_tray,
            set_notify_enabled,
            set_auto_start,
            update_unread_count,
            check_firewall_status,
            repair_firewall,
            trigger_notification,
            pick_save_dir,
            pick_files,
            pick_folders,
            read_clipboard_items,
            save_pasted_image,
            add_peer_manual,
            remove_peer,
            send_message,
            send_files,
            respond_file_offer,
            respond_batch_offer,
            cancel_transfer,
            cancel_batch,
            open_save_dir,
            open_file,
            reveal_in_folder,
            open_external_url,
            update_platform,
            install_update,
            github_fetch,
        ])
        .build(tauri::generate_context!())
        .expect("error while building LanDrop");

    app.run(|app_handle, event| {
        if let tauri::RunEvent::Exit = event {
            clipboard::cleanup_pasted_files();
            if let Some(tray) = app_handle.remove_tray_by_id(TRAY_ID) {
                drop(tray);
            }
            if let Some(state) = app_handle.try_state::<Arc<AppState>>() {
                state.stop();
                network::send_bye_sync(
                    state.inner(),
                    &DiscoveryConfig::with_port(state.discovery_port),
                );
            }
        }
    });
}
