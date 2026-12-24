use crate::protocol::{DiscoveryPacket, MAGIC, MULTICAST_ADDR, PROTOCOL_VERSION};
use crate::state::{ipv4_priority, AppState};
use crate::transfer;
use serde::{Deserialize, Serialize};
use socket2::{Domain, Protocol, Socket, Type};
use std::collections::HashSet;
use std::io;
use std::net::{Ipv4Addr, SocketAddr, SocketAddrV4, UdpSocket as StdUdpSocket};
use std::sync::Arc;
use std::time::Duration;
use tokio::net::UdpSocket;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct NetInterface {
    pub name: String,
    pub description: String,
    pub ip: String,
    pub netmask: String,
    pub prefix_len: u8,
    pub broadcast: Option<String>,
    pub is_virtual: bool,
}

#[derive(Debug, Clone)]
pub struct DiscoveryConfig {
    pub port: u16,
    pub multicast_addr: Ipv4Addr,
    pub enable_broadcast: bool,
    pub announce_interval: Duration,
    pub peer_ttl: Duration,
}

impl DiscoveryConfig {
    pub fn with_port(port: u16) -> Self {
        Self {
            port,
            multicast_addr: MULTICAST_ADDR,
            enable_broadcast: true,
            announce_interval: Duration::from_secs(2),
            peer_ttl: Duration::from_secs(8),
        }
    }
}

fn prefix_to_mask(prefix_len: u8) -> u32 {
    if prefix_len == 0 {
        0
    } else if prefix_len >= 32 {
        u32::MAX
    } else {
        !((1u32 << (32 - prefix_len)) - 1)
    }
}

fn mask_to_prefix(mask: u32) -> u8 {
    mask.count_ones() as u8
}

pub fn same_subnet(addr: Ipv4Addr, iface: &NetInterface) -> bool {
    let Ok(iface_ip) = iface.ip.parse::<Ipv4Addr>() else {
        return false;
    };
    let mask = prefix_to_mask(iface.prefix_len);
    if mask == 0 {
        return false;
    }
    (u32::from(addr) & mask) == (u32::from(iface_ip) & mask)
}

pub fn ip_matches_interface(ip: Ipv4Addr, iface: &NetInterface) -> bool {
    ip.is_loopback() || same_subnet(ip, iface)
}

fn looks_virtual(name: &str, desc: &str) -> bool {
    let lower_name = name.to_ascii_lowercase();
    if lower_name.starts_with("br-")
        || lower_name.starts_with("docker")
        || lower_name.starts_with("veth")
        || lower_name.starts_with("virbr")
        || lower_name.starts_with("vmnet")
        || lower_name.starts_with("vboxnet")
        || lower_name.starts_with("podman")
        || lower_name.starts_with("cni")
        || lower_name.starts_with("flannel")
        || lower_name.starts_with("tun")
        || lower_name.starts_with("tap")
        || lower_name.starts_with("wg")
        || lower_name.starts_with("zt")
        || lower_name.starts_with("tailscale")
        || lower_name.starts_with("waydroid")
    {
        return true;
    }
    let combined = format!("{name} {desc}").to_ascii_lowercase();
    const KEYWORDS: &[&str] = &[
        "vmware",
        "vmnet",
        "virtualbox",
        "vbox",
        "hyper-v",
        "vethernet",
        "wsl",
        "docker",
        "virtual",
        "tap-windows",
        "openvpn",
        "wintun",
        "wireguard",
        "zerotier",
        "tailscale",
        "clash",
        "mihomo",
        "sing-box",
        "radmin",
        "hamachi",
        "loopback",
        "teredo",
        "isatap",
        "pseudo",
        "bluetooth",
    ];
    KEYWORDS.iter().any(|k| combined.contains(k))
}

#[cfg(windows)]
unsafe fn pwstr_to_string(ptr: *const u16) -> String {
    use std::ffi::OsString;
    use std::os::windows::ffi::OsStringExt;
    if ptr.is_null() {
        return String::new();
    }
    let mut len = 0usize;
    while *ptr.add(len) != 0 && len < 1024 {
        len += 1;
    }
    OsString::from_wide(std::slice::from_raw_parts(ptr, len))
        .to_string_lossy()
        .trim()
        .to_string()
}

