use crate::network::{advertised_ips_for, list_interfaces};
use crate::protocol::{
    read_frame, sanitize_filename, sanitize_rel_path, unique_dest_dir, unique_dest_path,
    write_frame, GroupInfo, WireMessage, MAX_FOLDER_ENTRIES, STREAM_CHUNK_SIZE,
};
use crate::state::{
    is_local_non_loopback, AppState, CancelHandle, ChatEvent, OfferPreDecision, PeerInfo,
    TransferEvent,
};
use serde_json::json;
use std::io;
use std::net::{IpAddr, Ipv4Addr, SocketAddr, SocketAddrV4};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tokio::fs::{self, File};
use tokio::io::{AsyncReadExt, AsyncWriteExt, BufReader, BufWriter};
use tokio::net::{TcpListener, TcpSocket, TcpStream};
use tokio::sync::{mpsc, oneshot};
use tokio::time::timeout;
use uuid::Uuid;

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn our_ips(state: &AppState) -> Vec<String> {
    let sel = state.selected_nic();
    advertised_ips_for(sel.as_deref())
}

#[derive(Debug, Clone, Default)]
pub struct BatchMeta {
    pub local_batch_id: Option<String>,
    pub wire_batch_id: Option<String>,
    pub batch_index: Option<u32>,
    pub batch_total: Option<u32>,
    pub target_count: Option<u32>,
}

#[derive(Debug, Clone)]
pub struct FolderPlan {
    pub folder_name: String,
    pub root_path: PathBuf,
    pub dirs: Vec<String>,
    pub files: Vec<(String, PathBuf, u64)>,
    pub total_size: u64,
}

pub async fn scan_folder(root: PathBuf) -> Result<Arc<FolderPlan>, String> {
    let meta = fs::metadata(&root)
        .await
        .map_err(|e| format!("无法读取文件夹信息: {e}"))?;
    if !meta.is_dir() {
        return Err("目标不是文件夹".to_string());
    }
    let folder_name = root
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .filter(|n| !n.is_empty())
        .unwrap_or_else(|| "unnamed_folder".to_string());

    let root_clone = root.clone();
    let (dirs, files, total_size) = tokio::task::spawn_blocking(move || {
        collect_folder_entries(&root_clone)
    })
    .await
    .map_err(|e| format!("扫描文件夹失败: {e}"))??;

    Ok(Arc::new(FolderPlan {
        folder_name,
        root_path: root,
        dirs,
        files,
        total_size,
    }))
}

fn collect_folder_entries(root: &Path) -> Result<(Vec<String>, Vec<(String, PathBuf, u64)>, u64), String> {
    let mut dirs = Vec::new();
    let mut files = Vec::new();
    let mut total_size: u64 = 0;
    let mut stack: Vec<(PathBuf, String)> = vec![(root.to_path_buf(), String::new())];

    while let Some((cur_dir, rel_prefix)) = stack.pop() {
        let rd = std::fs::read_dir(&cur_dir)
            .map_err(|e| format!("读取目录「{}」失败: {e}", cur_dir.display()))?;
        for entry in rd {
            let entry = match entry {
                Ok(e) => e,
                Err(_) => continue,
            };
            let ft = match entry.file_type() {
                Ok(ft) => ft,
                Err(_) => continue,
            };
            // Skip symlinks to avoid infinite loops or escaping the selected directory.
            if ft.is_symlink() {
                continue;
            }
            let name = entry.file_name().to_string_lossy().to_string();
            if name.is_empty() {
                continue;
            }
            let rel = if rel_prefix.is_empty() {
                name
            } else {
                format!("{rel_prefix}/{name}")
            };
            let full = entry.path();
            if ft.is_dir() {
                dirs.push(rel.clone());
                stack.push((full, rel));
            } else if ft.is_file() {
                let len = entry.metadata().map(|m| m.len()).unwrap_or(0);
                total_size = total_size.saturating_add(len);
                files.push((rel, full, len));
            }
            if dirs.len() + files.len() > MAX_FOLDER_ENTRIES {
                return Err(format!("文件夹条目超过上限（{MAX_FOLDER_ENTRIES}），请打包压缩后再发"));
            }
        }
    }

    dirs.sort();
    files.sort_by(|a, b| a.0.cmp(&b.0));
    Ok((dirs, files, total_size))
}

pub async fn bind_tcp_listener(preferred_port: u16) -> io::Result<TcpListener> {
    if preferred_port != 0 {
        if let Ok(listener) = TcpListener::bind(("0.0.0.0", preferred_port)).await {
            return Ok(listener);
        }
    }
    TcpListener::bind(("0.0.0.0", 0)).await
}

pub fn spawn_tcp_server(state: Arc<AppState>, listener: TcpListener) {
    tokio::spawn(async move {
        loop {
            if state.is_stopped() {
                break;
            }
            match listener.accept().await {
                Ok((stream, addr)) => {
                    let _ = stream.set_nodelay(true);
                    let state = state.clone();
                    tokio::spawn(async move {
                        handle_incoming(state, stream, addr).await;
                    });
                }
                Err(e) => {
                    eprintln!("TCP accept 失败: {e}");
                    tokio::time::sleep(Duration::from_millis(100)).await;
                }
            }
        }
    });
}

async fn dial_single(addr: SocketAddr, bind_local: Option<Ipv4Addr>) -> io::Result<TcpStream> {
    if let (SocketAddr::V4(_), Some(local_ip)) = (addr, bind_local) {
        if !addr.ip().is_loopback() {
            let sock = TcpSocket::new_v4()?;
            if sock.bind(SocketAddr::V4(SocketAddrV4::new(local_ip, 0))).is_ok() {
                let stream = sock.connect(addr).await?;
                let _ = stream.set_nodelay(true);
                return Ok(stream);
            }
        }
    }
    let stream = TcpStream::connect(addr).await?;
    let _ = stream.set_nodelay(true);
    Ok(stream)
}

