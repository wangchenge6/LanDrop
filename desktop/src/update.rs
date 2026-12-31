//! 自更新：下载 GitHub Release 产物并替换为带新版本号的文件。
//!
//! - 默认自动探测本机代理（环境变量 / 系统代理 / 常见本地代理端口），无需用户开关；
//! - Windows：写一个批处理，等主进程退出后把新 exe 放到新文件名（如 LanDrop-0.4.7-x64.exe）并删除旧 exe，再启动新版本；
//! - Linux AppImage：把新版本写到同目录的新文件名（如 LanDrop-0.4.7-amd64.AppImage），删除旧文件后启动；
//! - Linux deb：/usr/bin 需要 root，普通用户下载到 ~/Downloads 供手动安装。
//!
//! 下载不引入 HTTP 依赖，统一用系统自带的 curl / wget / PowerShell。

use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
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

    // 常见本地代理客户端默认端口：Clash / Clash Verge / v2rayN / sing-box / Shadowsocks / Privaoxy 等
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

// ---------- 系统下载工具封装 ----------

fn command_ok(cmd: &mut Command) -> bool {
    matches!(cmd.status(), Ok(s) if s.success())
}

fn try_curl(url: &str, dest: &Path, proxy: Option<&str>, connect_timeout: u64, max_time: u64, retries: u32) -> bool {
    let mut cmd = Command::new("curl");
    cmd.args([
        "-L",
        "--fail",
        "--silent",
        "--show-error",
        "--retry",
        &retries.to_string(),
        "--connect-timeout",
        &connect_timeout.to_string(),
        "--max-time",
        &max_time.to_string(),
    ]);
    if url.starts_with("https://api.github.com") {
        cmd.args(["-H", "Accept: application/vnd.github+json"]);
    }
    cmd.args(["-A", "LanDrop"]);
    if let Some(p) = proxy {
        cmd.args(["--proxy", p]);
    }
    cmd.arg("-o").arg(dest).arg(url);
    if !command_ok(&mut cmd) {
        return false;
    }
    std::fs::metadata(dest)
        .map(|m| m.is_file() && m.len() > 0)
        .unwrap_or(false)
}

#[cfg(all(unix, not(target_os = "macos")))]
fn try_wget(url: &str, dest: &Path, proxy: Option<&str>, timeout_secs: u64) -> bool {
    let mut cmd = Command::new("wget");
    cmd.args(["-q", "-O"]).arg(dest);
    cmd.args(["--timeout", &timeout_secs.to_string(), "--tries", "1"]).arg(url);
    // wget 只支持 http 代理；socks 代理交给 curl
    match proxy {
        Some(p) if p.to_ascii_lowercase().starts_with("http") => {
            cmd.env("https_proxy", p).env("http_proxy", p);
        }
        Some(_) => return false,
        None => {
            cmd.env_remove("https_proxy").env_remove("http_proxy");
        }
    }
    if !command_ok(&mut cmd) {
        return false;
    }
    std::fs::metadata(dest)
        .map(|m| m.is_file() && m.len() > 0)
        .unwrap_or(false)
}

#[cfg(target_os = "windows")]
fn try_powershell_fetch(url: &str, dest: &Path, proxy: Option<&str>, timeout_secs: u64) -> bool {
    let proxy_arg = match proxy {
        Some(p) if p.to_ascii_lowercase().starts_with("http") => format!(" -Proxy '{}'", p),
        Some(_) => return false,
        None => String::new(),
    };
    let script = format!(
        "$ProgressPreference='SilentlyContinue'; Invoke-WebRequest -UseBasicParsing -Uri '{}' -OutFile '{}' -TimeoutSec {}{}",
        url,
        dest.to_string_lossy(),
        timeout_secs,
        proxy_arg
    );
    if !command_ok(
        Command::new("powershell")
            .args(["-NoProfile", "-NonInteractive", "-Command", &script]),
    ) {
        return false;
    }
    std::fs::metadata(dest)
        .map(|m| m.is_file() && m.len() > 0)
        .unwrap_or(false)
}

fn temp_dir() -> PathBuf {
    std::env::temp_dir().join("landrop-update")
}

/// 读取 GitHub API 等文本接口：自动尝试本机代理，失败回退直连。
pub fn fetch_text(url: &str, connect_timeout: u64, max_time: u64) -> Result<String, String> {
    if !url_is_allowed(url) {
        return Err("地址不在允许范围内".to_string());
    }
    let dir = temp_dir();
    let _ = std::fs::create_dir_all(&dir);
    let tmp = dir.join(format!("fetch-{}.json", uuid::Uuid::new_v4()));
    let mut last_err = String::from("无法连接网络，请检查网络或代理设置");

    for proxy in try_order() {
        let _ = std::fs::remove_file(&tmp);
        let mut ok = try_curl(url, &tmp, proxy.as_deref(), connect_timeout, max_time, 0);
        if !ok {
            #[cfg(all(unix, not(target_os = "macos")))]
            {
                let _ = std::fs::remove_file(&tmp);
                ok = try_wget(url, &tmp, proxy.as_deref(), max_time.max(10));
            }
            #[cfg(target_os = "windows")]
            {
                let _ = std::fs::remove_file(&tmp);
                ok = try_powershell_fetch(url, &tmp, proxy.as_deref(), max_time.max(10));
            }
        }
        if ok {
            if let Ok(text) = std::fs::read_to_string(&tmp) {
                let _ = std::fs::remove_file(&tmp);
                if !text.trim().is_empty() {
                    return Ok(text);
                }
            }
        }
        if let Some(p) = proxy {
            last_err = format!("无法连接网络（已尝试本机代理 {p}）");
        }
    }
    let _ = std::fs::remove_file(&tmp);
    Err(last_err)
}