#[cfg(windows)]
fn list_interfaces_adapters() -> Vec<NetInterface> {
    use windows_sys::Win32::Foundation::{ERROR_BUFFER_OVERFLOW, NO_ERROR};
    use windows_sys::Win32::NetworkManagement::IpHelper::{
        GetAdaptersAddresses, GAA_FLAG_SKIP_ANYCAST, GAA_FLAG_SKIP_DNS_SERVER,
        GAA_FLAG_SKIP_MULTICAST, IF_TYPE_SOFTWARE_LOOPBACK, IP_ADAPTER_ADDRESSES_LH,
    };
    use windows_sys::Win32::NetworkManagement::Ndis::IfOperStatusUp;
    use windows_sys::Win32::Networking::WinSock::{AF_INET, SOCKADDR_IN};

    let flags = GAA_FLAG_SKIP_ANYCAST | GAA_FLAG_SKIP_MULTICAST | GAA_FLAG_SKIP_DNS_SERVER;
    let mut size: u32 = 16 * 1024;
    let mut buf: Vec<u64>;
    let mut rc = ERROR_BUFFER_OVERFLOW;

    buf = Vec::new();
    for _ in 0..3 {
        buf = vec![0u64; (size as usize).div_ceil(8) + 8];
        rc = unsafe {
            GetAdaptersAddresses(
                AF_INET as u32,
                flags,
                std::ptr::null(),
                buf.as_mut_ptr().cast::<IP_ADAPTER_ADDRESSES_LH>(),
                &mut size,
            )
        };
        if rc != ERROR_BUFFER_OVERFLOW {
            break;
        }
    }
    if rc != NO_ERROR || buf.is_empty() {
        return Vec::new();
    }

    let mut seen = HashSet::new();
    let mut out = Vec::new();
    let mut cur = buf.as_ptr().cast::<IP_ADAPTER_ADDRESSES_LH>();
    while !cur.is_null() {
        let adapter = unsafe { &*cur };
        if adapter.OperStatus == IfOperStatusUp && adapter.IfType != IF_TYPE_SOFTWARE_LOOPBACK {
            let name = unsafe { pwstr_to_string(adapter.FriendlyName) };
            let desc = unsafe { pwstr_to_string(adapter.Description) };
            let is_virtual = looks_virtual(&name, &desc);

            let mut ua = adapter.FirstUnicastAddress;
            while !ua.is_null() {
                let entry = unsafe { &*ua };
                if !entry.Address.lpSockaddr.is_null() {
                    let sa = unsafe { &*entry.Address.lpSockaddr };
                    if sa.sa_family == AF_INET {
                        let sin = unsafe { &*(entry.Address.lpSockaddr.cast::<SOCKADDR_IN>()) };
                        let s_addr = unsafe { sin.sin_addr.S_un.S_addr };
                        let ip = Ipv4Addr::from(s_addr.to_ne_bytes());
                        if !ip.is_loopback()
                            && !ip.is_link_local()
                            && !ip.is_unspecified()
                            && seen.insert(ip)
                        {
                            let prefix_len = entry.OnLinkPrefixLength.min(32);
                            let mask_u32 = prefix_to_mask(prefix_len);
                            let broadcast = if mask_u32 != 0 && mask_u32 != u32::MAX {
                                Some(Ipv4Addr::from(u32::from(ip) | !mask_u32).to_string())
                            } else {
                                None
                            };
                            let label = if name.is_empty() {
                                ip.to_string()
                            } else {
                                name.clone()
                            };
                            out.push(NetInterface {
                                name: label,
                                description: desc.clone(),
                                ip: ip.to_string(),
                                netmask: Ipv4Addr::from(mask_u32).to_string(),
                                prefix_len,
                                broadcast,
                                is_virtual,
                            });
                        }
                    }
                }
                ua = entry.Next;
            }
        }
        cur = adapter.Next;
    }
    out
}

