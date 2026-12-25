//! Command line interface for LanDrop (designed for automation / AI agents).
//!
//! When the GUI is running, CLI commands are forwarded to it over the localhost
//! IPC socket (instance.ipc) so they share the GUI's peers, groups and transfers.
//! When no GUI is running, a short-lived headless node is started with the same
//! identity/config so scripts can send or receive without opening a window.

use crate::config::{self, current_os};
use crate::network::{list_interfaces, DiscoveryConfig};
use crate::ops::{self, SendFilesResult};
use crate::protocol::{DEFAULT_DISCOVERY_PORT, DEFAULT_TCP_PORT};
use crate::state::{AppState, EventSink, NoopSink};
use crate::transfer::{bind_tcp_listener, spawn_tcp_server};
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, IsTerminal, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration, Instant};

const HELP: &str = r#"LanDrop CLI — 局域网设备发现、消息与文件快传（面向自动化 / AI 大模型）

用法:
  LanDrop cli [全局选项] <命令> [参数...]

全局选项:
  --json, -j        强制输出 JSON（非终端/管道下默认自动启用）
  --human           强制输出人类可读文本
  --help, -h        显示本帮助
  --version, -V     显示版本

命令:
  self | info                          显示本机信息与在线设备数量
  peers [--wait <秒>]                  列出在线设备（--wait 等待发现，默认 0）
  groups                               列出本地群组
  send-text <目标> <文本...>           发送文本消息（文本参数以空格拼接）
  send <目标> <路径...>                发送一个或多个文件/文件夹（别名 send-file）
  listen [--once] [--timeout <秒>] [--dir <接收目录>]
                                       headless 接收/监听（别名 serve）
  version                              显示版本

发送选项:
  --discover <秒>    等待目标设备被发现的秒数（默认 8）
  --timeout <秒>     等待传输完成的秒数（默认 300；0 表示一直等）
  --no-wait          只启动发送，不等待完成（便于长传输立即返回传输 id）

目标选择器 <目标>:
  设备 id / 设备名（精确或唯一子串）/ IP；
  all、* 或 __all__ 表示广播给所有在线设备；
  group:<群组 id 或 群组名> 表示发送到群组。

listen 说明:
  - GUI 未运行时启动 headless 节点，默认自动接收文件；--once 收到第一条
    入站消息/完成的文件后退出，--timeout 0 表示常驻（默认 60 秒）。
  - GUI 正在运行时通过本地 IPC 订阅事件，文件保存到 GUI 的接收目录。
  - JSON 模式下每行一个事件: {"event":"chat-message"|"transfer-update","data":{...}}

退出码:
  0 成功；1 执行失败/传输失败/超时；2 参数错误

示例:
  LanDrop cli peers --json
  LanDrop cli send-text "Alice" "hello from AI"
  LanDrop cli send Alice ./report.pdf --json
  LanDrop cli send all ./demo.zip --no-wait --json
  LanDrop cli listen --once --timeout 120 --dir ./received --json
"#;

#[derive(Default, Debug)]
struct Opts {
    json: Option<bool>,
    help: bool,
    version: bool,
    wait: Option<u64>,
    timeout: Option<u64>,
    discover: Option<u64>,
    once: bool,
    no_wait: bool,
    dir: Option<String>,
    positional: Vec<String>,
}

fn parse_u64(name: &str, val: &str) -> Result<u64, String> {
    val.trim()
        .parse::<u64>()
        .map_err(|_| format!("{name} 需要非负整数（秒），收到: {val}"))
}

