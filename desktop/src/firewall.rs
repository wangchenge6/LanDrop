use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FirewallStatus {
    pub supported: bool,
    pub backend: String,
    pub status: String, // "ok" | "needs_repair" | "inactive" | "unknown"
    pub tcp_port: u16,
    pub udp_port: u16,
    pub tcp_allowed: bool,
    pub udp_allowed: bool,
    #[serde(default)]
    pub has_block_rule: bool,
    pub detail: Option<String>,
    pub manual_cmd: Option<String>,
}

pub fn parse_netsh_profiles_active(output: &str) -> bool {
    for line in output.lines() {
        let lower = line.to_ascii_lowercase();
        let is_state_line = lower.contains("state") || line.contains("状态");
        if !is_state_line {
            continue;
        }
        let tokens: Vec<&str> = line.split_whitespace().collect();
        if let Some(last) = tokens.last() {
            let l = last.to_ascii_lowercase();
            if l == "on" || *last == "启用" || *last == "开启" {
                return true;
            }
        }
    }
    false
}

pub fn parse_netsh_rule_allowed(output: &str, expected_port: u16) -> bool {
    let port_str = expected_port.to_string();
    for block in output.split("\n\n") {
        let text = block.trim();
        if text.is_empty() {
            continue;
        }
        let mut enabled = false;
        let mut inbound = false;
        let mut allow = false;
        let mut profile_ok = false;
        let mut port_ok = false;
        let mut saw_profile = false;
        let mut saw_port = false;

        for line in text.lines() {
            let lower = line.to_ascii_lowercase();
            if lower.starts_with("enabled:") || line.starts_with("已启用:") {
                if lower.contains("yes") || line.contains("是") {
                    enabled = true;
                }
            } else if lower.starts_with("direction:") || line.starts_with("方向:") {
                if lower.contains("in") || line.contains("入站") {
                    inbound = true;
                }
            } else if lower.starts_with("action:") || line.starts_with("操作:") {
                if lower.contains("allow") || line.contains("允许") {
                    allow = true;
                }
            } else if lower.starts_with("profiles:") || line.starts_with("配置文件:") {
                saw_profile = true;
                if lower.contains("any")
                    || line.contains("任何")
                    || ((lower.contains("public") || line.contains("公用"))
                        && (lower.contains("private") || line.contains("专用")))
                {
                    profile_ok = true;
                }
            } else if lower.starts_with("localport:") || line.starts_with("本地端口:") {
                saw_port = true;
                let rhs = line.split_once(':').map(|(_, v)| v).unwrap_or("");
                if rhs
                    .split(|c: char| !c.is_ascii_digit())
                    .any(|tok| tok == port_str)
                    || rhs.trim().eq_ignore_ascii_case("any")
                    || rhs.trim() == "任何"
                {
                    port_ok = true;
                }
            }
        }
        if enabled && inbound && allow && (!saw_profile || profile_ok) && (!saw_port || port_ok) {
            return true;
        }
    }
    false
}

pub fn parse_netsh_has_inbound_block(output: &str) -> bool {
    for block in output.split("\n\n") {
        let text = block.trim();
        if text.is_empty() {
            continue;
        }
        let mut enabled = false;
        let mut inbound = false;
        let mut blocked = false;
        for line in text.lines() {
            let lower = line.to_ascii_lowercase();
            if lower.starts_with("enabled:") || line.starts_with("已启用:") {
                if lower.contains("yes") || line.contains("是") {
                    enabled = true;
                }
            } else if lower.starts_with("direction:") || line.starts_with("方向:") {
                if lower.contains("in") || line.contains("入站") {
                    inbound = true;
                }
            } else if lower.starts_with("action:") || line.starts_with("操作:") {
                if lower.contains("block") || line.contains("阻止") {
                    blocked = true;
                }
            }
        }
        if enabled && inbound && blocked {
            return true;
        }
    }
    false
}

