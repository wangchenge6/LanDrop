use crate::protocol::{GroupInfo, MAX_NAME_CHARS};
use rand::Rng;
use serde::{Deserialize, Serialize};
use std::fs::{self, File, OpenOptions};
use std::path::{Path, PathBuf};
use uuid::Uuid;

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppConfig {
    pub device_id: String,
    pub device_name: String,
    pub save_dir: PathBuf,
    #[serde(default)]
    pub auto_accept: bool,
    #[serde(default)]
    pub selected_nic: Option<String>,
    #[serde(default = "default_true")]
    pub close_to_tray: bool,
    #[serde(default = "default_true")]
    pub notify_enabled: bool,
    #[serde(default)]
    pub auto_start: bool,
    #[serde(default)]
    pub groups: Vec<GroupInfo>,
}

pub struct LoadedConfig {
    pub config: AppConfig,
    pub config_path: PathBuf,
    pub is_primary: bool,
    pub lock_file: Option<File>,
}

pub fn current_os() -> &'static str {
    if cfg!(target_os = "windows") {
        "Windows"
    } else if cfg!(target_os = "macos") {
        "macOS"
    } else {
        "Linux"
    }
}

pub fn default_device_name() -> String {
    let host = gethostname::gethostname()
        .to_string_lossy()
        .chars()
        .filter(|c| !c.is_control())
        .collect::<String>()
        .trim()
        .chars()
        .take(MAX_NAME_CHARS)
        .collect::<String>();

    if !host.is_empty() && !host.eq_ignore_ascii_case("localhost") {
        return host;
    }

    const WORDS: &[&str] = &[
        "青松", "晨风", "流云", "星河", "白鹭", "明月", "海棠", "微光", "远山", "晴川",
    ];
    let mut rng = rand::thread_rng();
    let word = WORDS[rng.gen_range(0..WORDS.len())];
    let num: u16 = rng.gen_range(10..100);
    format!("{}-{}-{}", current_os(), word, num)
}

pub fn default_save_dir() -> PathBuf {
    dirs::download_dir()
        .or_else(dirs::home_dir)
        .unwrap_or_else(|| PathBuf::from("."))
        .join("LanDrop")
}

pub fn config_dir() -> PathBuf {
    dirs::config_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("LanDrop")
}

fn acquire_instance_slot(dir: &Path) -> (u32, Option<File>) {
    for slot in 1..=32u32 {
        let path = dir.join(format!("instance-{slot}.lock"));
        if let Ok(file) = OpenOptions::new()
            .read(true)
            .write(true)
            .create(true)
            .open(&path)
        {
            if file.try_lock().is_ok() {
                return (slot, Some(file));
            }
        }
    }
    (0, None)
}

pub fn load_or_init() -> LoadedConfig {
    let dir = config_dir();
    let _ = fs::create_dir_all(&dir);
    let config_path = dir.join("config.json");

    let mut config = fs::read_to_string(&config_path)
        .ok()
        .and_then(|s| serde_json::from_str::<AppConfig>(&s).ok())
        .unwrap_or_else(|| AppConfig {
            device_id: Uuid::new_v4().to_string(),
            device_name: default_device_name(),
            save_dir: default_save_dir(),
            auto_accept: false,
            selected_nic: None,
            close_to_tray: true,
            notify_enabled: true,
            auto_start: false,
            groups: Vec::new(),
        });

    if config.device_id.trim().is_empty() {
        config.device_id = Uuid::new_v4().to_string();
    }
    if config.device_name.trim().is_empty() {
        config.device_name = default_device_name();
    }
    if config.save_dir.as_os_str().is_empty() {
        config.save_dir = default_save_dir();
    }

    let (slot, lock_file) = acquire_instance_slot(&dir);
    let is_primary = slot == 1;

    if is_primary {
        let _ = save_config(&config_path, &config);
    } else {
        // Running a second instance on the same PC gets an isolated ephemeral ID
        // so both instances can discover and transfer to each other without clobbering config.
        config.device_id = Uuid::new_v4().to_string();
        if slot > 1 {
            config.device_name = format!("{} #{}", config.device_name, slot);
        } else {
            config.device_name = format!("{} #{}", config.device_name, &config.device_id[..4]);
        }
    }

    LoadedConfig {
        config,
        config_path,
        is_primary,
        lock_file,
    }
}

pub fn save_config(path: &Path, config: &AppConfig) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建配置目录失败: {e}"))?;
    }
    let json = serde_json::to_string_pretty(config)
        .map_err(|e| format!("序列化配置失败: {e}"))?;
    fs::write(path, json).map_err(|e| format!("写入配置失败: {e}"))
}