async fn connect_peer_tcp(
    state: &AppState,
    peer: &PeerInfo,
    cancel: Option<&CancelHandle>,
    overall_timeout: Duration,
) -> Result<(TcpStream, String), String> {
    let mut candidates: Vec<String> = Vec::with_capacity(peer.ips.len() + 1);
    if !peer.ip.trim().is_empty() {
        candidates.push(peer.ip.clone());
    }
    for ip in &peer.ips {
        if !ip.trim().is_empty() && !candidates.iter().any(|x| x == ip) {
            candidates.push(ip.clone());
        }
    }
    let all_local = list_interfaces();
    candidates.retain(|ip| !is_local_non_loopback(ip, &all_local));
    if candidates.is_empty() {
        return Err("目标设备没有可用的 IP 地址".to_string());
    }

    let bind_local = state
        .selected_nic()
        .and_then(|s| s.parse::<Ipv4Addr>().ok());
    let port = peer.tcp_port;

    let (tx, mut rx) = mpsc::channel::<Result<(TcpStream, String), String>>(candidates.len());
    let mut handles = Vec::with_capacity(candidates.len());

    for (idx, ip_str) in candidates.iter().cloned().enumerate() {
        let tx = tx.clone();
        let delay = Duration::from_millis(idx as u64 * 200);
        handles.push(tokio::spawn(async move {
            if !delay.is_zero() {
                tokio::time::sleep(delay).await;
            }
            let Ok(ip_addr) = ip_str.parse::<IpAddr>() else {
                let _ = tx.send(Err(format!("{ip_str}:{port} 无效地址"))).await;
                return;
            };
            let addr = SocketAddr::new(ip_addr, port);
            match timeout(Duration::from_millis(3500), dial_single(addr, bind_local)).await {
                Ok(Ok(stream)) => {
                    let _ = tx.send(Ok((stream, ip_str))).await;
                }
                Ok(Err(e)) => {
                    let _ = tx.send(Err(format!("{ip_str}:{port} ({e})"))).await;
                }
                Err(_) => {
                    let _ = tx.send(Err(format!("{ip_str}:{port} 超时"))).await;
                }
            }
        }));
    }
    drop(tx);

    let deadline = tokio::time::sleep(overall_timeout);
    tokio::pin!(deadline);

    let mut remaining = handles.len();
    let mut last_err = String::new();

    let result = loop {
        if remaining == 0 {
            break Err(format_connect_error(&candidates, port, &last_err));
        }
        let msg = tokio::select! {
            _ = async {
                if let Some(c) = cancel {
                    c.cancelled().await;
                } else {
                    std::future::pending::<()>().await;
                }
            } => {
                break Err("CANCELLED".to_string());
            }
            _ = &mut deadline => {
                break Err(format_connect_error(&candidates, port, "连接超时"));
            }
            m = rx.recv() => match m {
                Some(v) => v,
                None => break Err(format_connect_error(&candidates, port, &last_err)),
            }
        };
        remaining -= 1;
        match msg {
            Ok((stream, win_ip)) => {
                state.mark_peer_verified_ip(&peer.id, &win_ip);
                break Ok((stream, win_ip));
            }
            Err(e) => {
                last_err = e;
            }
        }
    };

    for h in handles {
        h.abort();
    }

    if result.is_err() {
        state.clear_peer_verified_ip(&peer.id);
    }
    result
}

fn format_connect_error(candidates: &[String], port: u16, detail: &str) -> String {
    let preview: Vec<String> = candidates
        .iter()
        .take(3)
        .map(|ip| format!("{ip}:{port}"))
        .collect();
    let suffix = if candidates.len() > 3 {
        format!(" 等 {} 个地址", candidates.len())
    } else {
        String::new()
    };
    if detail.is_empty() || detail == "连接超时" {
        format!(
            "连接超时（已尝试 {}{}），请确认双方已选同一网段网卡且对方防火墙已放行",
            preview.join(", "),
            suffix
        )
    } else {
        format!(
            "无法连接对方（已尝试 {}{}），请确认双方在同一网段且防火墙已放行",
            preview.join(", "),
            suffix
        )
    }
}

fn record_inbound_peer(
    state: &AppState,
    from_id: &str,
    from_name: &str,
    from_os: &str,
    observed_ip: String,
    from_ips: Vec<String>,
    from_tcp_port: u16,
) {
    if from_id == state.id || from_id.is_empty() || from_tcp_port == 0 {
        return;
    }
    let already_exists = state.get_peer(from_id).is_some();
    state.upsert_peer(
        from_id.to_string(),
        from_name.to_string(),
        from_os.to_string(),
        observed_ip,
        from_ips,
        from_tcp_port,
        !already_exists,
        false,
    );
}

async fn handle_incoming(state: Arc<AppState>, mut stream: TcpStream, addr: SocketAddr) {
    let first: WireMessage = match timeout(Duration::from_secs(15), read_frame(&mut stream)).await {
        Ok(Ok(msg)) => msg,
        _ => return,
    };

    match first {
        WireMessage::Hello {
            id,
            name,
            os,
            tcp_port,
            ips,
        } => {
            let reply = WireMessage::HelloAck {
                id: state.id.clone(),
                name: state.name(),
                os: state.os.clone(),
                tcp_port: state.tcp_port,
                ips: our_ips(&state),
            };
            let _ = timeout(Duration::from_secs(5), write_frame(&mut stream, &reply)).await;
            if id != state.id {
                let already_exists = state.get_peer(&id).is_some();
                state.upsert_peer(
                    id,
                    name,
                    os,
                    addr.ip().to_string(),
                    ips,
                    tcp_port,
                    !already_exists,
                    false,
                );
            }
        }
        WireMessage::GroupSync {
            group,
            from_id,
            from_name,
            from_os,
            from_tcp_port,
            from_ips,
        } => {
            record_inbound_peer(
                &state,
                &from_id,
                &from_name,
                &from_os,
                addr.ip().to_string(),
                from_ips,
                from_tcp_port,
            );
            if !group.id.trim().is_empty() {
                if group.members.iter().any(|m| m == &state.id) {
                    state.upsert_group(group);
                } else {
                    state.remove_group(&group.id);
                }
            }
            let _ = write_frame(&mut stream, &WireMessage::Ack { ok: true, error: None }).await;
        }
        WireMessage::GroupLeave {
            group_id,
            member_id,
            ..
        } => {
            if !group_id.trim().is_empty() && member_id != state.id {
                state.remove_group_member(&group_id, &member_id);
            }
            let _ = write_frame(&mut stream, &WireMessage::Ack { ok: true, error: None }).await;
        }
        WireMessage::Chat {
            id,
            from_id,
            from_name,
            from_os,
            from_tcp_port,
            from_ips,
            text,
            is_group,
            group_id,
            group_name,
            timestamp,
        } => {
            if from_id == state.id {
                let _ = write_frame(&mut stream, &WireMessage::Ack { ok: true, error: None }).await;
                return;
            }
            record_inbound_peer(
                &state,
                &from_id,
                &from_name,
                &from_os,
                addr.ip().to_string(),
                from_ips,
                from_tcp_port,
            );
            if let Some(ref gid) = group_id {
                state.ensure_group_stub(gid, group_name.as_deref(), &from_id, &from_name);
            }
            let evt = ChatEvent {
                id,
                peer_id: from_id.clone(),
                from_id,
                from_name,
                text,
                is_group: is_group || group_id.is_some(),
                group_id,
                outgoing: false,
                timestamp,
                status: "received".to_string(),
                error: None,
                delivered_count: None,
                total_count: None,
                offline_count: None,
            };
            state.emit("chat-message", json!(evt));
            let _ = write_frame(&mut stream, &WireMessage::Ack { ok: true, error: None }).await;
        }
        WireMessage::FileOffer {
            id,
            from_id,
            from_name,
            from_os,
            from_tcp_port,
            from_ips,
            file_name,
            file_size,
            is_group,
            group_id,
            group_name,
            timestamp,
            batch_id,
            batch_index,
            batch_total,
        } => {
            if from_id == state.id {
                return;
            }
            record_inbound_peer(
                &state,
                &from_id,
                &from_name,
                &from_os,
                addr.ip().to_string(),
                from_ips,
                from_tcp_port,
            );
            if let Some(ref gid) = group_id {
                state.ensure_group_stub(gid, group_name.as_deref(), &from_id, &from_name);
            }
            handle_incoming_file(
                state,
                stream,
                id,
                from_id,
                from_name,
                file_name,
                file_size,
                is_group || group_id.is_some(),
                group_id,
                timestamp,
                batch_id,
                batch_index,
                batch_total,
            )
            .await;
        }
        WireMessage::FolderOffer {
            id,
            from_id,
            from_name,
            from_os,
            from_tcp_port,
            from_ips,
            folder_name,
            file_count,
            total_size,
            is_group,
            group_id,
            group_name,
            timestamp,
            batch_id,
            batch_index,
            batch_total,
        } => {
            if from_id == state.id {
                return;
            }
            record_inbound_peer(
                &state,
                &from_id,
                &from_name,
                &from_os,
                addr.ip().to_string(),
                from_ips,
                from_tcp_port,
            );
            if let Some(ref gid) = group_id {
                state.ensure_group_stub(gid, group_name.as_deref(), &from_id, &from_name);
            }
            handle_incoming_folder(
                state,
                stream,
                id,
                from_id,
                from_name,
                folder_name,
                file_count,
                total_size,
                is_group || group_id.is_some(),
                group_id,
                timestamp,
                batch_id,
                batch_index,
                batch_total,
            )
            .await;
        }
        _ => {}
    }
}

