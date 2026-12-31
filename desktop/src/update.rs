//! 自更新：下载 GitHub Release 产物并替换为带新版本号的文件。
//!
//! - 默认自动探测本机代理（环境变量 / 系统代理 / 常见本地代理端口），无需用户开关；
//! - 所有网络请求都在程序进程内完成（不走 curl / PowerShell），不会弹出命令行窗口；
//! - Windows：启动自身隐藏更新辅助模式，等主进程退出后把新 exe 放到新文件名（如 LanDrop-0.4.7-x64.exe）并删除旧 exe，再启动新版本；
//! - Linux AppImage：把新版本写到同目录的新文件名（如 LanDrop-0.4.7-amd64.AppImage），删除旧文件后启动；
//! - Linux deb：/usr/bin 需要 root，普通用户下载到 ~/Downloads 供手动安装。

use std::io::{Read, Write};
use std::path::{Path, PathBuf};
#[cfg(any(target_os = "windows", all(unix, not(target_os = "macos"))))]
use std::process::Command;
use std::process::Stdio;
use std::time::Duration;

/// 当前平台的更新标识，前端据此挑选 GitHub Release 里的资产文件名。
pub fn platform_tag() -> String {
    #[cfg(target_os = "windows")]
    {
        return "windows-x64".to_string();
    }

    #[cfg(target_os = "macos")]
    {
        return "macos-x64".to_string();
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        if std::env::var_os("APPIMAGE").is_some() {
            return "linux-appimage-amd64".to_string();
        }
        return "linux-deb-amd64".to_string();
    }

    #[allow(unreachable_code)]
    "unknown".to_string()
}

fn url_is_allowed(url: &str) -> bool {
    if !url.starts_with("https://") {
        return false;
    }
    let host = url
        .trim_start_matches("https://")
        .split('/')
        .next()
        .unwrap_or("")
        .to_ascii_lowercase();
    host == "github.com"
        || host.ends_with(".github.com")
        || host == "objects.githubusercontent.com"
        || host.ends_with(".githubusercontent.com")
        || host == "aka.doubaocdn.com"
}

// ---------- 本地代理（默认启用，无需开关） ----------

fn normalize_proxy(raw: &str) -> Option<String> {
    let s = raw.trim();
    if s.is_empty() {
        return None;
    }
    let lower = s.to_ascii_lowercase();
    if lower.starts_with("http://")
        || lower.starts_with("https://")
        || lower.starts_with("socks5://")
        || lower.starts_with("socks5h://")
        || lower.starts_with("socks4://")
        || lower.starts_with("socks4a://")
    {
        Some(s.to_string())
    } else if lower.starts_with("socks://") {
        Some(format!("socks5h://{}", &s[8..]))
    } else {
        Some(format!("http://{s}"))
    }
}

/// 解析 Windows 系统代理（注册表 Internet Settings），支持 "host:port" 以及 "http=...;https=..." 形式。
pub fn parse_proxy_server(server: &str) -> Option<String> {
    let s = server.trim();
    if s.is_empty() {
        return None;
    }
    if s.contains('=') {
        let mut http = None;
        let mut https = None;
        for part in s.split(';') {
            if let Some((k, v)) = part.split_once('=') {
                let p = normalize_proxy(v);
                if p.is_none() {
                    continue;
                }
                match k.trim().to_ascii_lowercase().as_str() {
                    "https" => https = p,
                    "http" => http = p,
                    _ => {}
                }
            }
        }
        https.or(http)
    } else {
        normalize_proxy(s)
    }
}

#[cfg(target_os = "windows")]
fn windows_system_proxy() -> Option<String> {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let key = hkcu
        .open_subkey("Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings")
        .ok()?;
    let enabled = key.get_value::<u32, _>("ProxyEnable").unwrap_or(0);
    if enabled == 0 {
        return None;
    }
    let server = key.get_value::<String, _>("ProxyServer").ok()?;
    parse_proxy_server(&server)
}

fn tcp_port_open(port: u16) -> bool {
    use std::net::{SocketAddr, TcpStream};
    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    TcpStream::connect_timeout(&addr, Duration::from_millis(90)).is_ok()
}

