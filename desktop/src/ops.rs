//! Shared high-level operations used by Tauri commands, the local CLI RPC bridge,
//! and the headless CLI runtime.

use crate::state::{AppState, ChatEvent, TransferEvent};
use crate::transfer::{
    scan_folder, send_chat, send_custom_group_chat, send_group_chat, start_send_file_with_batch,
    start_send_folder_with_batch, BatchMeta, FolderPlan,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::broadcast;
use uuid::Uuid;

enum PreparedSend {
    File(PathBuf),
    Folder(Arc<FolderPlan>),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SendFilesResult {
    pub transfers: Vec<TransferEvent>,
    pub errors: Vec<String>,
}

/// Send a text message to a peer, broadcast (`__all__`), or group (`group:<id>`).
pub async fn send_text_to(
    state: Arc<AppState>,
    peer_id: String,
    text: String,
) -> Result<ChatEvent, String> {
    if peer_id == "__all__" {
        send_group_chat(state, text).await
    } else if let Some(gid) = peer_id.strip_prefix("group:") {
        send_custom_group_chat(state, gid.to_string(), text).await
    } else {
        send_chat(state, peer_id, text).await
    }
}

/// Send files and/or folders to a peer, broadcast, or group.
pub async fn send_files_to(
    state: Arc<AppState>,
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

    let mut prepared: Vec<PreparedSend> = Vec::with_capacity(paths.len());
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
                Ok(plan) => prepared.push(PreparedSend::Folder(plan)),
                Err(e) => errors.push(e),
            }
        } else if meta.is_file() {
            prepared.push(PreparedSend::File(path));
        } else {
            errors.push(format!("已跳过不支持的路径类型「{raw_path}」"));
        }
    }

    let batch_total = prepared.len() as u32;
    let target_count = targets.len() as u32;
    let local_batch_id = if batch_total > 1 || is_group {
        Some(Uuid::new_v4().to_string())
    } else {
        None
    };
    let wire_batch_id = if batch_total > 1 {
        local_batch_id.clone()
    } else {
        None
    };

    let mut transfers = Vec::new();
    for (idx, item) in prepared.into_iter().enumerate() {
        let batch = BatchMeta {
            local_batch_id: local_batch_id.clone(),
            wire_batch_id: wire_batch_id.clone(),
            batch_index: local_batch_id.as_ref().map(|_| idx as u32),
            batch_total: local_batch_id.as_ref().map(|_| batch_total),
            target_count: Some(target_count),
        };
        match item {
            PreparedSend::Folder(plan) => {
                for target_id in &targets {
                    match start_send_folder_with_batch(
                        state.clone(),
                        target_id.clone(),
                        plan.clone(),
                        is_group,
                        group_id.clone(),
                        group_name.clone(),
                        batch.clone(),
                    )
                    .await
                    {
                        Ok(evt) => transfers.push(evt),
                        Err(e) => errors.push(e),
                    }
                }
            }
            PreparedSend::File(path) => {
                for target_id in &targets {
                    match start_send_file_with_batch(
                        state.clone(),
                        target_id.clone(),
                        path.clone(),
                        is_group,
                        group_id.clone(),
                        group_name.clone(),
                        batch.clone(),
                    )
                    .await
                    {
                        Ok(evt) => transfers.push(evt),
                        Err(e) => errors.push(e),
                    }
                }
            }
        }
    }

    Ok(SendFilesResult { transfers, errors })
}

pub fn is_terminal_transfer_status(status: &str) -> bool {
    matches!(status, "completed" | "failed" | "declined" | "cancelled")
}

/// Build the uniform JSON response used by both the GUI RPC bridge and headless CLI.
pub fn send_text_response(evt: ChatEvent) -> Value {
    let ok = evt.status == "sent";
    let error = if ok {
        None
    } else {
        Some(evt.error.clone().unwrap_or_else(|| "发送失败".to_string()))
    };
    let mut v = serde_json::json!({ "ok": ok, "message": evt });
    if let Some(e) = error {
        v["error"] = serde_json::json!(e);
    }
    v
}