/// Returns `Some(true)` accepted, `Some(false)` declined/timed out, `None` sender closed/cancelled.
async fn wait_for_offer_decision(
    state: &AppState,
    stream: &mut TcpStream,
    transfer_id: &str,
    evt: &TransferEvent,
) -> Option<bool> {
    if state.auto_accept() {
        if let Some(ref bid) = evt.batch_id {
            if state.is_batch_cancelled(bid) {
                return None;
            }
        }
        return Some(true);
    }
    let (tx, rx) = oneshot::channel::<bool>();
    if let Some(pre) =
        state.register_offer_or_decide(transfer_id.to_string(), evt.batch_id.clone(), tx)
    {
        return match pre {
            OfferPreDecision::Accepted => Some(true),
            OfferPreDecision::Declined => Some(false),
            OfferPreDecision::Cancelled => None,
        };
    }
    state.emit("transfer-update", json!(evt));

    let mut probe = [0u8; 1];
    let decision = tokio::select! {
        res = rx => match res {
            Ok(v) => Some(v),
            Err(_) => Some(false),
        },
        _ = stream.read(&mut probe) => None,
        _ = tokio::time::sleep(Duration::from_secs(600)) => Some(false),
    };
    state.take_offer(transfer_id);
    decision
}

#[allow(clippy::too_many_arguments)]
async fn handle_incoming_file(
    state: Arc<AppState>,
    mut stream: TcpStream,
    transfer_id: String,
    from_id: String,
    from_name: String,
    raw_file_name: String,
    file_size: u64,
    is_group: bool,
    group_id: Option<String>,
    timestamp: i64,
    batch_id: Option<String>,
    batch_index: Option<u32>,
    batch_total: Option<u32>,
) {
    let safe_name = sanitize_filename(&raw_file_name);
    let mut evt = TransferEvent {
        id: transfer_id.clone(),
        peer_id: from_id.clone(),
        peer_name: from_name.clone(),
        from_id,
        from_name,
        file_name: safe_name.clone(),
        file_size,
        is_dir: false,
        file_count: None,
        is_group,
        group_id,
        outgoing: false,
        status: "pending".to_string(),
        transferred: 0,
        speed_bps: 0,
        save_path: None,
        timestamp,
        error: None,
        batch_id: batch_id.clone(),
        batch_index,
        batch_total,
        target_count: None,
    };

    let accepted = match wait_for_offer_decision(&state, &mut stream, &transfer_id, &evt).await {
        Some(v) => v,
        None => {
            evt.status = "cancelled".to_string();
            evt.error = Some("对方已取消发送".to_string());
            state.emit("transfer-update", json!(evt));
            return;
        }
    };

    if !accepted {
        let _ = write_frame(
            &mut stream,
            &WireMessage::FileResponse {
                accept: false,
                reason: Some("对方拒绝了文件".to_string()),
            },
        )
        .await;
        evt.status = "declined".to_string();
        state.emit("transfer-update", json!(evt));
        return;
    }

    let save_dir = state.save_dir();
    if let Err(e) = fs::create_dir_all(&save_dir).await {
        reject_with_error(&mut stream, &state, &mut evt, format!("无法创建保存目录: {e}")).await;
        return;
    }

    let part_path = save_dir.join(format!(".landrop-{}.part", Uuid::new_v4()));
    let file = match File::create(&part_path).await {
        Ok(f) => f,
        Err(e) => {
            reject_with_error(&mut stream, &state, &mut evt, format!("无法创建临时文件: {e}")).await;
            return;
        }
    };

    let cancel = state.register_cancel_with_batch(transfer_id.clone(), evt.batch_id.clone());

    if let Err(e) = write_frame(
        &mut stream,
        &WireMessage::FileResponse {
            accept: true,
            reason: None,
        },
    )
    .await
    {
        drop(file);
        let _ = fs::remove_file(&part_path).await;
        state.remove_cancel(&transfer_id);
        evt.status = "failed".to_string();
        evt.error = Some(format!("发送确认失败: {e}"));
        state.emit("transfer-update", json!(evt));
        return;
    }

    evt.status = "transferring".to_string();
    state.emit("transfer-update", json!(evt));

    let mut transferred = 0u64;
    let mut last_emit = Instant::now();
    let mut last_bytes = 0u64;
    let mut buf = vec![0u8; STREAM_CHUNK_SIZE];
    let recv_res = receive_exact_to_file(
        &mut stream,
        file,
        file_size,
        &mut buf,
        &mut transferred,
        &mut last_emit,
        &mut last_bytes,
        &cancel,
        &state,
        &mut evt,
    )
    .await;

    state.remove_cancel(&transfer_id);

    match recv_res {
        Ok(()) => {
            let final_path = {
                let _guard = state.save_lock.lock().await;
                let dest = unique_dest_path(&save_dir, &safe_name);
                fs::rename(&part_path, &dest).await.map(|()| dest)
            };
            match final_path {
                Ok(dest) => finish_incoming_ok(&mut stream, &state, &mut evt, dest, file_size).await,
                Err(e) => {
                    let _ = fs::remove_file(&part_path).await;
                    finish_incoming_save_err(&mut stream, &state, &mut evt, e).await;
                }
            }
        }
        Err(abort) => {
            let _ = fs::remove_file(&part_path).await;
            emit_incoming_abort(&state, &mut evt, abort);
        }
    }
}