#[cfg(windows)]
fn list_interfaces_fallback() -> Vec<NetInterface> {
    use windows_sys::Win32::Foundation::{ERROR_INSUFFICIENT_BUFFER, NO_ERROR};
    use windows_sys::Win32::NetworkManagement::IpHelper::{
        GetIpAddrTable, MIB_IPADDRTABLE, MIB_IPADDR_DELETED, MIB_IPADDR_DISCONNECTED,
    };

    let mut size: u32 = 0;
    let first = unsafe { GetIpAddrTable(std::ptr::null_mut(), &mut size, 0) };
    if first != ERROR_INSUFFICIENT_BUFFER || size == 0 {
        return Vec::new();
    }

    let mut buf = vec![0u32; (size as usize).div_ceil(4) + 16];
    let mut actual_size = (buf.len() * 4) as u32;
    let rc = unsafe { GetIpAddrTable(buf.as_mut_ptr().cast::<MIB_IPADDRTABLE>(), &mut actual_size, 0) };
    if rc != NO_ERROR {
        return Vec::new();
    }

    let table = unsafe { &*(buf.as_ptr().cast::<MIB_IPADDRTABLE>()) };
    let rows = unsafe { std::slice::from_raw_parts(table.table.as_ptr(), table.dwNumEntries as usize) };

    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for row in rows {
        let flags = row.wType as u32;
        if (flags & (MIB_IPADDR_DISCONNECTED | MIB_IPADDR_DELETED)) != 0 {
            continue;
        }
        let ip = Ipv4Addr::from(row.dwAddr.to_ne_bytes());
        if ip.is_loopback() || ip.is_link_local() || ip.is_unspecified() || !seen.insert(ip) {
            continue;
        }
        let mask_u32 = u32::from_be_bytes(row.dwMask.to_ne_bytes());
        let broadcast = if mask_u32 != 0 && mask_u32 != u32::MAX {
            Some(Ipv4Addr::from(u32::from(ip) | !mask_u32).to_string())
        } else {
            None
        };
        out.push(NetInterface {
            name: format!("网卡 {}", ip),
            description: String::new(),
            ip: ip.to_string(),
            netmask: Ipv4Addr::from(mask_u32).to_string(),
            prefix_len: mask_to_prefix(mask_u32),
            broadcast,
            is_virtual: false,
        });
    }
    out
}

fn default_outbound_ipv4() -> Option<Ipv4Addr> {
    let sock = StdUdpSocket::bind("0.0.0.0:0").ok()?;
    sock.connect("1.1.1.1:80").ok()?;
    match sock.local_addr().ok()? {
        SocketAddr::V4(v4) if !v4.ip().is_loopback() && !v4.ip().is_unspecified() => Some(*v4.ip()),
        _ => None,
    }
}

#[cfg(unix)]
fn list_interfaces_unix() -> Vec<NetInterface> {
    use std::ffi::CStr;

    let mut addrs: *mut libc::ifaddrs = std::ptr::null_mut();
    if unsafe { libc::getifaddrs(&mut addrs) } != 0 || addrs.is_null() {
        return Vec::new();
    }

    let mut seen = HashSet::new();
    let mut out = Vec::new();
    let mut cur = addrs;
    while !cur.is_null() {
        let ifa = unsafe { &*cur };
        cur = ifa.ifa_next;

        if ifa.ifa_addr.is_null() || ifa.ifa_name.is_null() {
            continue;
        }
        let flags = ifa.ifa_flags as i32;
        if (flags & libc::IFF_UP) == 0 || (flags & libc::IFF_LOOPBACK) != 0 {
            continue;
        }
        let family = unsafe { (*ifa.ifa_addr).sa_family as i32 };
        if family != libc::AF_INET {
            continue;
        }

        let name = unsafe { CStr::from_ptr(ifa.ifa_name) }
            .to_string_lossy()
            .trim()
            .to_string();
        let sin = unsafe { &*(ifa.ifa_addr.cast::<libc::sockaddr_in>()) };
        let ip = Ipv4Addr::from(sin.sin_addr.s_addr.to_ne_bytes());
        if ip.is_loopback() || ip.is_link_local() || ip.is_unspecified() || !seen.insert(ip) {
            continue;
        }

        let mask_u32 = if !ifa.ifa_netmask.is_null() {
            let msin = unsafe { &*(ifa.ifa_netmask.cast::<libc::sockaddr_in>()) };
            u32::from_be_bytes(msin.sin_addr.s_addr.to_ne_bytes())
        } else {
            0xFFFF_FF00
        };
        let broadcast = if mask_u32 != 0 && mask_u32 != u32::MAX {
            Some(Ipv4Addr::from(u32::from(ip) | !mask_u32).to_string())
        } else {
            None
        };
        let is_virtual = looks_virtual(&name, "");
        out.push(NetInterface {
            name: if name.is_empty() { ip.to_string() } else { name },
            description: String::new(),
            ip: ip.to_string(),
            netmask: Ipv4Addr::from(mask_u32).to_string(),
            prefix_len: mask_to_prefix(mask_u32),
            broadcast,
            is_virtual,
        });
    }

    unsafe { libc::freeifaddrs(addrs) };
    out
}