fn parse_args(argv: &[String]) -> Result<Opts, String> {
    let mut o = Opts::default();
    let mut i = 0usize;
    let mut literal = false;
    while i < argv.len() {
        let a = &argv[i];
        if literal {
            o.positional.push(a.clone());
            i += 1;
            continue;
        }
        if a == "--" {
            literal = true;
            i += 1;
            continue;
        }
        match a.as_str() {
            "--json" | "-j" => o.json = Some(true),
            "--human" => o.json = Some(false),
            "--help" | "-h" => o.help = true,
            "--version" | "-V" => o.version = true,
            "--once" => o.once = true,
            "--no-wait" => o.no_wait = true,
            "--wait" | "--timeout" | "--discover" | "--dir" => {
                let name = a.as_str();
                let val = argv
                    .get(i + 1)
                    .ok_or_else(|| format!("{name} 缺少参数值"))?;
                i += 1;
                match name {
                    "--wait" => o.wait = Some(parse_u64(name, val)?),
                    "--timeout" => o.timeout = Some(parse_u64(name, val)?),
                    "--discover" => o.discover = Some(parse_u64(name, val)?),
                    "--dir" => o.dir = Some(val.clone()),
                    _ => {}
                }
            }
            other if other.starts_with('-') => {
                return Err(format!("未知参数: {other}（可用 -- 结束选项解析）"));
            }
            _ => o.positional.push(a.clone()),
        }
        i += 1;
    }
    Ok(o)
}

fn decide_json(o: &Opts) -> bool {
    o.json.unwrap_or_else(|| !std::io::stdout().is_terminal())
}

fn out_line(line: &str) {
    let mut out = std::io::stdout().lock();
    let _ = writeln!(out, "{line}");
    let _ = out.flush();
}

fn print_json(v: &Value) {
    out_line(&serde_json::to_string_pretty(v).unwrap_or_else(|_| "{}".to_string()));
}

fn print_json_compact(v: &Value) {
    out_line(&serde_json::to_string(v).unwrap_or_else(|_| "{}".to_string()));
}

fn fail(json_mode: bool, msg: &str, code: i32) -> i32 {
    if json_mode {
        print_json(&json!({ "ok": false, "error": msg }));
    } else {
        eprintln!("错误: {msg}");
    }
    code
}

fn usage_error(argv: &[String], msg: &str) -> i32 {
    let json_mode = argv.iter().any(|a| a == "--json" || a == "-j");
    fail(json_mode, msg, 2)
}

fn seconds_wait(secs: u64) -> Duration {
    if secs == 0 {
        Duration::from_secs(60 * 60 * 24 * 7)
    } else {
        Duration::from_secs(secs)
    }
}

/// Windows release builds use the GUI subsystem; reattach stdio to a parent console
/// when handles are missing so CLI output works from cmd/PowerShell.
#[cfg(windows)]
fn ensure_windows_console() {
    use windows_sys::Win32::Foundation::{GENERIC_READ, GENERIC_WRITE, INVALID_HANDLE_VALUE};
    use windows_sys::Win32::Storage::FileSystem::{
        CreateFileW, FILE_SHARE_READ, FILE_SHARE_WRITE, OPEN_EXISTING,
    };
    use windows_sys::Win32::System::Console::{
        AttachConsole, GetStdHandle, SetStdHandle, ATTACH_PARENT_PROCESS, STD_ERROR_HANDLE,
        STD_INPUT_HANDLE, STD_OUTPUT_HANDLE,
    };
    unsafe {
        let bad = |h: windows_sys::Win32::Foundation::HANDLE| {
            h.is_null() || h == INVALID_HANDLE_VALUE
        };
        let out = GetStdHandle(STD_OUTPUT_HANDLE);
        let err = GetStdHandle(STD_ERROR_HANDLE);
        if !bad(out) && !bad(err) {
            return;
        }
        if AttachConsole(ATTACH_PARENT_PROCESS) == 0 {
            return;
        }
        let open = |name: &[u16]| {
            CreateFileW(
                name.as_ptr(),
                GENERIC_READ | GENERIC_WRITE,
                FILE_SHARE_READ | FILE_SHARE_WRITE,
                std::ptr::null(),
                OPEN_EXISTING,
                0,
                std::ptr::null_mut(),
            )
        };
        let out_name: Vec<u16> = "CONOUT$\0".encode_utf16().collect();
        let in_name: Vec<u16> = "CONIN$\0".encode_utf16().collect();
        if bad(out) {
            let h = open(&out_name);
            if !bad(h) {
                SetStdHandle(STD_OUTPUT_HANDLE, h);
            }
        }
        if bad(err) {
            let h = open(&out_name);
            if !bad(h) {
                SetStdHandle(STD_ERROR_HANDLE, h);
            }
        }
        let inp = GetStdHandle(STD_INPUT_HANDLE);
        if bad(inp) {
            let h = open(&in_name);
            if !bad(h) {
                SetStdHandle(STD_INPUT_HANDLE, h);
            }
        }
    }
}