pub fn send_files_response(
    errors: Vec<String>,
    transfers: Vec<TransferEvent>,
    timed_out: bool,
    wait: bool,
) -> Value {
    let all_completed = !transfers.is_empty() && transfers.iter().all(|t| t.status == "completed");
    let ok = errors.is_empty()
        && if wait {
            !timed_out && all_completed
        } else {
            !transfers.is_empty()
        };
    let error = if ok {
        None
    } else if timed_out {
        Some("等待传输完成超时".to_string())
    } else if transfers.is_empty() && errors.is_empty() {
        Some("没有启动任何传输".to_string())
    } else if wait && !all_completed {
        Some("传输未全部完成".to_string())
    } else {
        None
    };
    let mut v = serde_json::json!({
        "ok": ok,
        "transfers": transfers,
        "errors": errors,
        "timed_out": timed_out,
    });
    if let Some(e) = error {
        v["error"] = serde_json::json!(e);
    }
    v
}

/// Wait for all given transfer ids to reach a terminal state (or timeout).
/// `rx` must be obtained via `state.subscribe_events()` *before* starting the transfer.
pub async fn wait_transfers(
    mut rx: broadcast::Receiver<(String, Value)>,
    initial: &[TransferEvent],
    timeout: Duration,
) -> (Vec<TransferEvent>, bool) {
    let order: Vec<String> = initial.iter().map(|t| t.id.clone()).collect();
    let mut map: HashMap<String, TransferEvent> = initial
        .iter()
        .map(|t| (t.id.clone(), t.clone()))
        .collect();

    let all_done = |map: &HashMap<String, TransferEvent>| {
        order.iter().all(|id| {
            map.get(id)
                .map(|t| is_terminal_transfer_status(&t.status))
                .unwrap_or(true)
        })
    };

    let mut timed_out = false;
    if !all_done(&map) {
        let deadline = tokio::time::Instant::now() + timeout;
        loop {
            if all_done(&map) {
                break;
            }
            let remaining = deadline.saturating_duration_since(tokio::time::Instant::now());
            if remaining.is_zero() {
                timed_out = true;
                break;
            }
            match tokio::time::timeout(remaining, rx.recv()).await {
                Err(_) => {
                    timed_out = true;
                    break;
                }
                Ok(Err(broadcast::error::RecvError::Closed)) => {
                    timed_out = true;
                    break;
                }
                Ok(Err(broadcast::error::RecvError::Lagged(_))) => continue,
                Ok(Ok((event, payload))) => {
                    if event != "transfer-update" {
                        continue;
                    }
                    if let Ok(te) = serde_json::from_value::<TransferEvent>(payload) {
                        if map.contains_key(&te.id) {
                            map.insert(te.id.clone(), te);
                        }
                    }
                }
            }
        }
    }

    let results = order
        .into_iter()
        .filter_map(|id| map.get(&id).cloned())
        .collect();
    (results, timed_out)
}

/// Filter broadcast events to the ones an AI CLI listener cares about:
/// incoming chat messages, incoming file offers still waiting for a decision,
/// and terminal incoming transfer updates.
pub fn listen_event_payload(event: &str, payload: &Value) -> Option<Value> {
    match event {
        "chat-message" => {
            if payload
                .get("outgoing")
                .and_then(Value::as_bool)
                .unwrap_or(false)
            {
                None
            } else {
                Some(payload.clone())
            }
        }
        "transfer-update" => {
            if payload
                .get("outgoing")
                .and_then(Value::as_bool)
                .unwrap_or(false)
            {
                return None;
            }
            let status = payload.get("status").and_then(Value::as_str).unwrap_or("");
            if status == "pending" || is_terminal_transfer_status(status) {
                Some(payload.clone())
            } else {
                None
            }
        }
        _ => None,
    }
}