#[allow(clippy::too_many_arguments)]
async fn handle_incoming_folder(
    state: Arc<AppState>,
    mut stream: TcpStream,
    transfer_id: String,
    from_id: String,
    from_name: String,
    raw_folder_name: String,
    file_count: u64,
    total_size: u64,
    is_group: bool,
    group_id: Option<String>,
    timestamp: i64,
    batch_id: Option<String>,
    batch_index: Option<u32>,
    batch_total: Option<u32>,
) {
    let safe_name = sanitize_filename(&raw_folder_name);
    let mut evt = TransferEvent {
        id: transfer_id.clone(),
        peer_id: from_id.clone(),
        peer_name: from_name.clone(),
        from_id,
        from_name,
        file_name: safe_name.clone(),
        file_size: total_size,
        is_dir: true,
        file_count: Some(file_count),
        is_group,
        group_id,
        outgoing: false,
        status: "pending".to_string(),
        transferred: 0,
        speed_bps: 0,
        save_path: None,
        timestamp,
        error: None,
        batch_id,
        batch_index,
        batch_total,
        target_count: None,
    };

    let accepted = match wait_for_offer_decision(&state, &mut stream, &transfer_id, &evt).await {
        Some(v) => v,
        None => {
            evt.status = "cancelled".to_string();
            evt.error = Some("对方已取消发送".to_string());
            state.emit("transfer-update", json!(evt));
            return;
        }
    };

    if !accepted {
        let _ = write_frame(
            &mut stream,
            &WireMessage::FileResponse {
                accept: false,
                reason: Some("对方拒绝了文件夹".to_string()),
            },
        )
        .await;
        evt.status = "declined".to_string();
        state.emit("transfer-update", json!(evt));
        return;
    }

    let save_dir = state.save_dir();
    let staging = save_dir.join(format!(".landrop-dir-{}.part", Uuid::new_v4()));
    if let Err(e) = fs::create_dir_all(&staging).await {
        reject_with_error(&mut stream, &state, &mut evt, format!("无法创建临时目录: {e}")).await;
        return;
    }

    let cancel = state.register_cancel_with_batch(transfer_id.clone(), evt.batch_id.clone());

    if let Err(e) = write_frame(
        &mut stream,
        &WireMessage::FileResponse {
            accept: true,
            reason: None,
        },
    )
    .await
    {
        let _ = fs::remove_dir_all(&staging).await;
        state.remove_cancel(&transfer_id);
        evt.status = "failed".to_string();
        evt.error = Some(format!("发送确认失败: {e}"));
        state.emit("transfer-update", json!(evt));
        return;
    }

    evt.status = "transferring".to_string();
    state.emit("transfer-update", json!(evt));

    let recv_res = receive_folder_entries(&mut stream, &staging, &cancel, &state, &mut evt).await;
    state.remove_cancel(&transfer_id);

    match recv_res {
        Ok(()) => {
            let final_path = {
                let _guard = state.save_lock.lock().await;
                let dest = unique_dest_dir(&save_dir, &safe_name);
                fs::rename(&staging, &dest).await.map(|()| dest)
            };
            match final_path {
                Ok(dest) => {
                    let final_bytes = evt.transferred.max(total_size);
                    finish_incoming_ok(&mut stream, &state, &mut evt, dest, final_bytes).await;
                }
                Err(e) => {
                    let _ = fs::remove_dir_all(&staging).await;
                    finish_incoming_save_err(&mut stream, &state, &mut evt, e).await;
                }
            }
        }
        Err(abort) => {
            let _ = fs::remove_dir_all(&staging).await;
            emit_incoming_abort(&state, &mut evt, abort);
        }
    }
}

async fn receive_folder_entries(
    stream: &mut TcpStream,
    staging: &Path,
    cancel: &CancelHandle,
    state: &AppState,
    evt: &mut TransferEvent,
) -> Result<(), TransferAbort> {
    let mut transferred = 0u64;
    let mut last_emit = Instant::now();
    let mut last_bytes = 0u64;
    let mut buf = vec![0u8; STREAM_CHUNK_SIZE];
    let mut seen_entries = 0usize;

    loop {
        if cancel.is_cancelled() {
            return Err(TransferAbort::Cancelled);
        }
        let msg: WireMessage = tokio::select! {
            _ = cancel.cancelled() => return Err(TransferAbort::Cancelled),
            res = timeout(Duration::from_secs(30), read_frame(stream)) => match res {
                Ok(Ok(m)) => m,
                Ok(Err(e)) => return Err(TransferAbort::Failed(format!("读取文件夹条目失败: {e}"))),
                Err(_) => return Err(TransferAbort::Failed("接收文件夹超时".to_string())),
            }
        };

        match msg {
            WireMessage::FolderEnd => return Ok(()),
            WireMessage::FolderEntry {
                rel_path,
                is_dir,
                size,
            } => {
                seen_entries += 1;
                if seen_entries > MAX_FOLDER_ENTRIES {
                    return Err(TransferAbort::Failed("文件夹条目数量超过安全上限".to_string()));
                }
                let rel = sanitize_rel_path(&rel_path).map_err(TransferAbort::Failed)?;
                let target = staging.join(rel);
                if is_dir {
                    fs::create_dir_all(&target)
                        .await
                        .map_err(|e| TransferAbort::Failed(format!("创建子目录失败: {e}")))?;
                } else {
                    if let Some(parent) = target.parent() {
                        fs::create_dir_all(parent)
                            .await
                            .map_err(|e| TransferAbort::Failed(format!("创建父目录失败: {e}")))?;
                    }
                    let file = File::create(&target)
                        .await
                        .map_err(|e| TransferAbort::Failed(format!("创建文件失败: {e}")))?;
                    receive_exact_to_file(
                        stream,
                        file,
                        size,
                        &mut buf,
                        &mut transferred,
                        &mut last_emit,
                        &mut last_bytes,
                        cancel,
                        state,
                        evt,
                    )
                    .await?;
                }
            }
            _ => return Err(TransferAbort::Failed("收到意外的文件夹协议帧".to_string())),
        }
    }
}

async fn reject_with_error(
    stream: &mut TcpStream,
    state: &AppState,
    evt: &mut TransferEvent,
    msg: String,
) {
    let _ = write_frame(
        stream,
        &WireMessage::FileResponse {
            accept: false,
            reason: Some(msg.clone()),
        },
    )
    .await;
    evt.status = "failed".to_string();
    evt.error = Some(msg);
    state.emit("transfer-update", json!(evt));
}

async fn finish_incoming_ok(
    stream: &mut TcpStream,
    state: &AppState,
    evt: &mut TransferEvent,
    dest: PathBuf,
    final_bytes: u64,
) {
    state.record_known_file(&dest);
    let _ = write_frame(stream, &WireMessage::FileDone { ok: true, error: None }).await;
    evt.status = "completed".to_string();
    evt.transferred = final_bytes;
    evt.speed_bps = 0;
    evt.save_path = Some(dest.to_string_lossy().to_string());
    state.emit("transfer-update", json!(evt));
}

async fn finish_incoming_save_err(
    stream: &mut TcpStream,
    state: &AppState,
    evt: &mut TransferEvent,
    e: io::Error,
) {
    let msg = format!("保存失败: {e}");
    let _ = write_frame(
        stream,
        &WireMessage::FileDone {
            ok: false,
            error: Some(msg.clone()),
        },
    )
    .await;
    evt.status = "failed".to_string();
    evt.error = Some(msg);
    state.emit("transfer-update", json!(evt));
}

fn emit_incoming_abort(state: &AppState, evt: &mut TransferEvent, abort: TransferAbort) {
    match abort {
        TransferAbort::Cancelled => {
            evt.status = "cancelled".to_string();
            evt.speed_bps = 0;
        }
        TransferAbort::Failed(msg) => {
            evt.status = "failed".to_string();
            evt.speed_bps = 0;
            evt.error = Some(msg);
        }
    }
    state.emit("transfer-update", json!(evt));
}

enum TransferAbort {
    Cancelled,
    Failed(String),
}