/// Returns Some(exit_code) if argv requests CLI mode; None lets the GUI start normally.
pub fn maybe_run_cli() -> Option<i32> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.is_empty() {
        return None;
    }
    let first = args[0].as_str();
    let cli_mode = matches!(
        first,
        "cli" | "--cli" | "--help" | "-h" | "--version" | "-V"
    );
    if !cli_mode {
        return None;
    }
    #[cfg(windows)]
    ensure_windows_console();
    let argv: &[String] = if first == "cli" || first == "--cli" {
        &args[1..]
    } else {
        &args[..]
    };
    let code = run_cli(argv);
    let _ = std::io::stdout().flush();
    let _ = std::io::stderr().flush();
    Some(code)
}

enum Backend {
    Rpc,
    Headless {
        state: Arc<AppState>,
        rt: tokio::runtime::Runtime,
    },
}

impl Backend {
    fn snapshot(&self) -> Result<Value, String> {
        match self {
            Backend::Rpc => {
                let resp = rpc_call(&json!({ "cmd": "snapshot" }))?;
                if resp.get("ok").and_then(Value::as_bool) != Some(true) {
                    let msg = resp
                        .get("error")
                        .and_then(Value::as_str)
                        .unwrap_or("获取 LanDrop 状态失败");
                    return Err(msg.to_string());
                }
                Ok(resp)
            }
            Backend::Headless { state, .. } => Ok(json!({
                "ok": true,
                "self": state.self_info(list_interfaces()),
                "peers": state.list_peers(),
                "groups": state.list_groups(),
            })),
        }
    }

    fn send_text(&self, peer_id: &str, text: &str) -> Result<Value, String> {
        match self {
            Backend::Rpc => rpc_call(&json!({
                "cmd": "send_text",
                "peer_id": peer_id,
                "text": text,
            })),
            Backend::Headless { state, rt } => {
                let evt = rt.block_on(ops::send_text_to(
                    state.clone(),
                    peer_id.to_string(),
                    text.to_string(),
                ))?;
                Ok(ops::send_text_response(evt))
            }
        }
    }

    fn send_files(
        &self,
        peer_id: &str,
        paths: Vec<String>,
        wait: bool,
        timeout_secs: u64,
    ) -> Result<Value, String> {
        match self {
            Backend::Rpc => rpc_call(&json!({
                "cmd": "send_files",
                "peer_id": peer_id,
                "paths": paths,
                "wait": wait,
                "timeout_secs": timeout_secs,
            })),
            Backend::Headless { state, rt } => {
                let rx = state.subscribe_events();
                let SendFilesResult {
                    transfers: initial,
                    errors,
                } = rt.block_on(ops::send_files_to(
                    state.clone(),
                    peer_id.to_string(),
                    paths,
                ))?;
                let (transfers, timed_out) = if wait && !initial.is_empty() {
                    rt.block_on(ops::wait_transfers(
                        rx,
                        &initial,
                        seconds_wait(timeout_secs),
                    ))
                } else {
                    (initial, false)
                };
                Ok(ops::send_files_response(errors, transfers, timed_out, wait))
            }
        }
    }
}

fn build_headless(
    lock_file: std::fs::File,
    dir: Option<&str>,
) -> Result<(Arc<AppState>, tokio::runtime::Runtime), String> {
    let rt = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(2)
        .enable_all()
        .build()
        .map_err(|e| format!("初始化异步运行时失败: {e}"))?;
    let loaded = config::load_or_init(Some(lock_file));
    let save_dir = match dir {
        Some(d) => {
            let p = PathBuf::from(d);
            let _ = std::fs::create_dir_all(&p);
            p
        }
        None => loaded.config.save_dir.clone(),
    };
    let ifaces = list_interfaces();
    let selected_nic = loaded
        .config
        .selected_nic
        .clone()
        .filter(|sel| ifaces.iter().any(|i| &i.ip == sel));
    let auto_accept = true; // headless nodes must work without a UI to approve offers
    let state = rt.block_on(async move {
        let listener = bind_tcp_listener(DEFAULT_TCP_PORT)
            .await
            .map_err(|e| format!("绑定 TCP 端口失败: {e}"))?;
        let tcp_port = listener
            .local_addr()
            .map_err(|e| format!("读取 TCP 端口失败: {e}"))?
            .port();
        let sink: Arc<dyn EventSink> = Arc::new(NoopSink);
        let state = Arc::new(AppState::new(
            loaded.config.device_id,
            loaded.config.device_name,
            current_os().to_string(),
            tcp_port,
            DEFAULT_DISCOVERY_PORT,
            save_dir,
            auto_accept,
            selected_nic,
            loaded.config.close_to_tray,
            loaded.config.notify_enabled,
            loaded.config.auto_start,
            loaded.config.groups,
            true,
            Some(loaded.config_path),
            loaded.lock_file,
            sink,
        ));
        spawn_tcp_server(state.clone(), listener);
        crate::network::spawn_discovery(
            state.clone(),
            DiscoveryConfig::with_port(DEFAULT_DISCOVERY_PORT),
        );
        Ok::<_, String>(state)
    })?;
    Ok((state, rt))
}