pub fn build_windows_repair_script(exe_path: Option<&str>, tcp_port: u16, udp_port: u16) -> String {
    let tcp_ports = if tcp_port == 0 || tcp_port == 45455 {
        "45455".to_string()
    } else {
        format!("45455,{tcp_port}")
    };
    let udp_ports = if udp_port == 0 || udp_port == 45454 {
        "45454".to_string()
    } else {
        format!("45454,{udp_port}")
    };

    let mut script = String::from(
        "$ErrorActionPreference = 'Continue'\n\
         netsh advfirewall firewall delete rule name=\"LanDrop\" | Out-Null\n\
         netsh advfirewall firewall delete rule name=\"LanDrop TCP\" | Out-Null\n\
         netsh advfirewall firewall delete rule name=\"LanDrop UDP\" | Out-Null\n\
         netsh advfirewall firewall delete rule name=\"LanDrop App\" | Out-Null\n",
    );

    if let Some(exe) = exe_path.map(str::trim).filter(|s| !s.is_empty()) {
        let escaped_cmd = exe.replace('"', "");
        script.push_str(&format!(
            "netsh advfirewall firewall delete rule name=all dir=in \"program={escaped_cmd}\" | Out-Null\n"
        ));
    }

    script.push_str(&format!(
        "netsh advfirewall firewall add rule name=\"LanDrop TCP\" dir=in action=allow protocol=TCP localport={tcp_ports} profile=any enable=yes | Out-Null\n\
         if ($LASTEXITCODE -ne 0) {{ exit 2 }}\n\
         netsh advfirewall firewall add rule name=\"LanDrop UDP\" dir=in action=allow protocol=UDP localport={udp_ports} profile=any enable=yes | Out-Null\n\
         if ($LASTEXITCODE -ne 0) {{ exit 3 }}\n"
    ));

    if let Some(exe) = exe_path.map(str::trim).filter(|s| !s.is_empty()) {
        let escaped_cmd = exe.replace('"', "");
        script.push_str(&format!(
            "netsh advfirewall firewall add rule name=\"LanDrop App\" dir=in action=allow \"program={escaped_cmd}\" profile=any enable=yes | Out-Null\n"
        ));
    }

    script.push_str("exit 0\n");
    script
}

pub fn parse_ufw_conf_enabled(content: &str) -> bool {
    for raw in content.lines() {
        let line = raw.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        if let Some((k, v)) = line.split_once('=') {
            if k.trim().eq_ignore_ascii_case("ENABLED") {
                return v.trim().trim_matches('"').eq_ignore_ascii_case("yes");
            }
        }
    }
    false
}

pub fn parse_firewalld_ports(output: &str, tcp_port: u16, udp_port: u16) -> (bool, bool) {
    let tcp_tok = format!("{tcp_port}/tcp");
    let udp_tok = format!("{udp_port}/udp");
    let mut tcp_ok = false;
    let mut udp_ok = false;
    for tok in output.split_whitespace() {
        if tok == tcp_tok {
            tcp_ok = true;
        } else if tok == udp_tok {
            udp_ok = true;
        }
    }
    (tcp_ok, udp_ok)
}

#[cfg(windows)]
fn windows_manual_cmd(tcp_port: u16, udp_port: u16) -> String {
    let tcp_ports = if tcp_port == 0 || tcp_port == 45455 {
        "45455".to_string()
    } else {
        format!("45455,{tcp_port}")
    };
    let udp_ports = if udp_port == 0 || udp_port == 45454 {
        "45454".to_string()
    } else {
        format!("45454,{udp_port}")
    };
    format!(
        "netsh advfirewall firewall delete rule name=\"LanDrop\" & netsh advfirewall firewall add rule name=\"LanDrop TCP\" dir=in action=allow protocol=TCP localport={tcp_ports} profile=any && netsh advfirewall firewall add rule name=\"LanDrop UDP\" dir=in action=allow protocol=UDP localport={udp_ports} profile=any"
    )
}

#[cfg(windows)]
fn run_hidden_ps(script: &str) -> Result<(i32, String, String), String> {
    use std::os::windows::process::CommandExt;
    use std::process::Command;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let full = format!("[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; {script}");
    let out = Command::new("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", &full])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("无法调用 PowerShell: {e}"))?;
    let code = out.status.code().unwrap_or(-1);
    let stdout = String::from_utf8_lossy(&out.stdout).to_string();
    let stderr = String::from_utf8_lossy(&out.stderr).to_string();
    Ok((code, stdout, stderr))
}