pub fn list_interfaces() -> Vec<NetInterface> {
    #[cfg(windows)]
    let mut list = {
        let mut a = list_interfaces_adapters();
        if a.is_empty() {
            a = list_interfaces_fallback();
        }
        a
    };

    #[cfg(unix)]
    let mut list = list_interfaces_unix();

    #[cfg(not(any(windows, unix)))]
    let mut list = Vec::new();

    let outbound = default_outbound_ipv4().map(|ip| ip.to_string());
    list.sort_by(|a, b| {
        let a_virt = a.is_virtual || ipv4_priority(&a.ip) == 0;
        let b_virt = b.is_virtual || ipv4_priority(&b.ip) == 0;
        let a_out = outbound.as_deref() == Some(a.ip.as_str()) && !a_virt;
        let b_out = outbound.as_deref() == Some(b.ip.as_str()) && !b_virt;
        a_virt
            .cmp(&b_virt)
            .then_with(|| b_out.cmp(&a_out))
            .then_with(|| ipv4_priority(&b.ip).cmp(&ipv4_priority(&a.ip)))
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
            .then_with(|| a.ip.cmp(&b.ip))
    });
    list
}

pub fn list_active_interfaces_for(selected_nic: Option<&str>) -> Vec<NetInterface> {
    let all = list_interfaces();
    match selected_nic.map(str::trim).filter(|s| !s.is_empty()) {
        Some(sel) => all.into_iter().filter(|i| i.ip == sel).collect(),
        None => all,
    }
}

pub fn advertised_ips_for(selected_nic: Option<&str>) -> Vec<String> {
    list_active_interfaces_for(selected_nic)
        .into_iter()
        .map(|i| i.ip)
        .collect()
}

pub fn find_matching_local_ip(target: Ipv4Addr, selected_nic: Option<&str>) -> Option<Ipv4Addr> {
    if target.is_loopback() {
        return Some(Ipv4Addr::LOCALHOST);
    }
    let ifaces = list_active_interfaces_for(selected_nic);
    if let Some(m) = ifaces.iter().find(|i| same_subnet(target, i)) {
        if let Ok(ip) = m.ip.parse::<Ipv4Addr>() {
            return Some(ip);
        }
    }
    if let Some(sel) = selected_nic.and_then(|s| s.parse::<Ipv4Addr>().ok()) {
        return Some(sel);
    }
    None
}

fn make_announce(state: &AppState) -> Vec<u8> {
    let selected = state.selected_nic();
    let pkt = DiscoveryPacket::Announce {
        magic: MAGIC.to_string(),
        version: PROTOCOL_VERSION,
        id: state.id.clone(),
        name: state.name(),
        os: state.os.clone(),
        tcp_port: state.tcp_port,
        ips: advertised_ips_for(selected.as_deref()),
    };
    serde_json::to_vec(&pkt).unwrap_or_default()
}

fn make_bye(state: &AppState) -> Vec<u8> {
    let pkt = DiscoveryPacket::Bye {
        magic: MAGIC.to_string(),
        id: state.id.clone(),
    };
    serde_json::to_vec(&pkt).unwrap_or_default()
}