/// 本机可用的代理列表：环境变量 → 系统代理 → 常见本地代理客户端的监听端口。
/// 全部按顺序尝试，失败后自动回退直连。
pub fn local_proxy_candidates() -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    let mut push = |list: &mut Vec<String>, p: Option<String>| {
        if let Some(p) = p {
            if !list.contains(&p) {
                list.push(p);
            }
        }
    };

    for key in [
        "HTTPS_PROXY",
        "https_proxy",
        "ALL_PROXY",
        "all_proxy",
        "HTTP_PROXY",
        "http_proxy",
    ] {
        if let Ok(v) = std::env::var(key) {
            push(&mut out, normalize_proxy(&v));
        }
    }

    #[cfg(target_os = "windows")]
    {
        push(&mut out, windows_system_proxy());
    }

    // 常见本地代理客户端默认端口：Clash / Clash Verge / v2rayN / sing-box / Shadowsocks / Privoxy 等
    const LOCAL_PROXY_PORTS: &[(&str, u16)] = &[
        ("http://127.0.0.1:", 7890),
        ("http://127.0.0.1:", 7897),
        ("http://127.0.0.1:", 7891),
        ("http://127.0.0.1:", 10809),
        ("socks5h://127.0.0.1:", 10808),
        ("socks5h://127.0.0.1:", 1080),
        ("http://127.0.0.1:", 2080),
        ("http://127.0.0.1:", 8118),
        ("http://127.0.0.1:", 8889),
    ];
    for (prefix, port) in LOCAL_PROXY_PORTS {
        if tcp_port_open(*port) {
            let cand = format!("{prefix}{port}");
            if !out.contains(&cand) {
                out.push(cand);
            }
        }
    }
    out.truncate(4);
    out
}

/// 代理尝试顺序：先本机代理，最后直连。
fn try_order() -> Vec<Option<String>> {
    let mut order: Vec<Option<String>> = local_proxy_candidates().into_iter().map(Some).collect();
    order.push(None);
    order
}

// ---------- 进程内 HTTPS 请求（ureq） ----------

/// ureq 的 SOCKS 代理实现只接受 socks5:// 前缀，这里把 socks5h:// / socks:// 归一化。
fn proxy_for_ureq(proxy: &str) -> String {
    let trimmed = proxy.trim();
    let lower = trimmed.to_ascii_lowercase();
    if lower.starts_with("socks5h://") {
        return format!("socks5://{}", &trimmed[10..]);
    }
    if lower.starts_with("socks://") {
        return format!("socks5://{}", &trimmed[8..]);
    }
    trimmed.to_string()
}

fn build_agent(
    proxy: Option<&str>,
    connect_timeout: u64,
    read_timeout: u64,
) -> Result<ureq::Agent, String> {
    let mut builder = ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(connect_timeout.max(1)))
        .timeout_read(Duration::from_secs(read_timeout.max(1)))
        .timeout_write(Duration::from_secs(read_timeout.max(1)));
    if let Some(p) = proxy {
        let proxy_url = proxy_for_ureq(p);
        let parsed = ureq::Proxy::new(&proxy_url)
            .map_err(|e| format!("本机代理配置无效（{p}）: {e}"))?;
        builder = builder.proxy(parsed);
    }
    Ok(builder.build())
}

fn temp_dir() -> PathBuf {
    std::env::temp_dir().join("landrop-update")
}

/// 读取 GitHub API 等文本接口：程序进程内直接发 HTTPS 请求，自动尝试本机代理，失败回退直连。
pub fn fetch_text(url: &str, connect_timeout: u64, max_time: u64) -> Result<String, String> {
    if !url_is_allowed(url) {
        return Err("地址不在允许范围内".to_string());
    }
    let mut last_err = String::from("无法连接网络，请检查网络或代理设置");

    for proxy in try_order() {
        let agent = match build_agent(proxy.as_deref(), connect_timeout, max_time) {
            Ok(agent) => agent,
            Err(err) => {
                last_err = err;
                continue;
            }
        };
        let response = agent
            .get(url)
            .set("Accept", "application/vnd.github+json")
            .set("User-Agent", "LanDrop")
            .call();
        match response {
            Ok(resp) => {
                let mut text = String::new();
                let read = resp
                    .into_reader()
                    .take(4 * 1024 * 1024)
                    .read_to_string(&mut text);
                if read.is_ok() && !text.trim().is_empty() {
                    return Ok(text);
                }
                last_err = "返回内容为空".to_string();
            }
            Err(ureq::Error::Status(code, _)) => {
                last_err = format!("GitHub 返回 HTTP {code}");
            }
            Err(ureq::Error::Transport(_)) => {
                if let Some(p) = proxy {
                    last_err = format!("无法连接网络（已尝试本机代理 {p}）");
                } else {
                    last_err = "无法连接网络，请检查网络或代理设置".to_string();
                }
            }
        }
    }
    Err(last_err)
}