#[cfg(windows)]
fn check_windows_netsh(tcp_port: u16, udp_port: u16) -> FirewallStatus {
    use std::os::windows::process::CommandExt;
    use std::process::Command;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let run_netsh = |args: &str| -> String {
        let cmdline = format!("chcp 65001>nul & netsh {args}");
        Command::new("cmd.exe")
            .args(["/C", &cmdline])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map(|o| String::from_utf8_lossy(&o.stdout).replace("\r\n", "\n"))
            .unwrap_or_default()
    };

    let profiles = run_netsh("advfirewall show allprofiles state");
    let active = parse_netsh_profiles_active(&profiles);
    let manual_cmd = Some(windows_manual_cmd(tcp_port, udp_port));
    if !active {
        return FirewallStatus {
            supported: true,
            backend: "Windows Defender".to_string(),
            status: "inactive".to_string(),
            tcp_port,
            udp_port,
            tcp_allowed: true,
            udp_allowed: true,
            has_block_rule: false,
            detail: None,
            manual_cmd,
        };
    }

    let auto_out = run_netsh("advfirewall firewall show rule name=\"LanDrop\" dir=in");
    let has_block_rule = parse_netsh_has_inbound_block(&auto_out);
    let tcp_out = run_netsh("advfirewall firewall show rule name=\"LanDrop TCP\" dir=in");
    let udp_out = run_netsh("advfirewall firewall show rule name=\"LanDrop UDP\" dir=in");
    let tcp_allowed = !has_block_rule && parse_netsh_rule_allowed(&tcp_out, tcp_port);
    let udp_allowed = !has_block_rule && parse_netsh_rule_allowed(&udp_out, udp_port);
    let status = if has_block_rule {
        "needs_repair"
    } else if tcp_allowed && udp_allowed {
        "ok"
    } else {
        "needs_repair"
    };
    FirewallStatus {
        supported: true,
        backend: "Windows Defender".to_string(),
        status: status.to_string(),
        tcp_port,
        udp_port,
        tcp_allowed,
        udp_allowed,
        has_block_rule,
        detail: None,
        manual_cmd,
    }
}

#[cfg(windows)]
pub fn check_firewall_status(tcp_port: u16, udp_port: u16) -> FirewallStatus {
    check_windows_netsh(tcp_port, udp_port)
}

#[cfg(windows)]
pub fn repair_firewall(tcp_port: u16, udp_port: u16) -> Result<FirewallStatus, String> {
    let exe_str = std::env::current_exe()
        .ok()
        .map(|p| crate::protocol::normalize_windows_path(&p).to_string_lossy().to_string());
    let script_content = build_windows_repair_script(exe_str.as_deref(), tcp_port, udp_port);
    let script_path = std::env::temp_dir().join(format!("landrop-fw-{}.ps1", uuid::Uuid::new_v4()));

    let mut bytes = Vec::with_capacity(script_content.len() + 3);
    bytes.extend_from_slice(&[0xEF, 0xBB, 0xBF]); // UTF-8 BOM for PowerShell 5.1
    bytes.extend_from_slice(script_content.as_bytes());
    std::fs::write(&script_path, bytes).map_err(|e| format!("写入临时修复脚本失败: {e}"))?;

    let escaped_path = script_path.to_string_lossy().replace('\'', "''");
    let launch_cmd = format!(
        "try {{ \
           $p = Start-Process -FilePath 'powershell.exe' -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-WindowStyle','Hidden','-File','{escaped_path}') -Verb RunAs -Wait -PassThru -ErrorAction Stop; \
           exit $p.ExitCode \
         }} catch {{ \
           $ex = $_.Exception; \
           if (($ex.NativeErrorCode -eq 1223) -or ($ex.InnerException -and $ex.InnerException.NativeErrorCode -eq 1223) -or ($ex.Message -match '1223|canceled|cancelled|取消')) {{ exit 1223 }}; \
           Write-Error $ex.Message; \
           exit 1 \
         }}"
    );

    let res = run_hidden_ps(&launch_cmd);
    let _ = std::fs::remove_file(&script_path);

    let (code, _stdout, stderr) = res?;
    if code == 1223 {
        return Err("CANCELLED".to_string());
    }
    if code != 0 {
        let msg = stderr.trim();
        return Err(if msg.is_empty() {
            format!("防火墙修复失败（退出码 {code}）")
        } else {
            format!("防火墙修复失败：{msg}")
        });
    }
    Ok(check_firewall_status(tcp_port, udp_port))
}

