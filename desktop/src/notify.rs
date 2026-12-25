use std::path::Path;

pub const APP_USER_MODEL_ID: &str = "com.landrop.app";

pub fn escape_xml(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for ch in input.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&apos;"),
            c if c.is_control() && c != '\n' && c != '\t' => {}
            c => out.push(c),
        }
    }
    out
}

pub fn truncate_chars(input: &str, max: usize) -> String {
    let clean: String = input.chars().map(|c| if c == '\r' || c == '\n' { ' ' } else { c }).collect();
    let trimmed = clean.trim();
    if trimmed.chars().count() <= max {
        trimmed.to_string()
    } else {
        let mut s: String = trimmed.chars().take(max.saturating_sub(1)).collect();
        s.push('…');
        s
    }
}

pub fn build_toast_xml(title: &str, body: &str, silent: bool) -> String {
    let t = escape_xml(&truncate_chars(title, 80));
    let b = escape_xml(&truncate_chars(body, 140));
    let audio = if silent {
        r#"<audio silent="true"/>"#
    } else {
        r#"<audio src="ms-winsoundevent:Notification.IM"/>"#
    };
    format!(
        r#"<toast><visual><binding template="ToastGeneric"><text>{t}</text><text>{b}</text></binding></visual>{audio}</toast>"#
    )
}

/// Linux 端未做系统通知（notify-send 无法点击跳转且发行版差异大），设置里直接隐藏消息通知。
pub fn supports_notifications() -> bool {
    cfg!(windows)
}

#[cfg(windows)]
pub fn init_app_id(config_dir: &Path, icon_png: &[u8]) {
    use windows::core::HSTRING;
    use windows::Win32::UI::Shell::SetCurrentProcessExplicitAppUserModelID;
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;

    unsafe {
        let _ = SetCurrentProcessExplicitAppUserModelID(&HSTRING::from(APP_USER_MODEL_ID));
    }

    let icon_path = config_dir.join("icon.png");
    let need_write = std::fs::metadata(&icon_path)
        .map(|m| m.len() != icon_png.len() as u64)
        .unwrap_or(true);
    if need_write {
        let _ = std::fs::create_dir_all(config_dir);
        let _ = std::fs::write(&icon_path, icon_png);
    }

    // Register per-user AUMID so portable single-exe LanDrop can display native Windows 10/11
    // toast notifications with its name and icon without requiring an installer or admin rights.
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let subkey = format!(r"Software\Classes\AppUserModelId\{APP_USER_MODEL_ID}");
    if let Ok((key, _)) = hkcu.create_subkey(&subkey) {
        let _ = key.set_value("DisplayName", &"LanDrop");
        let _ = key.set_value("ShowInSettings", &1u32);
        if icon_path.exists() {
            let _ = key.set_value("IconUri", &icon_path.to_string_lossy().to_string());
        }
    }
}

#[cfg(target_os = "linux")]
static LINUX_ICON_PATH: std::sync::OnceLock<std::path::PathBuf> = std::sync::OnceLock::new();

#[cfg(target_os = "linux")]
pub fn init_app_id(config_dir: &Path, icon_png: &[u8]) {
    let icon_path = config_dir.join("icon.png");
    let need_write = std::fs::metadata(&icon_path)
        .map(|m| m.len() != icon_png.len() as u64)
        .unwrap_or(true);
    if need_write {
        let _ = std::fs::create_dir_all(config_dir);
        let _ = std::fs::write(&icon_path, icon_png);
    }
    if icon_path.exists() {
        let _ = LINUX_ICON_PATH.set(icon_path);
    }
}

#[cfg(not(any(windows, target_os = "linux")))]
pub fn init_app_id(_config_dir: &Path, _icon_png: &[u8]) {}

#[cfg(windows)]
pub fn show_notification<F>(title: String, body: String, silent: bool, on_activate: F)
where
    F: Fn() + Send + Sync + 'static,
{
    std::thread::spawn(move || {
        use std::sync::Arc;
        use windows::core::{IInspectable, Ref, HSTRING};
        use windows::Data::Xml::Dom::XmlDocument;
        use windows::Foundation::TypedEventHandler;
        use windows::UI::Notifications::{ToastNotification, ToastNotificationManager};
        use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_MULTITHREADED};

        let com_ok = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED).is_ok() };
        let xml = build_toast_xml(&title, &body, silent);
        let shown = (|| -> windows::core::Result<()> {
            let doc = XmlDocument::new()?;
            doc.LoadXml(&HSTRING::from(xml))?;
            let toast = ToastNotification::CreateToastNotification(&doc)?;
            let cb = Arc::new(on_activate);
            let handler = TypedEventHandler::<ToastNotification, IInspectable>::new(
                move |_sender: Ref<'_, ToastNotification>, _args: Ref<'_, IInspectable>| {
                    cb();
                    Ok(())
                },
            );
            let _ = toast.Activated(&handler);
            let notifier = ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(
                APP_USER_MODEL_ID,
            ))?;
            notifier.Show(&toast)?;
            Ok(())
        })();

        if shown.is_err() && !silent {
            play_subtle_beep();
        }
        if com_ok {
            unsafe {
                CoUninitialize();
            }
        }
    });
}

#[cfg(target_os = "linux")]
pub fn show_notification<F>(title: String, body: String, silent: bool, _on_activate: F)
where
    F: Fn() + Send + Sync + 'static,
{
    std::thread::spawn(move || {
        use std::process::Command;
        let t = truncate_chars(&title, 80);
        let b = truncate_chars(&body, 160);
        let mut cmd = Command::new("notify-send");
        cmd.arg("--app-name=LanDrop").arg("--urgency=normal");
        if let Some(icon) = LINUX_ICON_PATH.get() {
            cmd.arg("--icon").arg(icon);
        }
        cmd.arg("--").arg(t).arg(b);
        let _ = cmd.status();
        if !silent {
            play_subtle_beep();
        }
    });
}

#[cfg(not(any(windows, target_os = "linux")))]
pub fn show_notification<F>(_title: String, _body: String, _silent: bool, _on_activate: F)
where
    F: Fn() + Send + Sync + 'static,
{
}

#[cfg(windows)]
pub fn play_subtle_beep() {
    use windows::Win32::System::Diagnostics::Debug::MessageBeep;
    use windows::Win32::UI::WindowsAndMessaging::MB_ICONASTERISK;
    unsafe {
        let _ = MessageBeep(MB_ICONASTERISK);
    }
}

#[cfg(target_os = "linux")]
pub fn play_subtle_beep() {
    std::thread::spawn(|| {
        use std::process::Command;
        let ok = Command::new("canberra-gtk-play")
            .args(["-i", "message-new-instant"])
            .status()
            .map(|s| s.success())
            .unwrap_or(false);
        if !ok {
            let _ = Command::new("paplay")
                .arg("/usr/share/sounds/freedesktop/stereo/message-new-instant.oga")
                .status();
        }
    });
}

#[cfg(not(any(windows, target_os = "linux")))]
pub fn play_subtle_beep() {}