fn download(url: &str, dest: &Path) -> Result<(), String> {
    if !url_is_allowed(url) {
        return Err("更新地址不在允许范围内".to_string());
    }
    if let Some(parent) = dest.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {e}"))?;
    }
    let _ = std::fs::remove_file(dest);

    let mut last_err = String::from("下载失败，请检查网络或代理设置");
    for proxy in try_order() {
        let _ = std::fs::remove_file(dest);
        let agent = match build_agent(proxy.as_deref(), 12, 60) {
            Ok(agent) => agent,
            Err(err) => {
                last_err = err;
                continue;
            }
        };
        let response = agent
            .get(url)
            .set("Accept", "application/octet-stream")
            .set("User-Agent", "LanDrop")
            .call();
        match response {
            Ok(resp) => {
                let expected_len = resp
                    .header("Content-Length")
                    .and_then(|v| v.trim().parse::<u64>().ok())
                    .unwrap_or(0);
                let mut reader = resp.into_reader();
                let mut file = match std::fs::File::create(dest) {
                    Ok(f) => f,
                    Err(e) => {
                        last_err = format!("创建更新文件失败: {e}");
                        continue;
                    }
                };
                let copied = std::io::copy(&mut reader, &mut file);
                let _ = file.flush();
                drop(file);
                if let Ok(written) = copied {
                    let size_ok = expected_len == 0 || written == expected_len;
                    if written > 100_000 && size_ok {
                        return Ok(());
                    }
                    last_err = if !size_ok {
                        "下载文件不完整".to_string()
                    } else {
                        "下载文件大小异常".to_string()
                    };
                } else {
                    last_err = "下载中断，请检查网络或代理设置".to_string();
                }
                let _ = std::fs::remove_file(dest);
            }
            Err(ureq::Error::Status(code, _)) => {
                last_err = format!("下载失败（HTTP {code}）");
            }
            Err(ureq::Error::Transport(_)) => {
                if let Some(p) = proxy {
                    last_err = format!("下载失败（已尝试本机代理 {p}），请检查网络或代理设置");
                } else {
                    last_err = "下载失败，请检查网络或代理设置".to_string();
                }
            }
        }
    }

    let _ = std::fs::remove_file(dest);
    Err(last_err)
}

fn current_exe_path() -> Result<PathBuf, String> {
    std::env::current_exe().map_err(|e| format!("无法定位当前程序路径: {e}"))
}

/// 下载完成后退出主进程，稍等片刻让前端把"正在重启"的提示渲染出来。
fn schedule_exit() {
    std::thread::spawn(|| {
        std::thread::sleep(Duration::from_millis(700));
        std::process::exit(0);
    });
}