#[cfg(windows)]
fn disable_udp_connreset(sock: &Socket) {
    use std::os::windows::io::AsRawSocket;
    use windows_sys::Win32::Networking::WinSock::{WSAIoctl, SIO_UDP_CONNRESET};

    let mut new_behavior: u32 = 0; // FALSE
    let mut bytes_returned: u32 = 0;
    unsafe {
        let _ = WSAIoctl(
            sock.as_raw_socket() as usize,
            SIO_UDP_CONNRESET,
            (&mut new_behavior as *mut u32).cast(),
            std::mem::size_of::<u32>() as u32,
            std::ptr::null_mut(),
            0,
            &mut bytes_returned,
            std::ptr::null_mut(),
            None,
        );
    }
}

#[cfg(not(windows))]
fn disable_udp_connreset(_sock: &Socket) {}

pub fn bind_discovery_receiver(
    port: u16,
    multicast_addr: Ipv4Addr,
    selected_nic: Option<&str>,
) -> io::Result<UdpSocket> {
    let sock = Socket::new(Domain::IPV4, Type::DGRAM, Some(Protocol::UDP))?;
    sock.set_reuse_address(true)?;
    #[cfg(all(unix, not(target_os = "solaris"), not(target_os = "illumos")))]
    {
        let _ = sock.set_reuse_port(true);
    }
    sock.set_broadcast(true)?;
    disable_udp_connreset(&sock);
    sock.bind(&SocketAddrV4::new(Ipv4Addr::UNSPECIFIED, port).into())?;
    let _ = sock.set_multicast_loop_v4(true);

    let _ = sock.join_multicast_v4(&multicast_addr, &Ipv4Addr::LOCALHOST);
    let active_ifaces = list_active_interfaces_for(selected_nic);
    if active_ifaces.is_empty() && selected_nic.is_none() {
        let _ = sock.join_multicast_v4(&multicast_addr, &Ipv4Addr::UNSPECIFIED);
    }
    for iface in active_ifaces {
        if let Ok(ip) = iface.ip.parse::<Ipv4Addr>() {
            let _ = sock.join_multicast_v4(&multicast_addr, &ip);
        }
    }

    sock.set_nonblocking(true)?;
    let std_sock: StdUdpSocket = sock.into();
    UdpSocket::from_std(std_sock)
}

fn send_on_interface(ip: Ipv4Addr, bcast: Option<Ipv4Addr>, payload: &[u8], cfg: &DiscoveryConfig) {
    let Ok(raw) = Socket::new(Domain::IPV4, Type::DGRAM, Some(Protocol::UDP)) else {
        return;
    };
    if raw.bind(&SocketAddrV4::new(ip, 0).into()).is_err() {
        return;
    }
    let _ = raw.set_multicast_if_v4(&ip);
    let _ = raw.set_multicast_loop_v4(true);
    let _ = raw.set_multicast_ttl_v4(2);
    let _ = raw.set_broadcast(true);
    let sock: StdUdpSocket = raw.into();

    let mcast_target = SocketAddrV4::new(cfg.multicast_addr, cfg.port);
    let _ = sock.send_to(payload, mcast_target);

    if cfg.enable_broadcast {
        if let Some(bc) = bcast {
            if bc != ip {
                let _ = sock.send_to(payload, SocketAddrV4::new(bc, cfg.port));
            }
        }
        // Also send limited broadcast on each bound NIC so devices on routers
        // filtering multicast or directed broadcast can still discover us.
        let _ = sock.send_to(payload, SocketAddrV4::new(Ipv4Addr::BROADCAST, cfg.port));
    }
}

fn send_unicast_announce_sync(
    target_ip: Ipv4Addr,
    discovery_port: u16,
    selected_nic: Option<&str>,
    payload: &[u8],
) {
    if payload.is_empty() || discovery_port == 0 {
        return;
    }
    let bind_ip = find_matching_local_ip(target_ip, selected_nic).unwrap_or(Ipv4Addr::UNSPECIFIED);
    let Ok(sock) = StdUdpSocket::bind(SocketAddrV4::new(bind_ip, 0)) else {
        return;
    };
    let _ = sock.send_to(payload, SocketAddrV4::new(target_ip, discovery_port));
}