fn rpc_connect() -> Result<TcpStream, String> {
    let ipc_file = config::config_dir().join("instance.ipc");
    let mut last_err = "尚未写出 instance.ipc".to_string();
    for _ in 0..40 {
        if let Ok(text) = std::fs::read_to_string(&ipc_file) {
            if let Ok(port) = text.trim().parse::<u16>() {
                let addr = SocketAddr::from(([127, 0, 0, 1], port));
                match TcpStream::connect_timeout(&addr, Duration::from_millis(300)) {
                    Ok(stream) => {
                        let _ = stream.set_write_timeout(Some(Duration::from_secs(5)));
                        return Ok(stream);
                    }
                    Err(e) => last_err = e.to_string(),
                }
            }
        }
        std::thread::sleep(Duration::from_millis(80));
    }
    Err(format!(
        "无法连接正在运行的 LanDrop 实例（{last_err}）；可尝试重启 LanDrop"
    ))
}

fn rpc_call(req: &Value) -> Result<Value, String> {
    let mut stream = rpc_connect()?;
    let line = serde_json::to_string(req).map_err(|e| format!("序列化请求失败: {e}"))?;
    stream
        .write_all(line.as_bytes())
        .and_then(|_| stream.write_all(b"\n"))
        .and_then(|_| stream.flush())
        .map_err(|e| format!("写入 IPC 请求失败: {e}"))?;
    let mut reader = BufReader::new(stream);
    let mut resp = String::new();
    reader
        .read_line(&mut resp)
        .map_err(|e| format!("读取 IPC 响应失败: {e}"))?;
    if resp.trim().is_empty() {
        return Err("LanDrop 实例没有返回响应".to_string());
    }
    serde_json::from_str(resp.trim()).map_err(|e| format!("解析 IPC 响应失败: {e}"))
}

fn emit_listen_event(v: &Value, json_mode: bool) {
    if json_mode {
        print_json_compact(v);
        return;
    }
    let event = v.get("event").and_then(Value::as_str).unwrap_or("event");
    let data = v.get("data").cloned().unwrap_or(Value::Null);
    match event {
        "chat-message" => {
            let from = data.get("from_name").and_then(Value::as_str).unwrap_or("?");
            let text = data.get("text").and_then(Value::as_str).unwrap_or("");
            let group = data
                .get("group_name")
                .and_then(Value::as_str)
                .map(|g| format!("[{g}] "))
                .unwrap_or_default();
            out_line(&format!("[消息] {group}{from}: {text}"));
        }
        "transfer-update" => {
            let outgoing = data
                .get("outgoing")
                .and_then(Value::as_bool)
                .unwrap_or(false);
            let status = data.get("status").and_then(Value::as_str).unwrap_or("?");
            let from = data.get("from_name").and_then(Value::as_str).unwrap_or("?");
            let file = data.get("file_name").and_then(Value::as_str).unwrap_or("?");
            let size = data.get("file_size").and_then(Value::as_u64).unwrap_or(0);
            let saved = data
                .get("save_path")
                .and_then(Value::as_str)
                .map(|p| format!(" -> {p}"))
                .unwrap_or_default();
            let dir = data
                .get("is_dir")
                .and_then(Value::as_bool)
                .unwrap_or(false);
            let kind = if dir { "文件夹" } else { "文件" };
            let side = if outgoing { "发出" } else { "收到" };
            out_line(&format!(
                "[{kind}] {side} {from} 的 {file} [{status}] {size} 字节{saved}"
            ));
        }
        _ => print_json_compact(v),
    }
}