/// 只保留文件名部分，去掉路径分隔符与 Windows 非法字符。
fn sanitize_file_name(name: &str) -> Option<String> {
    let base = name.rsplit(['/', '\\']).next().unwrap_or("").trim();
    if base.is_empty() || base == "." || base == ".." {
        return None;
    }
    let cleaned: String = base
        .chars()
        .filter(|c| !matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') && !c.is_control())
        .collect();
    let cleaned = cleaned.trim().to_string();
    if cleaned.is_empty() {
        None
    } else {
        Some(cleaned)
    }
}

// ---------- Windows：自身隐藏辅助模式完成替换 ----------

/// 新版本启动后在后台清理下载临时文件与旧版本备份，不阻塞界面。
pub fn cleanup_update_temp_async() {
    std::thread::spawn(|| {
        let dir = temp_dir();
        for _ in 0..20 {
            let mut pending = false;
            if let Ok(entries) = std::fs::read_dir(&dir) {
                for entry in entries.flatten() {
                    let p = entry.path();
                    if !p.is_file() {
                        continue;
                    }
                    let name = entry.file_name().to_string_lossy().to_string();
                    if name.starts_with("download-")
                        || name == "LanDrop.new.exe"
                        || name == "apply-update.ps1"
                        || name == "apply-update.bat"
                        || name.ends_with(".old")
                    {
                        if std::fs::remove_file(&p).is_err() && p.exists() {
                            pending = true;
                        }
                    }
                }
            }
            if let Ok(exe) = std::env::current_exe() {
                if let (Some(parent), Some(name)) = (exe.parent(), exe.file_name()) {
                    let old_backup = parent.join(format!("{}.old", name.to_string_lossy()));
                    if old_backup.is_file() && std::fs::remove_file(&old_backup).is_err() {
                        pending = true;
                    }
                }
            }
            if !pending {
                break;
            }
            std::thread::sleep(Duration::from_millis(500));
        }
    });
}

#[cfg(target_os = "windows")]
pub fn maybe_run_update_helper() -> Option<i32> {
    let mut args = std::env::args_os();
    let _exe = args.next()?;
    if args.next()?.to_string_lossy().as_ref() != "--apply-update" {
        return None;
    }
    let parent_pid: u32 = args.next()?.to_string_lossy().parse().ok()?;
    let old_target = PathBuf::from(args.next()?);
    let new_target = PathBuf::from(args.next()?);
    Some(run_windows_update_helper(parent_pid, &old_target, &new_target))
}

/// 以隐藏的辅助进程运行：等待旧进程退出（通过能否重命名旧 exe 判断），
/// 把当前新版本复制到目标文件名，删除旧版本后启动新版本。
#[cfg(target_os = "windows")]
fn run_windows_update_helper(parent_pid: u32, old_target: &Path, new_target: &Path) -> i32 {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    let exe = match std::env::current_exe() {
        Ok(p) => p,
        Err(_) => return 1,
    };
    let parent = new_target
        .parent()
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."));
    let _ = std::fs::create_dir_all(&parent);
    let backup = PathBuf::from(format!("{}.old", old_target.to_string_lossy()));

    // 等旧进程退出：Windows 上运行中的 exe 不能被重命名，成功即说明旧进程已完全退出。
    let mut moved_old = false;
    for _ in 0..600 {
        if !old_target.exists() {
            break;
        }
        if std::fs::rename(old_target, &backup).is_ok() {
            moved_old = true;
            break;
        }
        std::thread::sleep(Duration::from_millis(200));
    }
    if old_target.exists() {
        // 超时仍未退出：尝试直接启动原程序，避免把用户卡在无界面状态。
        let _ = Command::new(old_target)
            .current_dir(&parent)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn();
        return 1;
    }

    let mut copied = false;
    for _ in 0..20 {
        if let Ok(meta) = std::fs::metadata(&exe) {
            if std::fs::copy(&exe, new_target).is_ok() {
                if let Ok(new_meta) = std::fs::metadata(new_target) {
                    if new_meta.len() == meta.len() && new_meta.len() > 100_000 {
                        copied = true;
                        break;
                    }
                }
            }
        }
        std::thread::sleep(Duration::from_millis(150));
    }
    if !copied {
        if moved_old {
            let _ = std::fs::rename(&backup, old_target);
        }
        let _ = Command::new(old_target)
            .current_dir(&parent)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn();
        return 1;
    }

    if moved_old {
        let _ = std::fs::remove_file(&backup);
    }
    if old_target != new_target {
        let _ = std::fs::remove_file(old_target);
        let old_backup = PathBuf::from(format!("{}.old", old_target.to_string_lossy()));
        let _ = std::fs::remove_file(old_backup);
    }

    let _ = parent_pid;
    let _ = Command::new(new_target)
        .current_dir(&parent)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .creation_flags(CREATE_NO_WINDOW)
        .spawn();
    0
}

#[cfg(target_os = "windows")]
fn install_windows(downloaded: &Path, target: &Path, file_name: &str) -> Result<String, String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    let dir = temp_dir();
    std::fs::create_dir_all(&dir).map_err(|e| format!("创建目录失败: {e}"))?;
    let staged = dir.join("LanDrop.new.exe");
    let _ = std::fs::remove_file(&staged);
    std::fs::copy(downloaded, &staged).map_err(|e| format!("准备更新文件失败: {e}"))?;

    let parent = target
        .parent()
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."));
    let new_name = sanitize_file_name(file_name)
        .filter(|n| n.to_ascii_lowercase().ends_with(".exe"))
        .or_else(|| target.file_name().map(|n| n.to_string_lossy().to_string()))
        .ok_or_else(|| "无法确定新版本文件名".to_string())?;
    let new_target = parent.join(&new_name);
    let old_target = target.to_path_buf();
    let pid = std::process::id();

    // 用下载好的新版本自身作为隐藏更新辅助进程（--apply-update），完全不需要 PowerShell 脚本。
    Command::new(&staged)
        .arg("--apply-update")
        .arg(pid.to_string())
        .arg(&old_target)
        .arg(&new_target)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map_err(|e| format!("启动更新程序失败: {e}"))?;

    schedule_exit();
    Ok("restarting".to_string())
}