pub fn broadcast_packet_sync(
    payload: &[u8],
    cfg: &DiscoveryConfig,
    selected_nic: Option<&str>,
) {
    if payload.is_empty() {
        return;
    }

    let pinned = selected_nic.map(str::trim).filter(|s| !s.is_empty());

    // Loopback multicast keeps same-machine multi-instance discovery working even offline or pinned.
    send_on_interface(Ipv4Addr::LOCALHOST, None, payload, cfg);

    if pinned.is_none() {
        if let Ok(sock) = StdUdpSocket::bind("0.0.0.0:0") {
            let _ = sock.set_multicast_loop_v4(true);
            let _ = sock.set_multicast_ttl_v4(2);
            let _ = sock.set_broadcast(true);
            let _ = sock.send_to(payload, SocketAddrV4::new(cfg.multicast_addr, cfg.port));
            if cfg.enable_broadcast {
                let _ = sock.send_to(payload, SocketAddrV4::new(Ipv4Addr::BROADCAST, cfg.port));
            }
        }
    }

    // Explicitly send on each active (or pinned) IPv4 NIC so Windows doesn't route only to a VPN/virtual adapter.
    for iface in list_active_interfaces_for(pinned) {
        if let Ok(ip) = iface.ip.parse::<Ipv4Addr>() {
            let bcast = iface
                .broadcast
                .as_deref()
                .and_then(|s| s.parse::<Ipv4Addr>().ok());
            send_on_interface(ip, bcast, payload, cfg);
        }
    }
}

pub fn send_bye_sync(state: &AppState, cfg: &DiscoveryConfig) {
    let payload = make_bye(state);
    let selected = state.selected_nic();
    broadcast_packet_sync(&payload, cfg, selected.as_deref());
}

fn packet_matches_pinned_nic(
    src_ip: Ipv4Addr,
    advertised_ips: &[String],
    selected_nic: &str,
) -> bool {
    if src_ip.is_loopback() {
        return true;
    }
    let active = list_active_interfaces_for(Some(selected_nic));
    let Some(iface) = active.first() else {
        return false;
    };
    if same_subnet(src_ip, iface) {
        return true;
    }
    advertised_ips
        .iter()
        .filter_map(|s| s.parse::<Ipv4Addr>().ok())
        .any(|ip| same_subnet(ip, iface))
}

