use serde::{de::DeserializeOwned, Deserialize, Serialize};
use std::collections::HashMap;
use std::io;
use std::net::Ipv4Addr;
use std::path::{Path, PathBuf};
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};

pub const MAGIC: &str = "landrop";
pub const PROTOCOL_VERSION: u8 = 1;
pub const DEFAULT_DISCOVERY_PORT: u16 = 45454;
pub const DEFAULT_TCP_PORT: u16 = 45455;
pub const MULTICAST_ADDR: Ipv4Addr = Ipv4Addr::new(239, 255, 77, 88);
pub const MAX_FRAME_LEN: usize = 4 * 1024 * 1024;
pub const STREAM_CHUNK_SIZE: usize = 256 * 1024;
pub const MAX_NAME_CHARS: usize = 48;
pub const MAX_FOLDER_ENTRIES: usize = 500_000;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct GroupInfo {
    pub id: String,
    pub name: String,
    pub members: Vec<String>,
    #[serde(default)]
    pub member_names: HashMap<String, String>,
    #[serde(default)]
    pub creator_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum DiscoveryPacket {
    Announce {
        magic: String,
        version: u8,
        id: String,
        name: String,
        os: String,
        tcp_port: u16,
        #[serde(default)]
        ips: Vec<String>,
    },
    Bye {
        magic: String,
        id: String,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum WireMessage {
    Hello {
        id: String,
        name: String,
        os: String,
        tcp_port: u16,
        #[serde(default)]
        ips: Vec<String>,
    },
    HelloAck {
        id: String,
        name: String,
        os: String,
        tcp_port: u16,
        #[serde(default)]
        ips: Vec<String>,
    },
    Chat {
        id: String,
        from_id: String,
        from_name: String,
        #[serde(default)]
        from_os: String,
        #[serde(default)]
        from_tcp_port: u16,
        #[serde(default)]
        from_ips: Vec<String>,
        text: String,
        #[serde(default)]
        is_group: bool,
        #[serde(default)]
        group_id: Option<String>,
        #[serde(default)]
        group_name: Option<String>,
        timestamp: i64,
    },
    Ack {
        ok: bool,
        error: Option<String>,
    },
    FileOffer {
        id: String,
        from_id: String,
        from_name: String,
        #[serde(default)]
        from_os: String,
        #[serde(default)]
        from_tcp_port: u16,
        #[serde(default)]
        from_ips: Vec<String>,
        file_name: String,
        file_size: u64,
        #[serde(default)]
        is_group: bool,
        #[serde(default)]
        group_id: Option<String>,
        #[serde(default)]
        group_name: Option<String>,
        timestamp: i64,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        batch_id: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        batch_index: Option<u32>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        batch_total: Option<u32>,
    },
    FileResponse {
        accept: bool,
        reason: Option<String>,
    },
    FileDone {
        ok: bool,
        error: Option<String>,
    },
    FolderOffer {
        id: String,
        from_id: String,
        from_name: String,
        #[serde(default)]
        from_os: String,
        #[serde(default)]
        from_tcp_port: u16,
        #[serde(default)]
        from_ips: Vec<String>,
        folder_name: String,
        file_count: u64,
        total_size: u64,
        #[serde(default)]
        is_group: bool,
        #[serde(default)]
        group_id: Option<String>,
        #[serde(default)]
        group_name: Option<String>,
        timestamp: i64,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        batch_id: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        batch_index: Option<u32>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        batch_total: Option<u32>,
    },
    FolderEntry {
        rel_path: String,
        is_dir: bool,
        size: u64,
    },
    FolderEnd,
    GroupSync {
        group: GroupInfo,
        from_id: String,
        from_name: String,
        #[serde(default)]
        from_os: String,
        #[serde(default)]
        from_tcp_port: u16,
        #[serde(default)]
        from_ips: Vec<String>,
    },
    GroupLeave {
        group_id: String,
        member_id: String,
        #[serde(default)]
        member_name: String,
    },
}

pub async fn write_frame<W, T>(writer: &mut W, msg: &T) -> io::Result<()>
where
    W: AsyncWrite + Unpin,
    T: Serialize,
{
    let data = serde_json::to_vec(msg)
        .map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e.to_string()))?;
    if data.len() > MAX_FRAME_LEN {
        return Err(io::Error::new(
            io::ErrorKind::InvalidData,
            "消息内容过大",
        ));
    }
    let len = data.len() as u32;
    writer.write_all(&len.to_le_bytes()).await?;
    writer.write_all(&data).await?;
    writer.flush().await?;
    Ok(())
}

pub async fn read_frame<R, T>(reader: &mut R) -> io::Result<T>
where
    R: AsyncRead + Unpin,
    T: DeserializeOwned,
{
    let mut len_buf = [0u8; 4];
    reader.read_exact(&mut len_buf).await?;
    let len = u32::from_le_bytes(len_buf) as usize;
    if len == 0 || len > MAX_FRAME_LEN {
        return Err(io::Error::new(
            io::ErrorKind::InvalidData,
            format!("非法数据帧长度: {len}"),
        ));
    }
    let mut buf = vec![0u8; len];
    reader.read_exact(&mut buf).await?;
    serde_json::from_slice(&buf)
        .map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e.to_string()))
}