#[cfg(all(unix, not(target_os = "macos")))]
fn sh_quote(s: &str) -> String {
    format!("'{}'", s.replace('\'', "'\\''"))
}

/// 延迟几秒再启动新版本：等旧进程完全退出并释放单实例锁。
#[cfg(all(unix, not(target_os = "macos")))]
fn spawn_after_exit(path: &Path) -> Result<(), String> {
    let script = format!("sleep 2; exec {} >/dev/null 2>&1", sh_quote(&path.to_string_lossy()));
    Command::new("sh")
        .arg("-c")
        .arg(script)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("启动新版本失败: {e}"))
}

#[cfg(all(unix, not(target_os = "macos")))]
fn install_appimage(downloaded: &Path, target: &Path, file_name: &str) -> Result<String, String> {
    use std::os::unix::fs::PermissionsExt;

    let parent = target
        .parent()
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("/"));
    let new_name = sanitize_file_name(file_name)
        .filter(|n| n.to_ascii_lowercase().ends_with(".appimage"))
        .unwrap_or_else(|| {
            target
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_else(|| "LanDrop.AppImage".to_string())
        });
    let new_target = parent.join(&new_name);
    let same_path = new_target == target;

    if same_path {
        let backup = PathBuf::from(format!("{}.old", target.display()));
        let _ = std::fs::remove_file(&backup);
        if let Err(err) = std::fs::rename(target, &backup) {
            return Err(format!("备份旧版本失败: {err}"));
        }
        if let Err(err) = std::fs::copy(downloaded, target) {
            let _ = std::fs::rename(&backup, target);
            return Err(format!("写入新版本失败: {err}"));
        }
        let _ = std::fs::set_permissions(target, std::fs::Permissions::from_mode(0o755));
        let _ = std::fs::remove_file(&backup);
    } else {
        let tmp = parent.join(format!(".{}.new", new_name));
        let _ = std::fs::remove_file(&tmp);
        if let Err(err) = std::fs::copy(downloaded, &tmp) {
            let _ = std::fs::remove_file(&tmp);
            return Err(format!("写入新版本失败: {err}"));
        }
        let _ = std::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(0o755));
        if let Err(err) = std::fs::rename(&tmp, &new_target) {
            let _ = std::fs::remove_file(&tmp);
            return Err(format!("保存新版本失败: {err}"));
        }
        // 删除旧的版本文件，只保留新版本
        let _ = std::fs::remove_file(target);
        let _ = std::fs::remove_file(PathBuf::from(format!("{}.old", target.display())));
    }

    spawn_after_exit(&new_target)?;
    schedule_exit();
    Ok("restarting".to_string())
}

#[cfg(all(unix, not(target_os = "macos")))]
fn save_deb_for_manual_install(downloaded: &Path, file_name: &str) -> Result<String, String> {
    let dir = dirs::download_dir()
        .or_else(dirs::home_dir)
        .unwrap_or_else(|| PathBuf::from("/tmp"));
    std::fs::create_dir_all(&dir).map_err(|e| format!("创建下载目录失败: {e}"))?;
    let name = sanitize_file_name(file_name)
        .filter(|n| n.to_ascii_lowercase().ends_with(".deb"))
        .unwrap_or_else(|| "LanDrop-update-amd64.deb".to_string());
    let target = dir.join(&name);
    std::fs::copy(downloaded, &target).map_err(|e| format!("保存安装包失败: {e}"))?;
    // 清理同名系列旧安装包，只保留刚下载的新版本
    if let Ok(entries) = std::fs::read_dir(&dir) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p == target || !p.is_file() {
                continue;
            }
            let fname = entry.file_name().to_string_lossy().to_string();
            if fname.starts_with("LanDrop-") && fname.to_ascii_lowercase().ends_with(".deb") {
                let _ = std::fs::remove_file(&p);
            }
        }
    }
    let _ = Command::new("xdg-open").arg(&dir).spawn();
    Ok(format!("saved:{}", target.display()))
}