#[allow(clippy::too_many_arguments)]
async fn receive_exact_to_file(
    stream: &mut TcpStream,
    file: File,
    byte_count: u64,
    buf: &mut [u8],
    total_transferred: &mut u64,
    last_emit: &mut Instant,
    last_bytes: &mut u64,
    cancel: &CancelHandle,
    state: &AppState,
    evt: &mut TransferEvent,
) -> Result<(), TransferAbort> {
    let mut writer = BufWriter::with_capacity(STREAM_CHUNK_SIZE, file);
    let mut received: u64 = 0;

    while received < byte_count {
        if cancel.is_cancelled() {
            return Err(TransferAbort::Cancelled);
        }
        let want = ((byte_count - received) as usize).min(buf.len());
        let n = tokio::select! {
            _ = cancel.cancelled() => return Err(TransferAbort::Cancelled),
            res = timeout(Duration::from_secs(30), stream.read(&mut buf[..want])) => {
                match res {
                    Ok(Ok(0)) => return Err(TransferAbort::Failed("连接中断，数据未完整接收".to_string())),
                    Ok(Ok(n)) => n,
                    Ok(Err(e)) => return Err(TransferAbort::Failed(format!("读取数据失败: {e}"))),
                    Err(_) => return Err(TransferAbort::Failed("接收数据超时".to_string())),
                }
            }
        };

        writer
            .write_all(&buf[..n])
            .await
            .map_err(|e| TransferAbort::Failed(format!("写入磁盘失败: {e}")))?;
        received += n as u64;
        *total_transferred += n as u64;

        let elapsed = last_emit.elapsed();
        if elapsed >= Duration::from_millis(80) {
            let delta = total_transferred.saturating_sub(*last_bytes);
            evt.transferred = *total_transferred;
            evt.speed_bps = (delta as f64 / elapsed.as_secs_f64()) as u64;
            state.emit("transfer-update", json!(&evt));
            *last_emit = Instant::now();
            *last_bytes = *total_transferred;
        }
    }

    writer
        .flush()
        .await
        .map_err(|e| TransferAbort::Failed(format!("刷新文件缓存失败: {e}")))?;
    Ok(())
}

pub async fn introduce_to_peer(state: Arc<AppState>, peer_id: String) {
    let Some(peer) = state.get_peer(&peer_id) else {
        return;
    };
    let Ok((mut stream, win_ip)) =
        connect_peer_tcp(&state, &peer, None, Duration::from_secs(4)).await
    else {
        return;
    };
    let hello = WireMessage::Hello {
        id: state.id.clone(),
        name: state.name(),
        os: state.os.clone(),
        tcp_port: state.tcp_port,
        ips: our_ips(&state),
    };
    if timeout(Duration::from_secs(3), write_frame(&mut stream, &hello))
        .await
        .is_err()
    {
        return;
    }
    if let Ok(Ok(WireMessage::HelloAck {
        id,
        name,
        os,
        tcp_port,
        ips,
    })) = timeout(Duration::from_secs(3), read_frame::<_, WireMessage>(&mut stream)).await
    {
        if id != state.id {
            let is_manual = state.get_peer(&id).map(|p| p.manual).unwrap_or(false);
            let actual_port = if tcp_port == 0 { peer.tcp_port } else { tcp_port };
            state.upsert_peer(id, name, os, win_ip, ips, actual_port, is_manual, true);
        }
    }
}

pub async fn probe_peer_tcp(
    state: Arc<AppState>,
    ip: Ipv4Addr,
    port: u16,
    bind_local: Option<Ipv4Addr>,
) -> bool {
    if port == 0 {
        return false;
    }
    let addr = SocketAddr::V4(SocketAddrV4::new(ip, port));
    let Ok(Ok(mut stream)) = timeout(Duration::from_millis(550), dial_single(addr, bind_local)).await
    else {
        return false;
    };
    let hello = WireMessage::Hello {
        id: state.id.clone(),
        name: state.name(),
        os: state.os.clone(),
        tcp_port: state.tcp_port,
        ips: our_ips(&state),
    };
    if !matches!(
        timeout(Duration::from_millis(1200), write_frame(&mut stream, &hello)).await,
        Ok(Ok(()))
    ) {
        return false;
    }
    let Ok(Ok(WireMessage::HelloAck {
        id,
        name,
        os,
        tcp_port,
        ips,
    })) = timeout(Duration::from_millis(1200), read_frame::<_, WireMessage>(&mut stream)).await
    else {
        return false;
    };
    if id.is_empty() || id == state.id {
        return false;
    }
    if let Some(sel) = state.selected_nic() {
        if !crate::network::packet_matches_pinned_nic(ip, &ips, &sel) {
            return false;
        }
    }
    let actual_port = if tcp_port == 0 { port } else { tcp_port };
    state.upsert_peer(id, name, os, ip.to_string(), ips, actual_port, false, true);
    true
}

pub fn notify_rename_to_peers(state: Arc<AppState>) {
    let peers = state.list_peers();
    for peer in peers {
        let st = state.clone();
        tokio::spawn(async move {
            introduce_to_peer(st, peer.id).await;
        });
    }
}

async fn send_wire_with_ack(
    state: &AppState,
    peer: &PeerInfo,
    msg: &WireMessage,
) -> Result<(), String> {
    let (mut stream, _) = connect_peer_tcp(state, peer, None, Duration::from_secs(5)).await?;
    timeout(Duration::from_secs(5), write_frame(&mut stream, msg))
        .await
        .map_err(|_| "发送超时".to_string())?
        .map_err(|e| format!("发送失败: {e}"))?;
    let ack: WireMessage = timeout(Duration::from_secs(5), read_frame(&mut stream))
        .await
        .map_err(|_| "等待确认超时".to_string())?
        .map_err(|e| format!("读取确认失败: {e}"))?;
    match ack {
        WireMessage::Ack { ok: true, .. } => Ok(()),
        WireMessage::Ack { ok: false, error } => {
            Err(error.unwrap_or_else(|| "对方处理失败".to_string()))
        }
        _ => Err("对方响应无效".to_string()),
    }
}

pub async fn sync_group_to_members(
    state: Arc<AppState>,
    group: GroupInfo,
    extra_member_ids: Vec<String>,
) -> usize {
    let mut targets: Vec<String> = group.members.clone();
    for id in extra_member_ids {
        if !targets.iter().any(|x| x == &id) {
            targets.push(id);
        }
    }
    let msg = WireMessage::GroupSync {
        group,
        from_id: state.id.clone(),
        from_name: state.name(),
        from_os: state.os.clone(),
        from_tcp_port: state.tcp_port,
        from_ips: our_ips(&state),
    };
    let mut tasks = Vec::new();
    for mid in targets {
        if mid == state.id {
            continue;
        }
        if let Some(peer) = state.get_peer(&mid) {
            let st = state.clone();
            let m = msg.clone();
            tasks.push(tokio::spawn(async move {
                send_wire_with_ack(&st, &peer, &m).await
            }));
        }
    }
    let mut synced = 0usize;
    for t in tasks {
        if matches!(t.await, Ok(Ok(()))) {
            synced += 1;
        }
    }
    synced
}

pub async fn notify_group_leave(state: Arc<AppState>, group: GroupInfo) {
    let msg = WireMessage::GroupLeave {
        group_id: group.id,
        member_id: state.id.clone(),
        member_name: state.name(),
    };
    let mut tasks = Vec::new();
    for mid in group.members {
        if mid == state.id {
            continue;
        }
        if let Some(peer) = state.get_peer(&mid) {
            let st = state.clone();
            let m = msg.clone();
            tasks.push(tokio::spawn(async move {
                let _ = send_wire_with_ack(&st, &peer, &m).await;
            }));
        }
    }
    for t in tasks {
        let _ = t.await;
    }
}