pub fn spawn_discovery(state: Arc<AppState>, cfg: DiscoveryConfig) {
    // Receive + rebind loop (rebinds cleanly whenever the user switches NIC)
    {
        let state = state.clone();
        let cfg = cfg.clone();
        tokio::spawn(async move {
            let mut buf = [0u8; 4096];
            loop {
                if state.is_stopped() {
                    break;
                }
                let selected = state.selected_nic();
                let recv_sock = match bind_discovery_receiver(
                    cfg.port,
                    cfg.multicast_addr,
                    selected.as_deref(),
                ) {
                    Ok(s) => s,
                    Err(e) => {
                        eprintln!("UDP 发现端口 {} 绑定失败: {e}", cfg.port);
                        tokio::select! {
                            _ = tokio::time::sleep(Duration::from_secs(2)) => continue,
                            _ = state.rebind_notify.notified() => continue,
                        }
                    }
                };

                let mut last_iface_ips: Vec<String> = list_active_interfaces_for(selected.as_deref())
                    .into_iter()
                    .map(|i| i.ip)
                    .collect();
                let mut rejoin_tick = tokio::time::interval(Duration::from_secs(10));
                rejoin_tick.tick().await; // skip immediate first tick

                loop {
                    if state.is_stopped() {
                        return;
                    }
                    let (n, src) = tokio::select! {
                        _ = state.rebind_notify.notified() => {
                            // Drop old socket and rebind with updated multicast memberships.
                            break;
                        }
                        _ = rejoin_tick.tick() => {
                            let cur_sel = state.selected_nic();
                            let cur_ifaces = list_active_interfaces_for(cur_sel.as_deref());
                            let cur_ips: Vec<String> = cur_ifaces.iter().map(|i| i.ip.clone()).collect();
                            if cur_ips != last_iface_ips {
                                last_iface_ips = cur_ips;
                                state.announce_notify.notify_one();
                                break;
                            }
                            for iface in cur_ifaces {
                                if let Ok(ip) = iface.ip.parse::<Ipv4Addr>() {
                                    let _ = recv_sock.join_multicast_v4(cfg.multicast_addr, ip);
                                }
                            }
                            continue;
                        }
                        res = recv_sock.recv_from(&mut buf) => match res {
                            Ok(v) => v,
                            Err(_) => {
                                tokio::time::sleep(Duration::from_millis(50)).await;
                                continue;
                            }
                        }
                    };

                    let Ok(pkt) = serde_json::from_slice::<DiscoveryPacket>(&buf[..n]) else {
                        continue;
                    };
                    match pkt {
                        DiscoveryPacket::Announce {
                            magic,
                            version,
                            id,
                            name,
                            os,
                            tcp_port,
                            ips,
                        } => {
                            if magic != MAGIC || version != PROTOCOL_VERSION || id == state.id {
                                continue;
                            }
                            let SocketAddr::V4(src_v4) = src else {
                                continue;
                            };
                            let src_ip = *src_v4.ip();
                            let cur_sel = state.selected_nic();
                            if let Some(ref sel) = cur_sel {
                                if !packet_matches_pinned_nic(src_ip, &ips, sel) {
                                    continue;
                                }
                            }

                            let (is_new, _) = state.upsert_peer(
                                id.clone(),
                                name,
                                os,
                                src_ip.to_string(),
                                ips,
                                tcp_port,
                                false,
                                false,
                            );
                            if is_new {
                                // 1. Reply directly to the peer's discovery port (45454), NOT its
                                //    ephemeral sender port, using the matching local subnet NIC.
                                let reply = make_announce(&state);
                                let disc_port = cfg.port;
                                let sel_clone = cur_sel.clone();
                                tokio::task::spawn_blocking(move || {
                                    send_unicast_announce_sync(
                                        src_ip,
                                        disc_port,
                                        sel_clone.as_deref(),
                                        &reply,
                                    );
                                });
                                // 2. Perform a 1-RTT TCP Hello to verify a working IP immediately
                                //    and register ourselves even if UDP works only one way.
                                let st = state.clone();
                                tokio::spawn(async move {
                                    transfer::introduce_to_peer(st, id).await;
                                });
                            }
                        }
                        DiscoveryPacket::Bye { magic, id } => {
                            if magic == MAGIC && id != state.id {
                                state.remove_peer(&id);
                            }
                        }
                    }
                }
            }
        });
    }

    // Announce loop
    {
        let state = state.clone();
        let cfg = cfg.clone();
        tokio::spawn(async move {
            let mut tick = tokio::time::interval(cfg.announce_interval);
            loop {
                let burst = tokio::select! {
                    _ = tick.tick() => false,
                    _ = state.announce_notify.notified() => true,
                };
                if state.is_stopped() {
                    break;
                }
                let payload = make_announce(&state);
                let cfg_clone = cfg.clone();
                let selected = state.selected_nic();
                let _ = tokio::task::spawn_blocking(move || {
                    broadcast_packet_sync(&payload, &cfg_clone, selected.as_deref());
                })
                .await;
                if burst && !state.is_stopped() {
                    tokio::time::sleep(Duration::from_millis(350)).await;
                    if state.is_stopped() {
                        break;
                    }
                    let payload = make_announce(&state);
                    let cfg_clone = cfg.clone();
                    let selected = state.selected_nic();
                    let _ = tokio::task::spawn_blocking(move || {
                        broadcast_packet_sync(&payload, &cfg_clone, selected.as_deref());
                    })
                    .await;
                }
            }
        });
    }

    // Prune stale peers loop
    {
        let ttl = cfg.peer_ttl;
        tokio::spawn(async move {
            let mut tick = tokio::time::interval(Duration::from_secs(2));
            loop {
                tick.tick().await;
                if state.is_stopped() {
                    break;
                }
                state.prune_stale_peers(ttl);
            }
        });
    }
}
