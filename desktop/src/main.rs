#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use lan_drop::autostart;
use lan_drop::clipboard::{self, StagedItem};
use lan_drop::config::{self, current_os};
use lan_drop::network::{self, list_interfaces, DiscoveryConfig, NetInterface};
use lan_drop::notify;
use lan_drop::protocol::{
    normalize_windows_path, sanitize_device_name, GroupInfo, DEFAULT_DISCOVERY_PORT,
    DEFAULT_TCP_PORT,
};
use lan_drop::state::{AppState, ChatEvent, EventSink, PeerInfo, SelfInfo, TransferEvent};
use lan_drop::transfer::{
    self, bind_tcp_listener, connect_peer_manual, notify_group_leave, notify_rename_to_peers,
    scan_folder, send_chat, send_custom_group_chat, send_group_chat, start_send_file,
    start_send_folder_with_plan, sync_group_to_members,
};
use serde::Serialize;
use serde_json::json;
use std::collections::HashMap;
use std::path::PathBuf;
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

#[derive(Serialize)]
struct SendFilesResult {
    transfers: Vec<TransferEvent>,
    errors: Vec<String>,
}

fn show_and_focus_main(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.show();
        let _ = win.unminimize();
        let _ = win.set_focus();
    }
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
fn trigger_notification(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    title: String,
    body: String,
    room_id: String,
    force_sound_only: Option<bool>,
) {
    if !state.notify_enabled() {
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
    if peer_id == "__all__" {
        send_group_chat(state.inner().clone(), text).await
    } else if let Some(gid) = peer_id.strip_prefix("group:") {
        send_custom_group_chat(state.inner().clone(), gid.to_string(), text).await
    } else {
        send_chat(state.inner().clone(), peer_id, text).await
    }
}

#[tauri::command]
async fn send_files(
    state: State<'_, Arc<AppState>>,
    peer_id: String,
    paths: Vec<String>,
) -> Result<SendFilesResult, String> {
    if paths.is_empty() {
        return Ok(SendFilesResult {
            transfers: Vec::new(),
            errors: Vec::new(),
        });
    }

    let (targets, is_group, group_id, group_name): (Vec<String>, bool, Option<String>, Option<String>) =
        if peer_id == "__all__" {
            let peers = state.list_peers();
            if peers.is_empty() {
                return Err("当前没有其他在线设备".to_string());
            }
            (peers.into_iter().map(|p| p.id).collect(), true, None, None)
        } else if let Some(gid) = peer_id.strip_prefix("group:") {
            let group = state
                .get_group(gid)
                .ok_or_else(|| "群组不存在或已退出".to_string())?;
            let online: Vec<String> = group
                .members
                .iter()
                .filter(|m| *m != &state.id && state.get_peer(m).is_some())
                .cloned()
                .collect();
            if online.is_empty() {
                return Err("该群组当前没有其他在线成员".to_string());
            }
            (online, true, Some(group.id), Some(group.name))
        } else {
            (vec![peer_id.clone()], false, None, None)
        };

    let mut transfers = Vec::new();
    let mut errors = Vec::new();

    for raw_path in paths {
        let path = PathBuf::from(&raw_path);
        let meta = match tokio::fs::metadata(&path).await {
            Ok(m) => m,
            Err(e) => {
                errors.push(format!("无法读取「{raw_path}」: {e}"));
                continue;
            }
        };

        if meta.is_dir() {
            match scan_folder(path).await {
                Ok(plan) => {
                    for target_id in &targets {
                        match start_send_folder_with_plan(
                            state.inner().clone(),
                            target_id.clone(),
                            plan.clone(),
                            is_group,
                            group_id.clone(),
                            group_name.clone(),
                        )
                        .await
                        {
                            Ok(evt) => transfers.push(evt),
                            Err(e) => errors.push(e),
                        }
                    }
                }
                Err(e) => errors.push(e),
            }
        } else if meta.is_file() {
            for target_id in &targets {
                match start_send_file(
                    state.inner().clone(),
                    target_id.clone(),
                    path.clone(),
                    is_group,
                    group_id.clone(),
                    group_name.clone(),
                )
                .await
                {
                    Ok(evt) => transfers.push(evt),
                    Err(e) => errors.push(e),
                }
            }
        } else {
            errors.push(format!("已跳过不支持的路径类型「{raw_path}」"));
        }
    }

    Ok(SendFilesResult { transfers, errors })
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
fn cancel_transfer(state: State<'_, Arc<AppState>>, transfer_id: String) -> bool {
    state.cancel_transfer(&transfer_id)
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
        Command::new("xdg-open")
            .arg(target)
            .spawn()
            .map_err(|e| format!("打开失败: {e}"))?;
        Ok(())
    }
}

fn build_tray(app: &tauri::App, tooltip: &str) -> bool {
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
    match tray_builder.build(app) {
        Ok(_) => true,
        Err(e) => {
            eprintln!("系统托盘初始化失败（将以普通窗口模式运行）: {e}");
            false
        }
    }
}

fn main() {
    let cfg_dir = config::config_dir();
    notify::init_app_id(&cfg_dir, APP_ICON_PNG);

    let app = tauri::Builder::default()
        .setup(|app| {
            let handle = app.handle().clone();
            let loaded = config::load_or_init();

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

            let tray_ok = build_tray(app, &format!("LanDrop - {}", state.name()));
            let flags = Arc::new(RuntimeFlags::new(tray_ok));

            if launched_via_autostart && state.close_to_tray() && tray_ok {
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.hide();
                }
            }

            app.manage(state);
            app.manage(flags);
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
            WindowEvent::Focused(true) => {
                let _ = window.app_handle().emit("window-focused", json!({}));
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
            cancel_transfer,
            open_save_dir,
            open_file,
            reveal_in_folder,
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