#[cfg(target_os = "linux")]
fn find_linux_bin(candidates: &[&str]) -> Option<String> {
    for c in candidates {
        if std::path::Path::new(c).exists() {
            return Some((*c).to_string());
        }
    }
    let name = candidates.last()?;
    std::process::Command::new("sh")
        .args(["-c", &format!("command -v {name} 2>/dev/null")])
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .filter(|s| !s.is_empty())
}

#[cfg(target_os = "linux")]
fn linux_firewalld_running() -> Option<String> {
    let fw = find_linux_bin(&["/usr/bin/firewall-cmd", "firewall-cmd"])?;
    let out = std::process::Command::new(&fw)
        .arg("--state")
        .output()
        .ok()?;
    let stdout = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if out.status.success() && stdout == "running" {
        Some(fw)
    } else {
        None
    }
}

#[cfg(target_os = "linux")]
fn linux_ufw_state() -> (Option<String>, bool) {
    let ufw = find_linux_bin(&["/usr/sbin/ufw", "/sbin/ufw", "ufw"]);
    if ufw.is_none() {
        return (None, false);
    }
    let conf_enabled = std::fs::read_to_string("/etc/ufw/ufw.conf")
        .map(|s| parse_ufw_conf_enabled(&s))
        .unwrap_or(false);
    let svc_active = std::process::Command::new("systemctl")
        .args(["is-active", "--quiet", "ufw"])
        .status()
        .map(|s| s.success())
        .unwrap_or(false);
    (ufw, conf_enabled || svc_active)
}

#[cfg(target_os = "linux")]
pub fn check_firewall_status(tcp_port: u16, udp_port: u16) -> FirewallStatus {
    if let Some(fw) = linux_firewalld_running() {
        let manual_cmd = Some(format!(
            "sudo firewall-cmd --add-port={tcp_port}/tcp --add-port={udp_port}/udp && sudo firewall-cmd --permanent --add-port={tcp_port}/tcp --add-port={udp_port}/udp"
        ));
        let out = std::process::Command::new(&fw)
            .arg("--list-ports")
            .output();
        if let Ok(o) = out {
            if o.status.success() {
                let s = String::from_utf8_lossy(&o.stdout);
                let (tcp_ok, udp_ok) = parse_firewalld_ports(&s, tcp_port, udp_port);
                return FirewallStatus {
                    supported: true,
                    backend: "firewalld".to_string(),
                    status: if tcp_ok && udp_ok { "ok" } else { "needs_repair" }.to_string(),
                    tcp_port,
                    udp_port,
                    tcp_allowed: tcp_ok,
                    udp_allowed: udp_ok,
                    has_block_rule: false,
                    detail: None,
                    manual_cmd,
                };
            }
        }
        return FirewallStatus {
            supported: true,
            backend: "firewalld".to_string(),
            status: "unknown".to_string(),
            tcp_port,
            udp_port,
            tcp_allowed: false,
            udp_allowed: false,
            has_block_rule: false,
            detail: None,
            manual_cmd,
        };
    }

    let (ufw_opt, ufw_enabled) = linux_ufw_state();
    if let Some(ufw) = ufw_opt {
        let manual_cmd = Some(format!(
            "sudo ufw allow {tcp_port}/tcp comment LanDrop && sudo ufw allow {udp_port}/udp comment LanDrop"
        ));
        if !ufw_enabled {
            return FirewallStatus {
                supported: true,
                backend: "ufw".to_string(),
                status: "inactive".to_string(),
                tcp_port,
                udp_port,
                tcp_allowed: true,
                udp_allowed: true,
                has_block_rule: false,
                detail: None,
                manual_cmd,
            };
        }
        let is_root = unsafe { libc::geteuid() } == 0;
        if is_root {
            if let Ok(o) = std::process::Command::new(&ufw).arg("status").output() {
                if o.status.success() {
                    let s = String::from_utf8_lossy(&o.stdout);
                    let tcp_ok = s.contains(&format!("{tcp_port}/tcp")) && s.contains("ALLOW");
                    let udp_ok = s.contains(&format!("{udp_port}/udp")) && s.contains("ALLOW");
                    return FirewallStatus {
                        supported: true,
                        backend: "ufw".to_string(),
                        status: if tcp_ok && udp_ok { "ok" } else { "needs_repair" }.to_string(),
                        tcp_port,
                        udp_port,
                        tcp_allowed: tcp_ok,
                        udp_allowed: udp_ok,
                        has_block_rule: false,
                        detail: None,
                        manual_cmd,
                    };
                }
            }
        }
        if let Ok(rules) = std::fs::read_to_string("/etc/ufw/user.rules") {
            let tcp_ok = rules.contains(&format!("--dport {tcp_port}")) && rules.contains("ACCEPT");
            let udp_ok = rules.contains(&format!("--dport {udp_port}")) && rules.contains("ACCEPT");
            return FirewallStatus {
                supported: true,
                backend: "ufw".to_string(),
                status: if tcp_ok && udp_ok { "ok" } else { "needs_repair" }.to_string(),
                tcp_port,
                udp_port,
                tcp_allowed: tcp_ok,
                udp_allowed: udp_ok,
                has_block_rule: false,
                detail: None,
                manual_cmd,
            };
        }
        return FirewallStatus {
            supported: true,
            backend: "ufw".to_string(),
            status: "unknown".to_string(),
            tcp_port,
            udp_port,
            tcp_allowed: false,
            udp_allowed: false,
            has_block_rule: false,
            detail: None,
            manual_cmd,
        };
    }

    FirewallStatus {
        supported: true,
        backend: "none".to_string(),
        status: "inactive".to_string(),
        tcp_port,
        udp_port,
        tcp_allowed: true,
        udp_allowed: true,
        has_block_rule: false,
        detail: None,
        manual_cmd: Some(format!(
            "sudo iptables -I INPUT -p tcp --dport {tcp_port} -j ACCEPT && sudo iptables -I INPUT -p udp --dport {udp_port} -j ACCEPT"
        )),
    }
}