pub async fn connect_peer_manual(
    state: Arc<AppState>,
    ip: String,
    port: u16,
) -> Result<PeerInfo, String> {
    let parsed_ip: IpAddr = ip
        .trim()
        .parse()
        .map_err(|_| "IP 地址格式不正确，例如 192.168.1.50".to_string())?;
    let port = if port == 0 {
        crate::protocol::DEFAULT_TCP_PORT
    } else {
        port
    };
    let addr = SocketAddr::new(parsed_ip, port);
    let bind_local = state
        .selected_nic()
        .and_then(|s| s.parse::<Ipv4Addr>().ok());

    let mut stream = timeout(Duration::from_secs(5), dial_single(addr, bind_local))
        .await
        .map_err(|_| format!("连接 {addr} 超时，请检查 IP、网卡选择和防火墙"))?
        .map_err(|e| format!("无法连接到 {addr}: {e}"))?;

    let hello = WireMessage::Hello {
        id: state.id.clone(),
        name: state.name(),
        os: state.os.clone(),
        tcp_port: state.tcp_port,
        ips: our_ips(&state),
    };
    timeout(Duration::from_secs(5), write_frame(&mut stream, &hello))
        .await
        .map_err(|_| "握手发送超时".to_string())?
        .map_err(|e| format!("握手发送失败: {e}"))?;

    let reply: WireMessage = timeout(Duration::from_secs(5), read_frame(&mut stream))
        .await
        .map_err(|_| "等待对方握手超时".to_string())?
        .map_err(|e| format!("读取握手响应失败: {e}"))?;

    match reply {
        WireMessage::HelloAck {
            id,
            name,
            os,
            tcp_port,
            ips,
        } => {
            if id == state.id {
                return Err("不能添加当前设备自身".to_string());
            }
            let ip_str = parsed_ip.to_string();
            let actual_port = if tcp_port == 0 { port } else { tcp_port };
            state.upsert_peer(
                id.clone(),
                name.clone(),
                os.clone(),
                ip_str.clone(),
                ips.clone(),
                actual_port,
                true,
                true,
            );
            Ok(state.get_peer(&id).unwrap_or(PeerInfo {
                id,
                name,
                os,
                ip: ip_str.clone(),
                ips,
                tcp_port: actual_port,
                manual: true,
                user_manual: true,
                verified_ip: Some(ip_str),
                last_udp_src: None,
                last_seen: Instant::now(),
            }))
        }
        _ => Err("对方返回的协议响应无效".to_string()),
    }
}

pub async fn send_chat(
    state: Arc<AppState>,
    peer_id: String,
    text: String,
) -> Result<ChatEvent, String> {
    if text.trim().is_empty() {
        return Err("消息内容不能为空".to_string());
    }
    let peer = state
        .get_peer(&peer_id)
        .ok_or_else(|| "目标设备已离线或不存在".to_string())?;

    let id = Uuid::new_v4().to_string();
    let timestamp = now_ms();
    let from_name = state.name();
    let wire = WireMessage::Chat {
        id: id.clone(),
        from_id: state.id.clone(),
        from_name: from_name.clone(),
        from_os: state.os.clone(),
        from_tcp_port: state.tcp_port,
        from_ips: our_ips(&state),
        text: text.clone(),
        is_group: false,
        group_id: None,
        group_name: None,
        timestamp,
    };

    let (status, error) = match send_wire_with_ack(&state, &peer, &wire).await {
        Ok(()) => ("sent".to_string(), None),
        Err(e) => ("failed".to_string(), Some(e)),
    };

    Ok(ChatEvent {
        id,
        peer_id,
        from_id: state.id.clone(),
        from_name,
        text,
        is_group: false,
        group_id: None,
        outgoing: true,
        timestamp,
        status,
        error,
        delivered_count: None,
        total_count: None,
        offline_count: None,
    })
}

async fn fanout_group_chat(
    state: Arc<AppState>,
    room_peer_id: String,
    group_id: Option<String>,
    group_name: Option<String>,
    online_peers: Vec<PeerInfo>,
    offline_count: usize,
    text: String,
) -> Result<ChatEvent, String> {
    if text.trim().is_empty() {
        return Err("消息内容不能为空".to_string());
    }
    if online_peers.is_empty() {
        return Err(if group_id.is_some() {
            "该群组当前没有其他在线成员".to_string()
        } else {
            "当前没有其他在线设备".to_string()
        });
    }

    let id = Uuid::new_v4().to_string();
    let timestamp = now_ms();
    let from_name = state.name();
    let wire = WireMessage::Chat {
        id: id.clone(),
        from_id: state.id.clone(),
        from_name: from_name.clone(),
        from_os: state.os.clone(),
        from_tcp_port: state.tcp_port,
        from_ips: our_ips(&state),
        text: text.clone(),
        is_group: true,
        group_id: group_id.clone(),
        group_name,
        timestamp,
    };

    let total_online = online_peers.len();
    let mut tasks = Vec::with_capacity(total_online);
    for peer in online_peers {
        let st = state.clone();
        let w = wire.clone();
        tasks.push(tokio::spawn(async move {
            send_wire_with_ack(&st, &peer, &w).await
        }));
    }

    let mut ok_count = 0usize;
    for t in tasks {
        if matches!(t.await, Ok(Ok(()))) {
            ok_count += 1;
        }
    }

    let (status, error) = if ok_count > 0 {
        ("sent".to_string(), None)
    } else {
        ("failed".to_string(), Some("未能送达任何在线成员".to_string()))
    };

    Ok(ChatEvent {
        id,
        peer_id: room_peer_id,
        from_id: state.id.clone(),
        from_name,
        text,
        is_group: true,
        group_id,
        outgoing: true,
        timestamp,
        status,
        error,
        delivered_count: Some(ok_count as u32),
        total_count: Some(total_online as u32),
        offline_count: Some(offline_count as u32),
    })
}

pub async fn send_group_chat(state: Arc<AppState>, text: String) -> Result<ChatEvent, String> {
    let peers = state.list_peers();
    fanout_group_chat(state, "__all__".to_string(), None, None, peers, 0, text).await
}

pub async fn send_custom_group_chat(
    state: Arc<AppState>,
    group_id: String,
    text: String,
) -> Result<ChatEvent, String> {
    let group = state
        .get_group(&group_id)
        .ok_or_else(|| "群组不存在或已退出".to_string())?;
    let mut online = Vec::new();
    let mut offline = 0usize;
    for mid in &group.members {
        if mid == &state.id {
            continue;
        }
        if let Some(p) = state.get_peer(mid) {
            online.push(p);
        } else {
            offline += 1;
        }
    }
    fanout_group_chat(
        state,
        format!("group:{}", group.id),
        Some(group.id),
        Some(group.name),
        online,
        offline,
        text,
    )
    .await
}

pub async fn start_send_file(
    state: Arc<AppState>,
    peer_id: String,
    file_path: PathBuf,
    is_group: bool,
    group_id: Option<String>,
    group_name: Option<String>,
) -> Result<TransferEvent, String> {
    start_send_file_with_batch(
        state,
        peer_id,
        file_path,
        is_group,
        group_id,
        group_name,
        BatchMeta::default(),
    )
    .await
}