fn file_ok(path: &Path) -> bool {
    std::fs::metadata(path)
        .map(|m| m.is_file() && m.len() > 100_000)
        .unwrap_or(false)
}

fn download(url: &str, dest: &Path) -> Result<(), String> {
    if !url_is_allowed(url) {
        return Err("更新地址不在允许范围内".to_string());
    }
    if let Some(parent) = dest.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {e}"))?;
    }
    let _ = std::fs::remove_file(dest);

    let mut last_err = String::new();
    for proxy in try_order() {
        let _ = std::fs::remove_file(dest);

        // 1) curl（Windows 10+ 与常见 Linux 都自带）
        if try_curl(url, dest, proxy.as_deref(), 12, 600, 1) && file_ok(dest) {
            return Ok(());
        }

        // 2) Linux: wget
        #[cfg(all(unix, not(target_os = "macos")))]
        {
            let _ = std::fs::remove_file(dest);
            if try_wget(url, dest, proxy.as_deref(), 40) && file_ok(dest) {
                return Ok(());
            }
        }

        // 3) Windows: PowerShell
        #[cfg(target_os = "windows")]
        {
            let _ = std::fs::remove_file(dest);
            if try_powershell_fetch(url, dest, proxy.as_deref(), 300) && file_ok(dest) {
                return Ok(());
            }
        }

        if let Some(p) = proxy {
            last_err = format!("下载失败（已尝试本机代理 {p}），请检查网络或代理设置");
        } else {
            last_err = "下载失败，请检查网络或代理设置".to_string();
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

#[cfg(target_os = "windows")]
fn ps_quote(s: &str) -> String {
    format!("'{}'", s.replace('\'', "''"))
}

#[cfg(target_os = "windows")]
fn install_windows(downloaded: &Path, target: &Path, file_name: &str) -> Result<String, String> {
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

    // 用 PowerShell 脚本等待旧进程退出，把新 exe 释放到新版本文件名并删除旧 exe，随后启动新版本。
    // 脚本以 UTF-8 BOM 写入，避免中文路径/用户名在 cmd 代码页下乱码。
    let pid = std::process::id();
    let script_body = format!(
        "$ErrorActionPreference = 'SilentlyContinue'\r\n\
try {{ Wait-Process -Id {pid} -Timeout 120 -ErrorAction SilentlyContinue }} catch {{}}\r\n\
Start-Sleep -Milliseconds 300\r\n\
$staged = {staged}\r\n\
$new = {new}\r\n\
$old = {old}\r\n\
$parent = {parent}\r\n\
Copy-Item -LiteralPath $staged -Destination $new -Force\r\n\
if (-not (Test-Path -LiteralPath $new)) {{\r\n\
  Copy-Item -LiteralPath $staged -Destination $old -Force\r\n\
  Start-Process -FilePath $old -WorkingDirectory $parent\r\n\
}} else {{\r\n\
  if ($new -ne $old) {{ Remove-Item -LiteralPath $old -Force -ErrorAction SilentlyContinue }}\r\n\
  Start-Process -FilePath $new -WorkingDirectory $parent\r\n\
}}\r\n\
Remove-Item -LiteralPath $staged -Force -ErrorAction SilentlyContinue\r\n\
Remove-Item -LiteralPath $PSCommandPath -Force -ErrorAction SilentlyContinue\r\n",
        pid = pid,
        staged = ps_quote(&staged.to_string_lossy()),
        new = ps_quote(&new_target.to_string_lossy()),
        old = ps_quote(&old_target.to_string_lossy()),
        parent = ps_quote(&parent.to_string_lossy()),
    );
    let script_path = dir.join("apply-update.ps1");
    let mut content = String::from("\u{FEFF}");
    content.push_str(&script_body);
    std::fs::write(&script_path, content.as_bytes())
        .map_err(|e| format!("写入更新脚本失败: {e}"))?;

    Command::new("powershell")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-WindowStyle",
            "Hidden",
            "-File",
        ])
        .arg(&script_path)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("启动更新脚本失败: {e}"))?;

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
    fn test_sanitize_file_name() {
        assert_eq!(sanitize_file_name("C:\\Users\\a\\LanDrop-0.4.7-x64.exe").as_deref(), Some("LanDrop-0.4.7-x64.exe"));
        assert_eq!(sanitize_file_name("/tmp/x/LanDrop-0.4.7-amd64.AppImage").as_deref(), Some("LanDrop-0.4.7-amd64.AppImage"));
        assert_eq!(sanitize_file_name(".."), None);
        assert_eq!(sanitize_file_name("  "), None);
    }
}