#[cfg(target_os = "linux")]
pub fn repair_firewall(tcp_port: u16, udp_port: u16) -> Result<FirewallStatus, String> {
    let script = if linux_firewalld_running().is_some() {
        format!(
            "firewall-cmd --add-port={tcp_port}/tcp --add-port={udp_port}/udp && firewall-cmd --permanent --add-port={tcp_port}/tcp --add-port={udp_port}/udp"
        )
    } else {
        let (_, ufw_enabled) = linux_ufw_state();
        if ufw_enabled {
            format!(
                "PATH=/usr/sbin:/sbin:$PATH ufw allow {tcp_port}/tcp comment LanDrop && PATH=/usr/sbin:/sbin:$PATH ufw allow {udp_port}/udp comment LanDrop"
            )
        } else {
            return Ok(check_firewall_status(tcp_port, udp_port));
        }
    };

    let is_root = unsafe { libc::geteuid() } == 0;
    let out = if is_root {
        std::process::Command::new("sh")
            .args(["-c", &script])
            .output()
            .map_err(|e| format!("执行防火墙命令失败: {e}"))?
    } else {
        let pkexec = find_linux_bin(&["/usr/bin/pkexec", "pkexec"])
            .ok_or_else(|| "NO_PKEXEC".to_string())?;
        std::process::Command::new(pkexec)
            .args(["sh", "-c", &script])
            .output()
            .map_err(|e| format!("调用 pkexec 失败: {e}"))?
    };

    let code = out.status.code().unwrap_or(-1);
    if code == 126 {
        return Err("CANCELLED".to_string());
    }
    if code == 127 {
        return Err("NO_PKEXEC".to_string());
    }
    if code != 0 {
        let msg = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Err(if msg.is_empty() {
            format!("防火墙修复失败（退出码 {code}）")
        } else {
            format!("防火墙修复失败：{msg}")
        });
    }
    let mut st = check_firewall_status(tcp_port, udp_port);
    if st.status != "inactive" {
        st.status = "ok".to_string();
        st.tcp_allowed = true;
        st.udp_allowed = true;
    }
    Ok(st)
}

#[cfg(not(any(windows, target_os = "linux")))]
pub fn check_firewall_status(tcp_port: u16, udp_port: u16) -> FirewallStatus {
    FirewallStatus {
        supported: false,
        backend: "none".to_string(),
        status: "unknown".to_string(),
        tcp_port,
        udp_port,
        tcp_allowed: false,
        udp_allowed: false,
        has_block_rule: false,
        detail: None,
        manual_cmd: None,
    }
}

#[cfg(not(any(windows, target_os = "linux")))]
pub fn repair_firewall(_tcp_port: u16, _udp_port: u16) -> Result<FirewallStatus, String> {
    Err("当前系统暂不支持自动修复防火墙".to_string())
}