fn is_windows_reserved(stem: &str) -> bool {
    let upper = stem.to_ascii_uppercase();
    matches!(
        upper.as_str(),
        "CON"
            | "PRN"
            | "AUX"
            | "NUL"
            | "COM1"
            | "COM2"
            | "COM3"
            | "COM4"
            | "COM5"
            | "COM6"
            | "COM7"
            | "COM8"
            | "COM9"
            | "LPT1"
            | "LPT2"
            | "LPT3"
            | "LPT4"
            | "LPT5"
            | "LPT6"
            | "LPT7"
            | "LPT8"
            | "LPT9"
    )
}

pub fn sanitize_filename(raw: &str) -> String {
    let base = raw
        .split(['/', '\\'])
        .rev()
        .find(|s| !s.is_empty())
        .unwrap_or("");

    let mut cleaned: String = base
        .chars()
        .map(|c| {
            if c.is_control() || matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') {
                '_'
            } else {
                c
            }
        })
        .collect();

    cleaned = cleaned.trim().trim_end_matches('.').trim().to_string();
    if cleaned.is_empty() || cleaned == "." || cleaned == ".." {
        return "unnamed_file".to_string();
    }

    let (stem, ext) = match cleaned.rfind('.') {
        Some(idx) if idx > 0 && idx + 1 < cleaned.len() => {
            (&cleaned[..idx], Some(&cleaned[idx + 1..]))
        }
        _ => (cleaned.as_str(), None),
    };

    let mut stem_str: String = stem.chars().take(180).collect();
    if stem_str.trim().is_empty() {
        stem_str = "unnamed_file".to_string();
    }
    if is_windows_reserved(&stem_str) {
        stem_str.insert(0, '_');
    }

    match ext {
        Some(e) => {
            let ext_str: String = e.chars().take(32).collect();
            if ext_str.is_empty() {
                stem_str
            } else {
                format!("{stem_str}.{ext_str}")
            }
        }
        None => stem_str,
    }
}

pub fn sanitize_rel_path(raw: &str) -> Result<PathBuf, String> {
    let mut rel = PathBuf::new();
    for seg in raw.split(['/', '\\']) {
        if seg.is_empty() || seg == "." {
            continue;
        }
        if seg == ".." {
            return Err("检测到非法的父目录路径".to_string());
        }
        let clean = sanitize_filename(seg);
        if clean.is_empty() || clean == "." || clean == ".." {
            return Err("检测到非法的路径片段".to_string());
        }
        rel.push(clean);
    }
    if rel.as_os_str().is_empty() {
        return Err("相对路径不能为空".to_string());
    }
    Ok(rel)
}

pub fn unique_dest_dir(dir: &Path, sanitized_name: &str) -> PathBuf {
    let initial = dir.join(sanitized_name);
    if !initial.exists() {
        return initial;
    }
    for i in 1..100_000u32 {
        let candidate = dir.join(format!("{sanitized_name} ({i})"));
        if !candidate.exists() {
            return candidate;
        }
    }
    dir.join(format!("{}_{}", uuid::Uuid::new_v4(), sanitized_name))
}

pub fn unique_dest_path(dir: &Path, sanitized_name: &str) -> PathBuf {
    let initial = dir.join(sanitized_name);
    if !initial.exists() {
        return initial;
    }

    let (stem, ext) = match sanitized_name.rfind('.') {
        Some(idx) if idx > 0 && idx + 1 < sanitized_name.len() => {
            (&sanitized_name[..idx], Some(&sanitized_name[idx + 1..]))
        }
        _ => (sanitized_name, None),
    };

    for i in 1..100_000u32 {
        let candidate_name = match ext {
            Some(e) => format!("{stem} ({i}).{e}"),
            None => format!("{stem} ({i})"),
        };
        let candidate = dir.join(candidate_name);
        if !candidate.exists() {
            return candidate;
        }
    }

    dir.join(format!("{}_{}", uuid::Uuid::new_v4(), sanitized_name))
}

pub fn normalize_windows_path(path: &Path) -> PathBuf {
    #[cfg(windows)]
    {
        normalize_windows_path_str(&path.to_string_lossy())
    }
    #[cfg(not(windows))]
    {
        path.to_path_buf()
    }
}

pub fn normalize_windows_path_str(raw: &str) -> PathBuf {
    let stripped = if let Some(rest) = raw.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{rest}")
    } else if let Some(rest) = raw.strip_prefix(r"\\?\") {
        rest.to_string()
    } else {
        raw.to_string()
    };
    PathBuf::from(stripped.replace('/', r"\"))
}

pub fn sanitize_device_name(raw: &str) -> Result<String, String> {
    let trimmed: String = raw
        .chars()
        .filter(|c| !c.is_control())
        .collect::<String>()
        .trim()
        .chars()
        .take(MAX_NAME_CHARS)
        .collect();
    if trimmed.is_empty() {
        return Err("名称不能为空".to_string());
    }
    Ok(trimmed)
}
