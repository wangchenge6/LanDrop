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

/// Windows（Toast）与 Linux（Freedesktop D-Bus / notify-send）均支持系统通知。
pub fn supports_notifications() -> bool {
    cfg!(any(windows, target_os = "linux"))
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
type LinuxNotifyCb = Box<dyn FnOnce() + Send + 'static>;

#[cfg(target_os = "linux")]
fn linux_callbacks() -> &'static std::sync::Mutex<std::collections::HashMap<u32, LinuxNotifyCb>> {
    static CBS: std::sync::OnceLock<std::sync::Mutex<std::collections::HashMap<u32, LinuxNotifyCb>>> =
        std::sync::OnceLock::new();
    CBS.get_or_init(|| std::sync::Mutex::new(std::collections::HashMap::new()))
}

#[cfg(target_os = "linux")]
fn linux_dbus_conn_cell() -> &'static std::sync::Mutex<Option<zbus::blocking::Connection>> {
    static CONN: std::sync::OnceLock<std::sync::Mutex<Option<zbus::blocking::Connection>>> =
        std::sync::OnceLock::new();
    CONN.get_or_init(|| std::sync::Mutex::new(None))
}

#[cfg(target_os = "linux")]
fn linux_listener_started() -> &'static std::sync::atomic::AtomicBool {
    static STARTED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
    &STARTED
}

#[cfg(target_os = "linux")]
fn linux_dbus_conn() -> Result<zbus::blocking::Connection, String> {
    use std::sync::atomic::Ordering;

    let mut guard = linux_dbus_conn_cell()
        .lock()
        .map_err(|_| "DBus 连接锁异常".to_string())?;
    let conn = if let Some(existing) = guard.as_ref() {
        existing.clone()
    } else {
        let created = zbus::blocking::Connection::session()
            .map_err(|e| format!("连接会话 DBus 失败: {e}"))?;
        *guard = Some(created.clone());
        created
    };
    drop(guard);

    let started = linux_listener_started();
    if started
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_ok()
    {
        let listen_conn = conn.clone();
        std::thread::spawn(move || {
            let res = (|| -> zbus::Result<()> {
                let proxy = zbus::blocking::Proxy::new(
                    &listen_conn,
                    "org.freedesktop.Notifications",
                    "/org/freedesktop/Notifications",
                    "org.freedesktop.Notifications",
                )?;
                let mut iter = proxy.receive_all_signals()?;
                for msg in iter.by_ref() {
                    let Some(member) = msg.header().member().map(|m| m.as_str().to_string()) else {
                        continue;
                    };
                    if member == "ActionInvoked" {
                        if let Ok((id, _action)) = msg.body().deserialize::<(u32, String)>() {
                            let cb = linux_callbacks().lock().ok().and_then(|mut m| m.remove(&id));
                            if let Some(f) = cb {
                                f();
                            }
                        }
                    } else if member == "NotificationClosed" {
                        if let Ok((id, _reason)) = msg.body().deserialize::<(u32, u32)>() {
                            if let Ok(mut m) = linux_callbacks().lock() {
                                m.remove(&id);
                            }
                        }
                    }
                }
                Ok(())
            })();
            let _ = res;
            if let Ok(mut g) = linux_dbus_conn_cell().lock() {
                *g = None;
            }
            linux_listener_started().store(false, Ordering::SeqCst);
        });
    }

    Ok(conn)
}

#[cfg(target_os = "linux")]
fn send_linux_dbus_notification(
    title: &str,
    body: &str,
    on_activate: LinuxNotifyCb,
) -> Result<(), String> {
    use std::collections::HashMap;
    use zbus::zvariant::Value;

    let conn = linux_dbus_conn()?;
    let proxy = zbus::blocking::Proxy::new(
        &conn,
        "org.freedesktop.Notifications",
        "/org/freedesktop/Notifications",
        "org.freedesktop.Notifications",
    )
    .map_err(|e| format!("创建通知代理失败: {e}"))?;

    let app_icon = LINUX_ICON_PATH
        .get()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_else(|| "lan-drop".to_string());
    let actions: Vec<&str> = vec!["default", "打开"];
    let mut hints: HashMap<&str, Value<'_>> = HashMap::new();
    hints.insert("desktop-entry", Value::from("lan-drop"));
    hints.insert("urgency", Value::from(1u8));
    hints.insert("category", Value::from("im.received"));

    let notif_id: u32 = proxy
        .call(
            "Notify",
            &(
                "LanDrop",
                0u32,
                app_icon.as_str(),
                title,
                body,
                actions,
                hints,
                5000i32,
            ),
        )
        .map_err(|e| {
            if let Ok(mut g) = linux_dbus_conn_cell().lock() {
                *g = None;
            }
            format!("发送 DBus 通知失败: {e}")
        })?;

    if notif_id != 0 {
        if let Ok(mut map) = linux_callbacks().lock() {
            if map.len() > 64 {
                map.clear();
            }
            map.insert(notif_id, on_activate);
        }
    }
    Ok(())
}

#[cfg(target_os = "linux")]
pub fn show_notification<F>(title: String, body: String, silent: bool, on_activate: F)
where
    F: Fn() + Send + Sync + 'static,
{
    std::thread::spawn(move || {
        use std::process::Command;
        let t = truncate_chars(&title, 80);
        let b = truncate_chars(&body, 160);
        if send_linux_dbus_notification(&t, &b, Box::new(on_activate)).is_err() {
            let mut cmd = Command::new("notify-send");
            cmd.arg("--app-name=LanDrop").arg("--urgency=normal");
            if let Some(icon) = LINUX_ICON_PATH.get() {
                cmd.arg("--icon").arg(icon);
            }
            cmd.arg("--").arg(t).arg(b);
            let _ = cmd.status();
        }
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
        if ok {
            return;
        }
        const SOUNDS: &[&str] = &[
            "/usr/share/sounds/freedesktop/stereo/message-new-instant.oga",
            "/usr/share/sounds/freedesktop/stereo/message.oga",
            "/usr/share/sounds/freedesktop/stereo/bell.oga",
        ];
        let Some(sound) = SOUNDS.iter().find(|p| Path::new(p).exists()) else {
            return;
        };
        let pa_ok = Command::new("paplay")
            .arg(sound)
            .status()
            .map(|s| s.success())
            .unwrap_or(false);
        if !pa_ok {
            let _ = Command::new("pw-play").arg(sound).status();
        }
    });
}

#[cfg(not(any(windows, target_os = "linux")))]
pub fn play_subtle_beep() {}