pub async fn start_send_file_with_batch(
    state: Arc<AppState>,
    peer_id: String,
    file_path: PathBuf,
    is_group: bool,
    group_id: Option<String>,
    group_name: Option<String>,
    batch: BatchMeta,
) -> Result<TransferEvent, String> {
    let peer = state
        .get_peer(&peer_id)
        .ok_or_else(|| "目标设备已离线或不存在".to_string())?;

    let meta = fs::metadata(&file_path)
        .await
        .map_err(|e| format!("无法读取文件信息: {e}"))?;
    if !meta.is_file() {
        return Err("目标不是普通文件".to_string());
    }

    let file_size = meta.len();
    let file_name = file_path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .filter(|n| !n.is_empty())
        .unwrap_or_else(|| "unnamed_file".to_string());

    state.record_known_file(&file_path);

    let transfer_id = Uuid::new_v4().to_string();
    let timestamp = now_ms();
    let from_name = state.name();
    let initial = TransferEvent {
        id: transfer_id.clone(),
        peer_id: peer.id.clone(),
        peer_name: peer.name.clone(),
        from_id: state.id.clone(),
        from_name: from_name.clone(),
        file_name: file_name.clone(),
        file_size,
        is_dir: false,
        file_count: None,
        is_group: is_group || group_id.is_some(),
        group_id: group_id.clone(),
        outgoing: true,
        status: "pending".to_string(),
        transferred: 0,
        speed_bps: 0,
        save_path: Some(file_path.to_string_lossy().to_string()),
        timestamp,
        error: None,
        batch_id: batch.local_batch_id.clone(),
        batch_index: batch.batch_index,
        batch_total: batch.batch_total,
        target_count: batch.target_count,
    };

    let cancel = state.register_cancel_with_batch(transfer_id, batch.local_batch_id.clone());
    let mut evt = initial.clone();

    tokio::spawn(async move {
        let res = send_file_task(
            &state,
            &peer,
            &file_path,
            &file_name,
            file_size,
            is_group,
            group_id,
            group_name,
            &batch,
            &cancel,
            &mut evt,
        )
        .await;
        state.remove_cancel(&evt.id);
        emit_send_outcome(&state, &mut evt, file_size, res);
    });

    Ok(initial)
}

pub async fn start_send_folder_with_plan(
    state: Arc<AppState>,
    peer_id: String,
    plan: Arc<FolderPlan>,
    is_group: bool,
    group_id: Option<String>,
    group_name: Option<String>,
) -> Result<TransferEvent, String> {
    start_send_folder_with_batch(
        state,
        peer_id,
        plan,
        is_group,
        group_id,
        group_name,
        BatchMeta::default(),
    )
    .await
}

pub async fn start_send_folder_with_batch(
    state: Arc<AppState>,
    peer_id: String,
    plan: Arc<FolderPlan>,
    is_group: bool,
    group_id: Option<String>,
    group_name: Option<String>,
    batch: BatchMeta,
) -> Result<TransferEvent, String> {
    let peer = state
        .get_peer(&peer_id)
        .ok_or_else(|| "目标设备已离线或不存在".to_string())?;

    state.record_known_file(&plan.root_path);

    let transfer_id = Uuid::new_v4().to_string();
    let timestamp = now_ms();
    let from_name = state.name();
    let total_size = plan.total_size;
    let initial = TransferEvent {
        id: transfer_id.clone(),
        peer_id: peer.id.clone(),
        peer_name: peer.name.clone(),
        from_id: state.id.clone(),
        from_name: from_name.clone(),
        file_name: plan.folder_name.clone(),
        file_size: total_size,
        is_dir: true,
        file_count: Some(plan.files.len() as u64),
        is_group: is_group || group_id.is_some(),
        group_id: group_id.clone(),
        outgoing: true,
        status: "pending".to_string(),
        transferred: 0,
        speed_bps: 0,
        save_path: Some(plan.root_path.to_string_lossy().to_string()),
        timestamp,
        error: None,
        batch_id: batch.local_batch_id.clone(),
        batch_index: batch.batch_index,
        batch_total: batch.batch_total,
        target_count: batch.target_count,
    };

    let cancel = state.register_cancel_with_batch(transfer_id, batch.local_batch_id.clone());
    let mut evt = initial.clone();

    tokio::spawn(async move {
        let res = send_folder_task(
            &state,
            &peer,
            &plan,
            is_group,
            group_id,
            group_name,
            &batch,
            &cancel,
            &mut evt,
        )
        .await;
        state.remove_cancel(&evt.id);
        emit_send_outcome(&state, &mut evt, total_size, res);
    });

    Ok(initial)
}

fn emit_send_outcome(
    state: &AppState,
    evt: &mut TransferEvent,
    total_size: u64,
    res: Result<(), SendOutcome>,
) {
    match res {
        Ok(()) => {
            evt.status = "completed".to_string();
            evt.transferred = total_size;
            evt.speed_bps = 0;
        }
        Err(SendOutcome::Declined(reason)) => {
            evt.status = "declined".to_string();
            evt.speed_bps = 0;
            evt.error = reason;
        }
        Err(SendOutcome::Cancelled) => {
            evt.status = "cancelled".to_string();
            evt.speed_bps = 0;
        }
        Err(SendOutcome::Failed(msg)) => {
            evt.status = "failed".to_string();
            evt.speed_bps = 0;
            evt.error = Some(msg);
        }
    }
    state.emit("transfer-update", json!(evt));
}

enum SendOutcome {
    Declined(Option<String>),
    Cancelled,
    Failed(String),
}

async fn send_offer_and_wait(
    state: &AppState,
    peer: &PeerInfo,
    offer: &WireMessage,
    cancel: &CancelHandle,
) -> Result<TcpStream, SendOutcome> {
    if cancel.is_cancelled() {
        return Err(SendOutcome::Cancelled);
    }
    let (mut stream, _) =
        match connect_peer_tcp(state, peer, Some(cancel), Duration::from_secs(8)).await {
            Ok(v) => v,
            Err(e) if e == "CANCELLED" => return Err(SendOutcome::Cancelled),
            Err(e) => return Err(SendOutcome::Failed(e)),
        };

    timeout(Duration::from_secs(8), write_frame(&mut stream, offer))
        .await
        .map_err(|_| SendOutcome::Failed("发送传输请求超时".to_string()))?
        .map_err(|e| SendOutcome::Failed(format!("发送传输请求失败: {e}")))?;

    let resp: WireMessage = tokio::select! {
        _ = cancel.cancelled() => return Err(SendOutcome::Cancelled),
        res = timeout(Duration::from_secs(600), read_frame(&mut stream)) => {
            match res {
                Ok(Ok(m)) => m,
                Ok(Err(e)) => return Err(SendOutcome::Failed(format!("等待对方响应失败: {e}"))),
                Err(_) => return Err(SendOutcome::Failed("对方长时间未响应".to_string())),
            }
        }
    };

    match resp {
        WireMessage::FileResponse { accept: true, .. } => Ok(stream),
        WireMessage::FileResponse {
            accept: false,
            reason,
        } => Err(SendOutcome::Declined(reason)),
        _ => Err(SendOutcome::Failed("对方响应无效".to_string())),
    }
}

