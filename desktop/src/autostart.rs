use crate::protocol::normalize_windows_path;

#[cfg(windows)]
const RUN_KEY_PATH: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
#[cfg(windows)]
const RUN_VALUE_NAME: &str = "LanDrop";

#[cfg(windows)]
fn expected_command() -> Result<String, String> {
    let exe = std::env::current_exe().map_err(|e| format!("无法获取程序路径: {e}"))?;
    let clean = normalize_windows_path(&exe);
    Ok(format!("\"{}\" --autostart", clean.display()))
}

#[cfg(windows)]
pub fn is_auto_start_enabled() -> bool {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let Ok(key) = hkcu.open_subkey(RUN_KEY_PATH) else {
        return false;
    };
    key.get_value::<String, _>(RUN_VALUE_NAME)
        .map(|v| !v.trim().is_empty())
        .unwrap_or(false)
}

#[cfg(windows)]
pub fn set_auto_start(enabled: bool) -> Result<bool, String> {
    use std::io::ErrorKind;
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let (key, _) = hkcu
        .create_subkey(RUN_KEY_PATH)
        .map_err(|e| format!("无法打开启动项注册表: {e}"))?;

    if enabled {
        let cmd = expected_command()?;
        key.set_value(RUN_VALUE_NAME, &cmd)
            .map_err(|e| format!("写入开机自启项失败: {e}"))?;
        Ok(true)
    } else {
        match key.delete_value(RUN_VALUE_NAME) {
            Ok(()) => Ok(false),
            Err(e) if e.kind() == ErrorKind::NotFound => Ok(false),
            Err(e) => Err(format!("移除开机自启项失败: {e}")),
        }
    }
}

#[cfg(target_os = "linux")]
fn autostart_desktop_path() -> Option<std::path::PathBuf> {
    dirs::config_dir().map(|d| d.join("autostart").join("LanDrop.desktop"))
}

#[cfg(target_os = "linux")]
pub fn is_auto_start_enabled() -> bool {
    autostart_desktop_path()
        .map(|p| p.exists())
        .unwrap_or(false)
}

#[cfg(target_os = "linux")]
pub fn set_auto_start(enabled: bool) -> Result<bool, String> {
    let path = autostart_desktop_path().ok_or_else(|| "无法定位 ~/.config/autostart".to_string())?;
    if enabled {
        let bin_path = std::env::var("APPIMAGE")
            .ok()
            .filter(|s| !s.trim().is_empty())
            .or_else(|| {
                std::env::current_exe()
                    .ok()
                    .map(|p| p.to_string_lossy().to_string())
            })
            .ok_or_else(|| "无法获取程序路径".to_string())?;
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| format!("创建自启目录失败: {e}"))?;
        }
        let escaped = bin_path.replace('"', r#"\""#);
        let content = format!(
            "[Desktop Entry]\nType=Application\nName=LanDrop\nComment=局域网聊天与文件快传\nExec=\"{escaped}\" --autostart\nTerminal=false\nX-GNOME-Autostart-enabled=true\n"
        );
        std::fs::write(&path, content).map_err(|e| format!("写入自启文件失败: {e}"))?;
        Ok(true)
    } else {
        match std::fs::remove_file(&path) {
            Ok(()) => Ok(false),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(false),
            Err(e) => Err(format!("移除自启文件失败: {e}")),
        }
    }
}

#[cfg(not(any(windows, target_os = "linux")))]
pub fn is_auto_start_enabled() -> bool {
    false
}

#[cfg(not(any(windows, target_os = "linux")))]
pub fn set_auto_start(_enabled: bool) -> Result<bool, String> {
    Err("当前平台暂不支持开机自启".to_string())
}

pub fn sync_auto_start_if_enabled(enabled: bool) {
    if enabled {
        let _ = set_auto_start(true);
    }
}