/// 清理更新临时目录里旧的下载文件，只保留当前这次的。
fn prepare_temp_dir() -> PathBuf {
    let dir = temp_dir();
    let _ = std::fs::create_dir_all(&dir);
    if let Ok(entries) = std::fs::read_dir(&dir) {
        for entry in entries.flatten() {
            let p = entry.path();
            if !p.is_file() {
                continue;
            }
            let name = entry.file_name().to_string_lossy().to_string();
            if name.starts_with("download-")
                || name.ends_with(".old")
                || name == "LanDrop.new.exe"
                || name == "apply-update.bat"
                || name == "apply-update.ps1"
            {
                let _ = std::fs::remove_file(&p);
            }
        }
    }
    dir
}

/// 下载并安装更新。
///
/// 返回 "restarting" 表示程序即将重启为新版本；
/// 返回 "saved:<path>" 表示已下载安装包到本地，需要用户手动安装（deb 场景）。
pub fn download_and_install(url: &str, file_name: &str) -> Result<String, String> {
    let dir = prepare_temp_dir();
    let base_name = sanitize_file_name(file_name).unwrap_or_else(|| "LanDrop-update".to_string());
    let downloaded = dir.join(format!("download-{base_name}"));
    download(url, &downloaded)?;

    #[cfg(target_os = "windows")]
    {
        let target = current_exe_path()?;
        let res = install_windows(&downloaded, &target, &base_name);
        let _ = std::fs::remove_file(&downloaded);
        return res;
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let appimage = std::env::var_os("APPIMAGE").map(PathBuf::from);
        if let Some(path) = appimage {
            let res = install_appimage(&downloaded, &path, &base_name);
            let _ = std::fs::remove_file(&downloaded);
            return res;
        }
        // deb 安装版：普通用户没有 /usr/bin 写权限，落一份安装包到下载目录
        let is_root = unsafe { libc::geteuid() } == 0;
        if is_root {
            let status = Command::new("dpkg").args(["-i"]).arg(&downloaded).status();
            if let Ok(s) = status {
                if s.success() {
                    let _ = std::fs::remove_file(&downloaded);
                    if let Ok(exe) = current_exe_path() {
                        let _ = spawn_after_exit(&exe);
                    }
                    schedule_exit();
                    return Ok("restarting".to_string());
                }
            }
        }
        let res = save_deb_for_manual_install(&downloaded, &base_name);
        let _ = std::fs::remove_file(&downloaded);
        return res;
    }

    #[cfg(target_os = "macos")]
    {
        let _ = base_name;
        Err("macOS 暂不支持自动更新".to_string())
    }

    #[allow(unreachable_code)]
    Err("当前平台不支持自动更新".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_normalize_proxy_and_system_server() {
        assert_eq!(normalize_proxy("127.0.0.1:7890").as_deref(), Some("http://127.0.0.1:7890"));
        assert_eq!(normalize_proxy("http://127.0.0.1:7890").as_deref(), Some("http://127.0.0.1:7890"));
        assert_eq!(normalize_proxy("socks5://127.0.0.1:1080").as_deref(), Some("socks5://127.0.0.1:1080"));
        assert_eq!(normalize_proxy("  "), None);
        assert_eq!(
            parse_proxy_server("http=127.0.0.1:7890;https=127.0.0.1:7891;ftp=127.0.0.1:7892").as_deref(),
            Some("http://127.0.0.1:7891")
        );
        assert_eq!(parse_proxy_server("127.0.0.1:7897").as_deref(), Some("http://127.0.0.1:7897"));
        assert_eq!(parse_proxy_server(""), None);
    }

    #[test]
    fn test_proxy_for_ureq() {
        assert_eq!(proxy_for_ureq("socks5h://127.0.0.1:10808"), "socks5://127.0.0.1:10808");
        assert_eq!(proxy_for_ureq("socks://127.0.0.1:1080"), "socks5://127.0.0.1:1080");
        assert_eq!(proxy_for_ureq("http://127.0.0.1:7890"), "http://127.0.0.1:7890");
    }

    #[test]
    fn test_sanitize_file_name() {
        assert_eq!(sanitize_file_name("C:\\Users\\a\\LanDrop-0.4.7-x64.exe").as_deref(), Some("LanDrop-0.4.7-x64.exe"));
        assert_eq!(sanitize_file_name("/tmp/x/LanDrop-0.4.7-amd64.AppImage").as_deref(), Some("LanDrop-0.4.7-amd64.AppImage"));
        assert_eq!(sanitize_file_name(".."), None);
        assert_eq!(sanitize_file_name("  "), None);
    }
}
