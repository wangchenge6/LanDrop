//! 自更新：下载 GitHub Release 产物并就地覆盖当前程序。
//!
//! - Windows：写一个批处理，等主进程退出后覆盖 exe 再启动
//! - Linux AppImage：直接替换 AppImage 文件后重新启动（运行中的文件可被替换）
//! - Linux deb：/usr/bin 需要 root，普通用户下载到 ~/Downloads 供手动安装
//!
//! 下载不引入 HTTP 依赖，统一用系统自带的 curl / wget / PowerShell。

use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::Command;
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

fn download(url: &str, dest: &Path) -> Result<(), String> {
    if !url_is_allowed(url) {
        return Err("更新地址不在允许范围内".to_string());
    }
    if let Some(parent) = dest.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {e}"))?;
    }
    let _ = std::fs::remove_file(dest);

    // 1) curl（Windows 10+ 与常见 Linux 都自带）
    if let Ok(status) = Command::new("curl")
        .args([
            "-L",
            "--fail",
            "--silent",
            "--show-error",
            "--retry",
            "2",
            "--connect-timeout",
            "20",
            "--max-time",
            "600",
            "-o",
        ])
        .arg(dest)
        .arg(url)
        .status()
    {
        if status.success() && file_ok(dest) {
            return Ok(());
        }
    }

    // 2) Linux: wget
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        if let Ok(status) = Command::new("wget")
            .args(["-q", "-O"])
            .arg(dest)
            .arg(url)
            .status()
        {
            if status.success() && file_ok(dest) {
                return Ok(());
            }
        }
    }

    // 3) Windows: PowerShell
    #[cfg(target_os = "windows")]
    {
        let script = format!(
            "$ProgressPreference='SilentlyContinue'; Invoke-WebRequest -UseBasicParsing -Uri '{}' -OutFile '{}'",
            url,
            dest.to_string_lossy()
        );
        if let Ok(status) = Command::new("powershell")
            .args(["-NoProfile", "-NonInteractive", "-Command", &script])
            .status()
        {
            if status.success() && file_ok(dest) {
                return Ok(());
            }
        }
    }

    if file_ok(dest) {
        Ok(())
    } else {
        Err("下载失败，请检查网络或代理设置".to_string())
    }
}

fn file_ok(path: &Path) -> bool {
    std::fs::metadata(path)
        .map(|m| m.is_file() && m.len() > 100_000)
        .unwrap_or(false)
}

fn temp_dir() -> PathBuf {
    std::env::temp_dir().join("landrop-update")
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

#[cfg(target_os = "windows")]
fn install_windows(downloaded: &Path, target: &Path) -> Result<String, String> {
    let dir = temp_dir();
    std::fs::create_dir_all(&dir).map_err(|e| format!("创建目录失败: {e}"))?;
    let staged = dir.join("LanDrop.new.exe");
    let _ = std::fs::remove_file(&staged);
    std::fs::copy(downloaded, &staged).map_err(|e| format!("准备更新文件失败: {e}"))?;

    let bat = dir.join("apply-update.bat");
    let body = format!(
        "@echo off\r\n\
chcp 65001 >nul\r\n\
timeout /t 2 /nobreak >nul\r\n\
for /l %%i in (1,1,90) do (\r\n\
  tasklist /fi \"IMAGENAME eq LanDrop.exe\" 2>nul | find /i \"LanDrop.exe\" >nul || goto replace\r\n\
  timeout /t 1 /nobreak >nul\r\n\
)\r\n\
:replace\r\n\
copy /y \"{}\" \"{}\" >nul\r\n\
start \"\" \"{}\"\r\n\
del \"%~f0\"\r\n",
        staged.display(),
        target.display(),
        target.display()
    );
    let mut f = std::fs::File::create(&bat).map_err(|e| format!("写入更新脚本失败: {e}"))?;
    f.write_all(body.as_bytes())
        .map_err(|e| format!("写入更新脚本失败: {e}"))?;
    drop(f);

    Command::new("cmd")
        .args(["/C", "start", "", "/MIN"])
        .arg(&bat)
        .spawn()
        .map_err(|e| format!("启动更新脚本失败: {e}"))?;

    schedule_exit();
    Ok("restarting".to_string())
}

#[cfg(all(unix, not(target_os = "macos")))]
fn install_appimage(downloaded: &Path, target: &Path) -> Result<String, String> {
    use std::os::unix::fs::PermissionsExt;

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

    Command::new(target)
        .spawn()
        .map_err(|e| format!("启动新版本失败: {e}"))?;

    schedule_exit();
    Ok("restarting".to_string())
}

#[cfg(all(unix, not(target_os = "macos")))]
fn save_deb_for_manual_install(downloaded: &Path, file_name: &str) -> Result<String, String> {
    let dir = dirs::download_dir()
        .or_else(dirs::home_dir)
        .unwrap_or_else(|| PathBuf::from("/tmp"));
    std::fs::create_dir_all(&dir).map_err(|e| format!("创建下载目录失败: {e}"))?;
    let target = dir.join(file_name);
    std::fs::copy(downloaded, &target).map_err(|e| format!("保存安装包失败: {e}"))?;
    let _ = Command::new("xdg-open").arg(&dir).spawn();
    Ok(format!("saved:{}", target.display()))
}

/// 下载并安装更新。
///
/// 返回 "restarting" 表示程序即将重启为新版本；
/// 返回 "saved:<path>" 表示已下载安装包到本地，需要用户手动安装（deb 场景）。
pub fn download_and_install(url: &str, file_name: &str) -> Result<String, String> {
    let dir = temp_dir();
    let downloaded = dir.join(format!("download-{file_name}"));
    download(url, &downloaded)?;

    #[cfg(target_os = "windows")]
    {
        let target = current_exe_path()?;
        return install_windows(&downloaded, &target);
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let appimage = std::env::var_os("APPIMAGE").map(PathBuf::from);
        if let Some(path) = appimage {
            return install_appimage(&downloaded, &path);
        }
        // deb 安装版：普通用户没有 /usr/bin 写权限，落一份安装包到下载目录
        let is_root = unsafe { libc::geteuid() } == 0;
        if is_root {
            let status = Command::new("dpkg").args(["-i"]).arg(&downloaded).status();
            if let Ok(s) = status {
                if s.success() {
                    if let Ok(exe) = current_exe_path() {
                        let _ = Command::new(exe).spawn();
                    }
                    schedule_exit();
                    return Ok("restarting".to_string());
                }
            }
        }
        return save_deb_for_manual_install(&downloaded, file_name);
    }

    #[cfg(target_os = "macos")]
    {
        let _ = file_name;
        Err("macOS 暂不支持自动更新".to_string())
    }

    #[allow(unreachable_code)]
    Err("当前平台不支持自动更新".to_string())
}