#[allow(clippy::too_many_arguments)]
async fn stream_file_bytes(
    stream: &mut TcpStream,
    file_path: &Path,
    expected_size: u64,
    buf: &mut [u8],
    total_sent: &mut u64,
    last_emit: &mut Instant,
    last_bytes: &mut u64,
    cancel: &CancelHandle,
    state: &AppState,
    evt: &mut TransferEvent,
) -> Result<(), SendOutcome> {
    let file = File::open(file_path)
        .await
        .map_err(|e| SendOutcome::Failed(format!("打开文件失败: {e}")))?;
    let mut reader = BufReader::with_capacity(STREAM_CHUNK_SIZE, file);
    let mut sent: u64 = 0;

    while sent < expected_size {
        if cancel.is_cancelled() {
            return Err(SendOutcome::Cancelled);
        }
        let n = reader
            .read(buf)
            .await
            .map_err(|e| SendOutcome::Failed(format!("读取本地文件失败: {e}")))?;
        if n == 0 {
            return Err(SendOutcome::Failed("本地文件在传输过程中大小发生变化".to_string()));
        }
        let to_send = n.min((expected_size - sent) as usize);

        tokio::select! {
            _ = cancel.cancelled() => return Err(SendOutcome::Cancelled),
            res = timeout(Duration::from_secs(30), stream.write_all(&buf[..to_send])) => {
                match res {
                    Ok(Ok(())) => {}
                    Ok(Err(e)) => return Err(SendOutcome::Failed(format!("传输中断: {e}"))),
                    Err(_) => return Err(SendOutcome::Failed("发送数据超时".to_string())),
                }
            }
        }

        sent += to_send as u64;
        *total_sent += to_send as u64;
        let elapsed = last_emit.elapsed();
        if elapsed >= Duration::from_millis(80) {
            let delta = total_sent.saturating_sub(*last_bytes);
            evt.transferred = *total_sent;
            evt.speed_bps = (delta as f64 / elapsed.as_secs_f64()) as u64;
            state.emit("transfer-update", json!(&evt));
            *last_emit = Instant::now();
            *last_bytes = *total_sent;
        }
    }
    Ok(())
}

async fn wait_for_file_done(stream: &mut TcpStream, cancel: &CancelHandle) -> Result<(), SendOutcome> {
    stream
        .flush()
        .await
        .map_err(|e| SendOutcome::Failed(format!("刷新网络缓冲失败: {e}")))?;

    let done: WireMessage = tokio::select! {
        _ = cancel.cancelled() => return Err(SendOutcome::Cancelled),
        res = timeout(Duration::from_secs(30), read_frame(stream)) => {
            match res {
                Ok(Ok(m)) => m,
                Ok(Err(e)) => return Err(SendOutcome::Failed(format!("等待保存确认失败: {e}"))),
                Err(_) => return Err(SendOutcome::Failed("等待保存确认超时".to_string())),
            }
        }
    };

    match done {
        WireMessage::FileDone { ok: true, .. } => Ok(()),
        WireMessage::FileDone { ok: false, error } => {
            Err(SendOutcome::Failed(error.unwrap_or_else(|| "对方保存失败".to_string())))
        }
        _ => Err(SendOutcome::Failed("对方完成确认无效".to_string())),
    }
}

#[allow(clippy::too_many_arguments)]
async fn send_file_task(
    state: &AppState,
    peer: &PeerInfo,
    file_path: &Path,
    file_name: &str,
    file_size: u64,
    is_group: bool,
    group_id: Option<String>,
    group_name: Option<String>,
    batch: &BatchMeta,
    cancel: &CancelHandle,
    evt: &mut TransferEvent,
) -> Result<(), SendOutcome> {
    let wire_batch_id = batch.wire_batch_id.clone();
    let offer = WireMessage::FileOffer {
        id: evt.id.clone(),
        from_id: state.id.clone(),
        from_name: state.name(),
        from_os: state.os.clone(),
        from_tcp_port: state.tcp_port,
        from_ips: our_ips(state),
        file_name: file_name.to_string(),
        file_size,
        is_group: is_group || group_id.is_some(),
        group_id,
        group_name,
        timestamp: evt.timestamp,
        batch_index: wire_batch_id.as_ref().and(batch.batch_index),
        batch_total: wire_batch_id.as_ref().and(batch.batch_total),
        batch_id: wire_batch_id,
    };
    let mut stream = send_offer_and_wait(state, peer, &offer, cancel).await?;

    evt.status = "transferring".to_string();
    state.emit("transfer-update", json!(&evt));

    let mut buf = vec![0u8; STREAM_CHUNK_SIZE];
    let mut total_sent = 0u64;
    let mut last_emit = Instant::now();
    let mut last_bytes = 0u64;
    stream_file_bytes(
        &mut stream,
        file_path,
        file_size,
        &mut buf,
        &mut total_sent,
        &mut last_emit,
        &mut last_bytes,
        cancel,
        state,
        evt,
    )
    .await?;

    wait_for_file_done(&mut stream, cancel).await
}

#[allow(clippy::too_many_arguments)]
async fn send_folder_task(
    state: &AppState,
    peer: &PeerInfo,
    plan: &FolderPlan,
    is_group: bool,
    group_id: Option<String>,
    group_name: Option<String>,
    batch: &BatchMeta,
    cancel: &CancelHandle,
    evt: &mut TransferEvent,
) -> Result<(), SendOutcome> {
    let wire_batch_id = batch.wire_batch_id.clone();
    let offer = WireMessage::FolderOffer {
        id: evt.id.clone(),
        from_id: state.id.clone(),
        from_name: state.name(),
        from_os: state.os.clone(),
        from_tcp_port: state.tcp_port,
        from_ips: our_ips(state),
        folder_name: plan.folder_name.clone(),
        file_count: plan.files.len() as u64,
        total_size: plan.total_size,
        is_group: is_group || group_id.is_some(),
        group_id,
        group_name,
        timestamp: evt.timestamp,
        batch_index: wire_batch_id.as_ref().and(batch.batch_index),
        batch_total: wire_batch_id.as_ref().and(batch.batch_total),
        batch_id: wire_batch_id,
    };
    let mut stream = send_offer_and_wait(state, peer, &offer, cancel).await?;

    evt.status = "transferring".to_string();
    state.emit("transfer-update", json!(&evt));

    for rel_dir in &plan.dirs {
        if cancel.is_cancelled() {
            return Err(SendOutcome::Cancelled);
        }
        let frame = WireMessage::FolderEntry {
            rel_path: rel_dir.clone(),
            is_dir: true,
            size: 0,
        };
        timeout(Duration::from_secs(15), write_frame(&mut stream, &frame))
            .await
            .map_err(|_| SendOutcome::Failed("发送目录结构超时".to_string()))?
            .map_err(|e| SendOutcome::Failed(format!("发送目录结构失败: {e}")))?;
    }

    let mut buf = vec![0u8; STREAM_CHUNK_SIZE];
    let mut total_sent = 0u64;
    let mut last_emit = Instant::now();
    let mut last_bytes = 0u64;

    for (rel_path, full_path, size) in &plan.files {
        if cancel.is_cancelled() {
            return Err(SendOutcome::Cancelled);
        }
        let frame = WireMessage::FolderEntry {
            rel_path: rel_path.clone(),
            is_dir: false,
            size: *size,
        };
        timeout(Duration::from_secs(15), write_frame(&mut stream, &frame))
            .await
            .map_err(|_| SendOutcome::Failed("发送文件头超时".to_string()))?
            .map_err(|e| SendOutcome::Failed(format!("发送文件头失败: {e}")))?;

        stream_file_bytes(
            &mut stream,
            full_path,
            *size,
            &mut buf,
            &mut total_sent,
            &mut last_emit,
            &mut last_bytes,
            cancel,
            state,
            evt,
        )
        .await?;
    }

    timeout(Duration::from_secs(15), write_frame(&mut stream, &WireMessage::FolderEnd))
        .await
        .map_err(|_| SendOutcome::Failed("发送结束标记超时".to_string()))?
        .map_err(|e| SendOutcome::Failed(format!("发送结束标记失败: {e}")))?;

    wait_for_file_done(&mut stream, cancel).await
}