fn listen_via_rpc(once: bool, timeout_secs: u64, json_mode: bool) -> Result<i32, String> {
    let mut stream = rpc_connect()?;
    let req = json!({
        "cmd": "listen",
        "once": once,
        "timeout_secs": timeout_secs,
    });
    let line = serde_json::to_string(&req).map_err(|e| format!("序列化请求失败: {e}"))?;
    stream
        .write_all(line.as_bytes())
        .and_then(|_| stream.write_all(b"\n"))
        .and_then(|_| stream.flush())
        .map_err(|e| format!("写入 IPC 请求失败: {e}"))?;
    let reader = BufReader::new(stream);
    for line in reader.lines() {
        let line = line.map_err(|e| format!("读取 IPC 事件失败: {e}"))?;
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let v: Value = match serde_json::from_str(trimmed) {
            Ok(v) => v,
            Err(_) => {
                out_line(trimmed);
                continue;
            }
        };
        if v.get("event").is_some() {
            emit_listen_event(&v, json_mode);
        } else if v.get("ok").and_then(Value::as_bool) == Some(false) {
            let msg = v
                .get("error")
                .and_then(Value::as_str)
                .unwrap_or("监听失败");
            return Err(msg.to_string());
        }
    }
    Ok(0)
}

fn listen_headless(
    state: &Arc<AppState>,
    rt: &tokio::runtime::Runtime,
    once: bool,
    timeout_secs: u64,
    json_mode: bool,
) -> Result<i32, String> {
    let mut rx = state.subscribe_events();
    let deadline = if timeout_secs == 0 {
        None
    } else {
        Some(Instant::now() + Duration::from_secs(timeout_secs))
    };
    rt.block_on(async move {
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
                        emit_listen_event(&line, json_mode);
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
    Ok(0)
}

enum PeerMatch {
    One(String),
    Ambiguous(Vec<String>),
    None,
}

fn match_peer(peers: &[Value], selector: &str) -> PeerMatch {
    let sel = selector.trim();
    if sel.is_empty() {
        return PeerMatch::None;
    }
    let lower = sel.to_lowercase();
    let get_id = |p: &Value| p.get("id").and_then(Value::as_str).unwrap_or("").to_string();
    let label = |p: &Value| {
        let name = p.get("name").and_then(Value::as_str).unwrap_or("?");
        format!("{name}({})", get_id(p))
    };
    let collect = |list: Vec<&Value>| -> PeerMatch {
        if list.len() == 1 {
            PeerMatch::One(get_id(list[0]))
        } else if list.len() > 1 {
            PeerMatch::Ambiguous(list.iter().map(|p| label(p)).collect())
        } else {
            PeerMatch::None
        }
    };

    if let Some(p) = peers.iter().find(|p| get_id(p) == sel) {
        return PeerMatch::One(get_id(p));
    }
    let by_name: Vec<&Value> = peers
        .iter()
        .filter(|p| {
            p.get("name")
                .and_then(Value::as_str)
                .map(|n| n.to_lowercase() == lower)
                .unwrap_or(false)
        })
        .collect();
    if !by_name.is_empty() {
        return collect(by_name);
    }
    let by_ip: Vec<&Value> = peers
        .iter()
        .filter(|p| {
            p.get("ip").and_then(Value::as_str) == Some(sel)
                || p.get("ips")
                    .and_then(Value::as_array)
                    .map(|a| a.iter().any(|v| v.as_str() == Some(sel)))
                    .unwrap_or(false)
        })
        .collect();
    if !by_ip.is_empty() {
        return collect(by_ip);
    }
    let by_prefix: Vec<&Value> = peers
        .iter()
        .filter(|p| get_id(p).starts_with(sel))
        .collect();
    if !by_prefix.is_empty() {
        return collect(by_prefix);
    }
    if sel.chars().count() >= 2 {
        let by_sub: Vec<&Value> = peers
            .iter()
            .filter(|p| {
                p.get("name")
                    .and_then(Value::as_str)
                    .map(|n| n.to_lowercase().contains(&lower))
                    .unwrap_or(false)
            })
            .collect();
        if !by_sub.is_empty() {
            return collect(by_sub);
        }
    }
    PeerMatch::None
}

fn resolve_target(backend: &Backend, selector: &str, discover_secs: u64) -> Result<String, String> {
    let sel = selector.trim();
    if sel.is_empty() {
        return Err("目标设备不能为空".to_string());
    }
    let lower = sel.to_lowercase();
    if matches!(lower.as_str(), "all" | "__all__" | "*") {
        return Ok("__all__".to_string());
    }
    if let Some(group_sel) = sel.strip_prefix("group:") {
        let snap = backend.snapshot()?;
        let groups = snap
            .get("groups")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        let group_sel_lower = group_sel.trim().to_lowercase();
        let found = groups.iter().find(|g| {
            let gid = g.get("id").and_then(Value::as_str).unwrap_or("");
            let gname = g.get("name").and_then(Value::as_str).unwrap_or("");
            gid == group_sel.trim() || gname.to_lowercase() == group_sel_lower
        });
        return match found.and_then(|g| g.get("id").and_then(Value::as_str)) {
            Some(gid) => Ok(format!("group:{gid}")),
            None => Err(format!("群组不存在或未加入: {group_sel}")),
        };
    }

    let deadline = Instant::now() + Duration::from_secs(discover_secs);
    loop {
        let snap = backend.snapshot()?;
        let peers = snap
            .get("peers")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        match match_peer(&peers, sel) {
            PeerMatch::One(id) => return Ok(id),
            PeerMatch::Ambiguous(labels) => {
                return Err(format!(
                    "目标「{sel}」匹配到多台设备: {}；请使用完整 id 或 IP",
                    labels.join(", ")
                ));
            }
            PeerMatch::None => {}
        }
        if Instant::now() >= deadline {
            return Err(format!(
                "未找到在线设备「{sel}」（可先用 `LanDrop cli peers --wait 5 --json` 查看）"
            ));
        }
        std::thread::sleep(Duration::from_millis(250));
    }
}

fn absolutize_path(raw: &str) -> String {
    let p = PathBuf::from(raw);
    let abs = if p.is_absolute() {
        p
    } else {
        match std::env::current_dir() {
            Ok(cwd) => cwd.join(p),
            Err(_) => p,
        }
    };
    abs.to_string_lossy().to_string()
}

fn run_cli(argv: &[String]) -> i32 {
    let o = match parse_args(argv) {
        Ok(o) => o,
        Err(e) => return usage_error(argv, &e),
    };
    let json_mode = decide_json(&o);

    if o.version {
        if json_mode {
            print_json(&json!({
                "ok": true,
                "name": "LanDrop",
                "version": env!("CARGO_PKG_VERSION"),
                "os": current_os(),
            }));
        } else {
            out_line(&format!("LanDrop {}", env!("CARGO_PKG_VERSION")));
        }
        return 0;
    }
    if o.help || o.positional.is_empty() {
        out_line(HELP.trim_end());
        return 0;
    }

    let command = o.positional[0].as_str();
    let args = &o.positional[1..];

    match command {
        "help" => {
            out_line(HELP.trim_end());
            return 0;
        }
        "version" => {
            if json_mode {
                print_json(&json!({
                    "ok": true,
                    "name": "LanDrop",
                    "version": env!("CARGO_PKG_VERSION"),
                    "os": current_os(),
                }));
            } else {
                out_line(&format!("LanDrop {}", env!("CARGO_PKG_VERSION")));
            }
            return 0;
        }
        _ => {}
    }

    // Validate positional arguments before starting any node/RPC.
    match command {
        "self" | "info" | "peers" | "groups" | "listen" | "serve" => {
            if !args.is_empty() {
                return usage_error(argv, &format!("{command} 不接受额外位置参数: {}", args.join(" ")));
            }
        }
        "send-text" | "message" => {
            if args.len() < 2 {
                return usage_error(argv, "用法: LanDrop cli send-text <目标> <文本...>");
            }
            if args[1..].join(" ").trim().is_empty() {
                return usage_error(argv, "消息内容不能为空");
            }
        }
        "send" | "send-file" | "send-files" => {
            if args.len() < 2 {
                return usage_error(argv, "用法: LanDrop cli send <目标> <路径...>");
            }
        }
        other => {
            return usage_error(argv, &format!("未知命令: {other}（LanDrop cli --help 查看用法）"));
        }
    }

    let cfg_dir = config::config_dir();
    let lock = config::try_acquire_instance_lock(&cfg_dir);
    let backend = if let Some(lock_file) = lock {
        match build_headless(lock_file, o.dir.as_deref()) {
            Ok((state, rt)) => Backend::Headless { state, rt },
            Err(e) => return fail(json_mode, &e, 1),
        }
    } else {
        Backend::Rpc
    };

    match command {
        "self" | "info" => cmd_self(&backend, json_mode),
        "peers" => cmd_peers(&backend, &o, json_mode),
        "groups" => cmd_groups(&backend, json_mode),
        "send-text" | "message" => cmd_send_text(&backend, args, &o, json_mode),
        "send" | "send-file" | "send-files" => cmd_send_files(&backend, args, &o, json_mode),
        "listen" | "serve" => {
            if matches!(backend, Backend::Rpc) && o.dir.is_some() {
                return fail(
                    json_mode,
                    "--dir 仅在 GUI 未运行（headless 监听）时可用；GUI 运行中文件保存到 GUI 接收目录",
                    2,
                );
            }
            let timeout = o.timeout.unwrap_or(60);
            let result = match &backend {
                Backend::Rpc => listen_via_rpc(o.once, timeout, json_mode),
                Backend::Headless { state, rt } => {
                    listen_headless(state, rt, o.once, timeout, json_mode)
                }
            };
            match result {
                Ok(code) => code,
                Err(e) => fail(json_mode, &e, 1),
            }
        }
        _ => usage_error(argv, &format!("未知命令: {command}")),
    }
}

fn cmd_self(backend: &Backend, json_mode: bool) -> i32 {
    let snap = match backend.snapshot() {
        Ok(v) => v,
        Err(e) => return fail(json_mode, &e, 1),
    };
    let me = snap.get("self").cloned().unwrap_or(Value::Null);
    let peers = snap
        .get("peers")
        .and_then(Value::as_array)
        .map(|a| a.len())
        .unwrap_or(0);
    if json_mode {
        print_json(&json!({ "ok": true, "self": me, "peers_online": peers }));
    } else {
        let s = |k: &str| me.get(k).and_then(Value::as_str).unwrap_or("").to_string();
        let n = |k: &str| me.get(k).and_then(Value::as_u64).unwrap_or(0);
        out_line(&format!("设备名: {}", s("name")));
        out_line(&format!("设备 ID: {}", s("id")));
        out_line(&format!("系统: {}", s("os")));
        out_line(&format!("地址: {}:{}", s("primary_ip"), n("tcp_port")));
        out_line(&format!("版本: v{}", s("version")));
        out_line(&format!("接收目录: {}", s("save_dir")));
        out_line(&format!("在线设备: {peers}"));
    }
    0
}

fn cmd_peers(backend: &Backend, o: &Opts, json_mode: bool) -> i32 {
    let wait_secs = o.wait.unwrap_or(0);
    let deadline = Instant::now() + Duration::from_secs(wait_secs);
    loop {
        let snap = match backend.snapshot() {
            Ok(v) => v,
            Err(e) => return fail(json_mode, &e, 1),
        };
        let peers = snap
            .get("peers")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        if !peers.is_empty() || Instant::now() >= deadline {
            if json_mode {
                print_json(&json!({
                    "ok": true,
                    "count": peers.len(),
                    "peers": peers,
                }));
            } else if peers.is_empty() {
                out_line("没有发现在线设备");
            } else {
                for p in &peers {
                    let name = p.get("name").and_then(Value::as_str).unwrap_or("?");
                    let os = p.get("os").and_then(Value::as_str).unwrap_or("?");
                    let ip = p.get("ip").and_then(Value::as_str).unwrap_or("?");
                    let port = p.get("tcp_port").and_then(Value::as_u64).unwrap_or(0);
                    let id = p.get("id").and_then(Value::as_str).unwrap_or("?");
                    out_line(&format!("- {name} ({os}) {ip}:{port} id={id}"));
                }
            }
            return 0;
        }
        std::thread::sleep(Duration::from_millis(250));
    }
}

fn cmd_groups(backend: &Backend, json_mode: bool) -> i32 {
    let snap = match backend.snapshot() {
        Ok(v) => v,
        Err(e) => return fail(json_mode, &e, 1),
    };
    let groups = snap
        .get("groups")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    if json_mode {
        print_json(&json!({ "ok": true, "groups": groups }));
    } else if groups.is_empty() {
        out_line("没有加入任何群组");
    } else {
        for g in &groups {
            let name = g.get("name").and_then(Value::as_str).unwrap_or("?");
            let id = g.get("id").and_then(Value::as_str).unwrap_or("?");
            let count = g
                .get("members")
                .and_then(Value::as_array)
                .map(|a| a.len())
                .unwrap_or(0);
            out_line(&format!("- {name} id={id} 成员数={count}"));
        }
    }
    0
}

fn cmd_send_text(backend: &Backend, args: &[String], o: &Opts, json_mode: bool) -> i32 {
    let selector = &args[0];
    let text = args[1..].join(" ");
    let discover_secs = o.discover.unwrap_or(8);
    let peer_id = match resolve_target(backend, selector, discover_secs) {
        Ok(id) => id,
        Err(e) => return fail(json_mode, &e, 1),
    };
    let resp = match backend.send_text(&peer_id, &text) {
        Ok(v) => v,
        Err(e) => return fail(json_mode, &e, 1),
    };
    let ok = resp.get("ok").and_then(Value::as_bool).unwrap_or(false);
    if json_mode {
        print_json(&resp);
    } else if ok {
        out_line(&format!("已发送给 {selector}: {text}"));
    } else {
        let msg = resp
            .get("error")
            .and_then(Value::as_str)
            .unwrap_or("发送失败");
        eprintln!("发送失败: {msg}");
    }
    if ok {
        0
    } else {
        1
    }
}

fn cmd_send_files(backend: &Backend, args: &[String], o: &Opts, json_mode: bool) -> i32 {
    let selector = &args[0];
    let paths: Vec<String> = args[1..].iter().map(|p| absolutize_path(p)).collect();
    let discover_secs = o.discover.unwrap_or(8);
    let wait = !o.no_wait;
    let timeout_secs = o.timeout.unwrap_or(300);
    let peer_id = match resolve_target(backend, selector, discover_secs) {
        Ok(id) => id,
        Err(e) => return fail(json_mode, &e, 1),
    };
    let resp = match backend.send_files(&peer_id, paths, wait, timeout_secs) {
        Ok(v) => v,
        Err(e) => return fail(json_mode, &e, 1),
    };
    let ok = resp.get("ok").and_then(Value::as_bool).unwrap_or(false);
    if json_mode {
        print_json(&resp);
    } else {
        let transfers = resp
            .get("transfers")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        for t in &transfers {
            let status = t.get("status").and_then(Value::as_str).unwrap_or("?");
            let file = t.get("file_name").and_then(Value::as_str).unwrap_or("?");
            let peer = t.get("peer_name").and_then(Value::as_str).unwrap_or("?");
            let size = t.get("file_size").and_then(Value::as_u64).unwrap_or(0);
            let done = t.get("transferred").and_then(Value::as_u64).unwrap_or(0);
            let saved = t
                .get("save_path")
                .and_then(Value::as_str)
                .map(|p| format!(" -> {p}"))
                .unwrap_or_default();
            out_line(&format!("[{status}] {file} -> {peer} ({done}/{size} 字节){saved}"));
        }
        if let Some(errors) = resp.get("errors").and_then(Value::as_array) {
            for e in errors {
                if let Some(s) = e.as_str() {
                    eprintln!("错误: {s}");
                }
            }
        }
        if resp
            .get("timed_out")
            .and_then(Value::as_bool)
            .unwrap_or(false)
        {
            eprintln!("等待传输完成超时（传输仍在后台继续）");
        } else if let Some(err) = resp.get("error").and_then(Value::as_str) {
            if !ok {
                eprintln!("发送失败: {err}");
            }
        }
    }
    if ok {
        0
    } else {
        1
    }
}
