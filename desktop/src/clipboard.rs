use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};

const MAX_PASTED_IMAGE_BYTES: usize = 50 * 1024 * 1024;

static CREATED_PASTE_FILES: OnceLock<Mutex<Vec<PathBuf>>> = OnceLock::new();

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StagedItem {
    pub path: String,
    pub name: String,
    pub size: u64,
    pub is_dir: bool,
}

fn paste_dir() -> PathBuf {
    std::env::temp_dir().join("LanDrop-paste")
}

pub fn cleanup_pasted_files() {
    if let Some(lock) = CREATED_PASTE_FILES.get() {
        if let Ok(mut list) = lock.lock() {
            for p in list.drain(..) {
                let _ = std::fs::remove_file(p);
            }
        }
    }
}

pub fn save_pasted_image(bytes: &[u8], mime_or_ext: &str) -> Result<StagedItem, String> {
    if bytes.is_empty() {
        return Err("剪贴板图片内容为空".to_string());
    }
    if bytes.len() > MAX_PASTED_IMAGE_BYTES {
        return Err("粘贴的图片超过 50 MB 限制，请保存为文件后发送".to_string());
    }

    let lower = mime_or_ext.to_ascii_lowercase();
    let ext = if lower.contains("jpeg") || lower.contains("jpg") {
        "jpg"
    } else if lower.contains("webp") {
        "webp"
    } else if lower.contains("gif") {
        "gif"
    } else if lower.contains("bmp") {
        "bmp"
    } else {
        "png"
    };

    let dir = paste_dir();
    std::fs::create_dir_all(&dir).map_err(|e| format!("创建临时截图目录失败: {e}"))?;

    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let suffix = &uuid::Uuid::new_v4().to_string()[..6];
    let name = format!("截图_{secs}_{suffix}.{ext}");
    let path = dir.join(&name);

    std::fs::write(&path, bytes).map_err(|e| format!("保存剪贴板图片失败: {e}"))?;

    let list = CREATED_PASTE_FILES.get_or_init(|| Mutex::new(Vec::new()));
    if let Ok(mut guard) = list.lock() {
        guard.push(path.clone());
    }

    Ok(StagedItem {
        path: path.to_string_lossy().to_string(),
        name,
        size: bytes.len() as u64,
        is_dir: false,
    })
}

pub fn inspect_paths(paths: &[String]) -> Vec<StagedItem> {
    let mut out = Vec::new();
    for raw in paths {
        let p = Path::new(raw);
        let Ok(meta) = std::fs::metadata(p) else {
            continue;
        };
        let is_dir = meta.is_dir();
        if !is_dir && !meta.is_file() {
            continue;
        }
        let name = p
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .filter(|n| !n.is_empty())
            .unwrap_or_else(|| raw.clone());
        let size = if is_dir { 0 } else { meta.len() };
        out.push(StagedItem {
            path: raw.clone(),
            name,
            size,
            is_dir,
        });
    }
    out
}

#[cfg(windows)]
pub fn read_clipboard_paths() -> Vec<String> {
    use std::ffi::OsString;
    use std::os::windows::ffi::OsStringExt;
    use windows_sys::Win32::System::DataExchange::{
        CloseClipboard, GetClipboardData, OpenClipboard,
    };
    use windows_sys::Win32::System::Memory::{GlobalLock, GlobalUnlock};
    use windows_sys::Win32::UI::Shell::{DragQueryFileW, HDROP};

    const CF_HDROP: u32 = 15;
    let mut out = Vec::new();

    unsafe {
        if OpenClipboard(std::ptr::null_mut()) == 0 {
            return out;
        }
        let handle = GetClipboardData(CF_HDROP);
        if !handle.is_null() {
            let locked = GlobalLock(handle);
            if !locked.is_null() {
                let hdrop: HDROP = locked;
                let count = DragQueryFileW(hdrop, u32::MAX, std::ptr::null_mut(), 0);
                for i in 0..count.min(2000) {
                    let len = DragQueryFileW(hdrop, i, std::ptr::null_mut(), 0);
                    if len == 0 {
                        continue;
                    }
                    let mut buf = vec![0u16; (len as usize) + 1];
                    let copied = DragQueryFileW(hdrop, i, buf.as_mut_ptr(), len + 1);
                    if copied > 0 {
                        let s = OsString::from_wide(&buf[..copied as usize])
                            .to_string_lossy()
                            .to_string();
                        if Path::new(&s).exists() {
                            out.push(s);
                        }
                    }
                }
                let _ = GlobalUnlock(handle);
            }
        }
        let _ = CloseClipboard();
    }
    out
}

#[cfg(not(windows))]
fn percent_decode_bytes(input: &str) -> Vec<u8> {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let h1 = (bytes[i + 1] as char).to_digit(16);
            let h2 = (bytes[i + 2] as char).to_digit(16);
            if let (Some(a), Some(b)) = (h1, h2) {
                out.push(((a << 4) | b) as u8);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    out
}

#[cfg(not(windows))]
pub fn parse_file_uri_list(text: &str) -> Vec<String> {
    let mut out = Vec::new();
    for line in text.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        let rest = trimmed
            .strip_prefix("file://localhost")
            .or_else(|| trimmed.strip_prefix("file://"));
        let Some(rest) = rest else { continue };
        let decoded = percent_decode_bytes(rest);
        if let Ok(path_str) = String::from_utf8(decoded) {
            if Path::new(&path_str).exists() && !out.contains(&path_str) {
                out.push(path_str);
            }
        }
    }
    out
}

#[cfg(not(windows))]
pub fn read_clipboard_paths() -> Vec<String> {
    use std::process::Command;

    let candidates: &[(&str, &[&str])] = &[
        ("wl-paste", &["--no-newline", "-t", "text/uri-list"]),
        ("xclip", &["-selection", "clipboard", "-o", "-t", "text/uri-list"]),
    ];

    for (bin, args) in candidates {
        if let Ok(output) = Command::new(bin).args(*args).output() {
            if output.status.success() {
                let text = String::from_utf8_lossy(&output.stdout);
                let paths = parse_file_uri_list(&text);
                if !paths.is_empty() {
                    return paths;
                }
            }
        }
    }
    Vec::new()
}
