use crate::protocol::{DiscoveryPacket, MAGIC, MULTICAST_ADDR, PROTOCOL_VERSION};
use crate::state::{ipv4_priority, AppState};
use crate::transfer;
use serde::{Deserialize, Serialize};
use socket2::{Domain, Protocol, Socket, Type};
use std::collections::{HashMap, HashSet};
use std::io;
use std::net::{Ipv4Addr, SocketAddr, SocketAddrV4, UdpSocket as StdUdpSocket};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, RwLock};
use std::time::{Duration, Instant};
use tokio::net::UdpSocket;
use tokio::sync::Semaphore;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct NetInterface {
    pub name: String,
    pub description: String,
    pub ip: String,
    pub netmask: String,
    pub prefix_len: u8,
    pub broadcast: Option<String>,
    pub is_virtual: bool,
    #[serde(default)]
    pub is_vpn: bool,
    #[serde(default)]
    pub routes: Vec<String>,
}

#[derive(Debug, Clone)]
pub struct DiscoveryConfig {
    pub port: u16,
    pub multicast_addr: Ipv4Addr,
    pub enable_broadcast: bool,
    pub enable_vpn_scan: bool,
    pub tcp_probe_port: u16,
    pub announce_interval: Duration,
    pub peer_ttl: Duration,
}

impl DiscoveryConfig {
    pub fn with_port(port: u16) -> Self {
        Self {
            port,
            multicast_addr: MULTICAST_ADDR,
            enable_broadcast: true,
            enable_vpn_scan: true,
            tcp_probe_port: crate::protocol::DEFAULT_TCP_PORT,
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

pub fn parse_cidr(cidr: &str) -> Option<(Ipv4Addr, u8)> {
    let (ip_s, plen_s) = cidr.trim().split_once('/')?;
    let ip = ip_s.trim().parse::<Ipv4Addr>().ok()?;
    let plen = plen_s.trim().parse::<u8>().ok()?;
    if plen > 32 {
        return None;
    }
    Some((ip, plen))
}

fn is_proxy_fake_ip(ip: Ipv4Addr) -> bool {
    let o = ip.octets();
    ip.is_link_local() || (o[0] == 198 && (o[1] == 18 || o[1] == 19))
}

pub fn looks_vpn_tunnel(name: &str, desc: &str, ip: Ipv4Addr, is_p2p: bool) -> bool {
    if ip.is_loopback() || ip.is_unspecified() || is_proxy_fake_ip(ip) {
        return false;
    }
    let lower_name = name.to_ascii_lowercase();
    let combined = format!("{name} {desc}").to_ascii_lowercase();
    const EXCLUDE_KEYWORDS: &[&str] = &[
        "clash",
        "mihomo",
        "sing-box",
        "singbox",
        "v2ray",
        "xray",
        "nekobox",
        "flclash",
        "shadowsocks",
        "hysteria",
        "tuic",
        "teredo",
        "isatap",
        "6to4",
        "bluetooth",
        "vmware",
        "vmnet",
        "virtualbox",
        "vbox",
        "hyper-v",
        "vethernet",
        "wsl",
        "docker",
        "veth",
        "virbr",
        "br-",
        "podman",
        "cni",
        "flannel",
        "waydroid",
        "loopback",
        "rmnet",
        "ccmni",
    ];
    if EXCLUDE_KEYWORDS.iter().any(|k| combined.contains(k)) {
        return false;
    }
    if is_p2p {
        return true;
    }
    const VPN_PREFIXES: &[&str] = &[
        "wg", "tun", "utun", "tap", "zt", "tailscale", "ts", "easytier", "ppp", "vpn",
    ];
    if VPN_PREFIXES.iter().any(|p| lower_name.starts_with(p)) {
        return true;
    }
    const VPN_KEYWORDS: &[&str] = &[
        "wireguard",
        "wireguard tunnel",
        "wintun",
        "zerotier",
        "tailscale",
        "openvpn",
        "tap-windows",
        "easytier",
        "radmin",
        "hamachi",
        "nebula",
        "tinc",
        "n2n",
        "softether",
        "vpn",
        "l2tp",
        "ipsec",
        "sstp",
        "ikev2",
    ];
    VPN_KEYWORDS.iter().any(|k| combined.contains(k))
}

pub fn same_subnet(addr: Ipv4Addr, iface: &NetInterface) -> bool {
    if let Ok(iface_ip) = iface.ip.parse::<Ipv4Addr>() {
        if iface.prefix_len > 0 && iface.prefix_len < 32 {
            let mask = prefix_to_mask(iface.prefix_len);
            if (u32::from(addr) & mask) == (u32::from(iface_ip) & mask) {
                return true;
            }
        } else if iface.prefix_len == 32 && iface.is_vpn {
            let mask = prefix_to_mask(24);
            if (u32::from(addr) & mask) == (u32::from(iface_ip) & mask) {
                return true;
            }
        } else if iface.prefix_len == 32 && addr == iface_ip {
            return true;
        }
    }
    for cidr in &iface.routes {
        if let Some((net, plen)) = parse_cidr(cidr) {
            if plen > 0 {
                let mask = prefix_to_mask(plen);
                if (u32::from(addr) & mask) == (u32::from(net) & mask) {
                    return true;
                }
            }
        }
    }
    false
}

fn expand_prefix(
    base: Ipv4Addr,
    prefix_len: u8,
    out: &mut Vec<Ipv4Addr>,
    seen: &mut HashSet<Ipv4Addr>,
    local_ips: &HashSet<Ipv4Addr>,
    cap: usize,
) {
    if out.len() >= cap {
        return;
    }
    if prefix_len == 32 {
        if !local_ips.contains(&base)
            && !base.is_loopback()
            && !base.is_unspecified()
            && !base.is_multicast()
            && !base.is_broadcast()
            && !is_proxy_fake_ip(base)
            && seen.insert(base)
        {
            out.push(base);
        }
        return;
    }
    if !(24..=30).contains(&prefix_len) {
        return;
    }
    let mask = prefix_to_mask(prefix_len);
    let net = u32::from(base) & mask;
    let bcast = net | !mask;
    if bcast <= net + 1 {
        return;
    }
    for host in (net + 1)..bcast {
        if out.len() >= cap {
            break;
        }
        let ip = Ipv4Addr::from(host);
        if local_ips.contains(&ip) || is_proxy_fake_ip(ip) {
            continue;
        }
        if seen.insert(ip) {
            out.push(ip);
        }
    }
}

pub fn vpn_probe_targets(iface: &NetInterface, local_ips: &HashSet<Ipv4Addr>) -> Vec<Ipv4Addr> {
    if !iface.is_vpn {
        return Vec::new();
    }
    const CAP: usize = 512;
    let mut out = Vec::new();
    let mut seen = HashSet::new();
    if let Ok(iface_ip) = iface.ip.parse::<Ipv4Addr>() {
        if (24..=30).contains(&iface.prefix_len) {
            expand_prefix(iface_ip, iface.prefix_len, &mut out, &mut seen, local_ips, CAP);
        } else if iface.prefix_len == 32 || (iface.prefix_len > 0 && iface.prefix_len < 24) {
            expand_prefix(iface_ip, 24, &mut out, &mut seen, local_ips, CAP);
        }
    }
    for cidr in &iface.routes {
        if out.len() >= CAP {
            break;
        }
        if let Some((net, plen)) = parse_cidr(cidr) {
            if plen == 32 || (24..=30).contains(&plen) {
                expand_prefix(net, plen, &mut out, &mut seen, local_ips, CAP);
            }
        }
    }
    out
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
        || lower_name.starts_with("utun")
        || lower_name.starts_with("tap")
        || lower_name.starts_with("wg")
        || lower_name.starts_with("zt")
        || lower_name.starts_with("tailscale")
        || lower_name.starts_with("easytier")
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
        "easytier",
        "nebula",
        "softether",
        "n2n",
        "tinc",
        "clash",
        "mihomo",
        "sing-box",
        "singbox",
        "v2ray",
        "xray",
        "nekobox",
        "flclash",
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
fn list_routes_by_ifindex() -> HashMap<u32, Vec<String>> {
    use windows_sys::Win32::Foundation::{ERROR_INSUFFICIENT_BUFFER, NO_ERROR};
    use windows_sys::Win32::NetworkManagement::IpHelper::{GetIpForwardTable, MIB_IPFORWARDTABLE};

    let mut size: u32 = 0;
    let first = unsafe { GetIpForwardTable(std::ptr::null_mut(), &mut size, 0) };
    if first != ERROR_INSUFFICIENT_BUFFER || size == 0 {
        return HashMap::new();
    }

    let mut buf = vec![0u32; (size as usize).div_ceil(4) + 16];
    let mut actual_size = (buf.len() * 4) as u32;
    let rc = unsafe {
        GetIpForwardTable(
            buf.as_mut_ptr().cast::<MIB_IPFORWARDTABLE>(),
            &mut actual_size,
            0,
        )
    };
    if rc != NO_ERROR {
        return HashMap::new();
    }

    let table = unsafe { &*(buf.as_ptr().cast::<MIB_IPFORWARDTABLE>()) };
    let rows =
        unsafe { std::slice::from_raw_parts(table.table.as_ptr(), table.dwNumEntries as usize) };

    let mut map: HashMap<u32, Vec<String>> = HashMap::new();
    for row in rows {
        // MIB_IPROUTE_TYPE_INVALID == 2
        if unsafe { row.Anonymous1.dwForwardType } == 2 {
            continue;
        }
        let dest = Ipv4Addr::from(row.dwForwardDest.to_ne_bytes());
        let mask_u32 = u32::from_be_bytes(row.dwForwardMask.to_ne_bytes());
        if mask_u32 == 0 {
            continue;
        }
        let prefix = mask_to_prefix(mask_u32);
        if prefix_to_mask(prefix) != mask_u32 {
            continue;
        }
        if dest.is_loopback()
            || dest.is_multicast()
            || dest.is_broadcast()
            || dest.is_link_local()
            || dest.is_unspecified()
            || is_proxy_fake_ip(dest)
        {
            continue;
        }
        let net = Ipv4Addr::from(u32::from(dest) & mask_u32);
        map.entry(row.dwForwardIfIndex)
            .or_default()
            .push(format!("{net}/{prefix}"));
    }
    map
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

    let routes_map = list_routes_by_ifindex();
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    let mut cur = buf.as_ptr().cast::<IP_ADAPTER_ADDRESSES_LH>();
    while !cur.is_null() {
        let adapter = unsafe { &*cur };
        if adapter.OperStatus == IfOperStatusUp && adapter.IfType != IF_TYPE_SOFTWARE_LOOPBACK {
            let name = unsafe { pwstr_to_string(adapter.FriendlyName) };
            let desc = unsafe { pwstr_to_string(adapter.Description) };
            let if_index = unsafe { adapter.Anonymous1.Anonymous.IfIndex };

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
                            let is_vpn = looks_vpn_tunnel(&name, &desc, ip, false);
                            let is_virtual = is_vpn || looks_virtual(&name, &desc);
                            let routes = if is_vpn {
                                let self_host = format!("{ip}/32");
                                let bcast_host = broadcast.as_deref().map(|b| format!("{b}/32"));
                                let mut rs: Vec<String> = routes_map
                                    .get(&if_index)
                                    .into_iter()
                                    .flatten()
                                    .filter(|r| {
                                        r.as_str() != self_host.as_str()
                                            && bcast_host.as_deref() != Some(r.as_str())
                                    })
                                    .cloned()
                                    .collect();
                                rs.sort();
                                rs.dedup();
                                rs
                            } else {
                                Vec::new()
                            };
                            out.push(NetInterface {
                                name: label,
                                description: desc.clone(),
                                ip: ip.to_string(),
                                netmask: Ipv4Addr::from(mask_u32).to_string(),
                                prefix_len,
                                broadcast,
                                is_virtual,
                                is_vpn,
                                routes,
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
            is_vpn: false,
            routes: Vec::new(),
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
fn list_routes_by_ifname_linux() -> HashMap<String, Vec<String>> {
    let Ok(content) = std::fs::read_to_string("/proc/net/route") else {
        return HashMap::new();
    };
    let mut map: HashMap<String, Vec<String>> = HashMap::new();
    for line in content.lines().skip(1) {
        let cols: Vec<&str> = line.split_whitespace().collect();
        if cols.len() < 8 {
            continue;
        }
        let Ok(flags) = u32::from_str_radix(cols[3], 16) else {
            continue;
        };
        if (flags & 0x1) == 0 {
            continue;
        }
        let (Ok(dest_raw), Ok(mask_raw)) = (
            u32::from_str_radix(cols[1], 16),
            u32::from_str_radix(cols[7], 16),
        ) else {
            continue;
        };
        let mask_u32 = u32::from_be_bytes(mask_raw.to_ne_bytes());
        if mask_u32 == 0 {
            continue;
        }
        let prefix = mask_to_prefix(mask_u32);
        if prefix_to_mask(prefix) != mask_u32 {
            continue;
        }
        let dest = Ipv4Addr::from(dest_raw.to_ne_bytes());
        if dest.is_loopback()
            || dest.is_multicast()
            || dest.is_broadcast()
            || dest.is_link_local()
            || dest.is_unspecified()
            || is_proxy_fake_ip(dest)
        {
            continue;
        }
        let net = Ipv4Addr::from(u32::from(dest) & mask_u32);
        map.entry(cols[0].to_string())
            .or_default()
            .push(format!("{net}/{prefix}"));
    }
    map
}

#[cfg(unix)]
fn list_interfaces_unix() -> Vec<NetInterface> {
    use std::ffi::CStr;

    let mut addrs: *mut libc::ifaddrs = std::ptr::null_mut();
    if unsafe { libc::getifaddrs(&mut addrs) } != 0 || addrs.is_null() {
        return Vec::new();
    }

    let routes_map = list_routes_by_ifname_linux();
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
        let is_p2p = (flags & libc::IFF_POINTOPOINT) != 0;
        let is_vpn = looks_vpn_tunnel(&name, "", ip, is_p2p);
        let is_virtual = is_vpn || looks_virtual(&name, "");
        let routes = if is_vpn {
            let self_host = format!("{ip}/32");
            let bcast_host = broadcast.as_deref().map(|b| format!("{b}/32"));
            let mut rs: Vec<String> = routes_map
                .get(&name)
                .into_iter()
                .flatten()
                .filter(|r| {
                    r.as_str() != self_host.as_str()
                        && bcast_host.as_deref() != Some(r.as_str())
                })
                .cloned()
                .collect();
            rs.sort();
            rs.dedup();
            rs
        } else {
            Vec::new()
        };
        out.push(NetInterface {
            name: if name.is_empty() { ip.to_string() } else { name },
            description: String::new(),
            ip: ip.to_string(),
            netmask: Ipv4Addr::from(mask_u32).to_string(),
            prefix_len: mask_to_prefix(mask_u32),
            broadcast,
            is_virtual,
            is_vpn,
            routes,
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
        let tier = |i: &NetInterface| -> u8 {
            let prio = ipv4_priority(&i.ip);
            if !i.is_virtual && prio > 0 {
                0
            } else if i.is_vpn && prio > 0 {
                1
            } else {
                2
            }
        };
        let a_tier = tier(a);
        let b_tier = tier(b);
        let a_out = outbound.as_deref() == Some(a.ip.as_str()) && a_tier == 0;
        let b_out = outbound.as_deref() == Some(b.ip.as_str()) && b_tier == 0;
        a_tier
            .cmp(&b_tier)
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
    for peer in state.list_peers() {
        if let Ok(ip) = peer.ip.parse::<Ipv4Addr>() {
            send_unicast_announce_sync(ip, cfg.port, selected.as_deref(), &payload);
        }
    }
}

pub(crate) fn packet_matches_pinned_nic(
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

struct ScanGuard(Arc<AtomicBool>);
impl Drop for ScanGuard {
    fn drop(&mut self) {
        self.0.store(false, Ordering::SeqCst);
    }
}

pub fn spawn_discovery(state: Arc<AppState>, cfg: DiscoveryConfig) {
    let active_recv_sock: Arc<RwLock<Option<Arc<UdpSocket>>>> = Arc::new(RwLock::new(None));
    let vpn_tcp_scanning = Arc::new(AtomicBool::new(false));

    // Receive + rebind loop (rebinds cleanly whenever the user switches NIC)
    {
        let state = state.clone();
        let cfg = cfg.clone();
        let active_recv_sock = active_recv_sock.clone();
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
                    Ok(s) => Arc::new(s),
                    Err(e) => {
                        eprintln!("UDP 发现端口 {} 绑定失败: {e}", cfg.port);
                        tokio::select! {
                            _ = tokio::time::sleep(Duration::from_secs(2)) => continue,
                            _ = state.rebind_notify.notified() => continue,
                        }
                    }
                };
                *active_recv_sock.write().unwrap() = Some(recv_sock.clone());

                let mut last_iface_ips: Vec<String> = list_active_interfaces_for(selected.as_deref())
                    .into_iter()
                    .map(|i| i.ip)
                    .collect();
                let mut rejoin_tick = tokio::time::interval(Duration::from_secs(10));
                rejoin_tick.tick().await; // skip immediate first tick

                loop {
                    if state.is_stopped() {
                        *active_recv_sock.write().unwrap() = None;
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
                                // 1. Reply directly from the bound discovery socket (port 45454)
                                //    to keep Windows Public WireGuard firewall pinholes open.
                                let reply = make_announce(&state);
                                let disc_port = cfg.port;
                                let rs = recv_sock.clone();
                                tokio::spawn(async move {
                                    let _ = rs.send_to(&reply, SocketAddr::V4(src_v4)).await;
                                    if src_v4.port() != disc_port {
                                        let _ = rs
                                            .send_to(&reply, SocketAddrV4::new(src_ip, disc_port))
                                            .await;
                                    }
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
                *active_recv_sock.write().unwrap() = None;
            }
        });
    }

    // Announce + unicast keepalive + VPN/WireGuard active sweep loop
    {
        let state = state.clone();
        let cfg = cfg.clone();
        let active_recv_sock = active_recv_sock.clone();
        let vpn_tcp_scanning = vpn_tcp_scanning.clone();
        tokio::spawn(async move {
            let mut tick = tokio::time::interval(cfg.announce_interval);
            let mut last_vpn_udp_scan: Option<Instant> = None;
            let mut last_vpn_tcp_scan: Option<Instant> = None;

            loop {
                let burst = tokio::select! {
                    _ = tick.tick() => false,
                    _ = state.announce_notify.notified() => true,
                };
                if state.is_stopped() {
                    break;
                }

                let run_announce = |burst_flag: bool,
                                    last_udp: &mut Option<Instant>,
                                    last_tcp: &mut Option<Instant>| {
                    let state = state.clone();
                    let cfg = cfg.clone();
                    let active_recv_sock = active_recv_sock.clone();
                    let vpn_tcp_scanning = vpn_tcp_scanning.clone();
                    let do_udp_scan = burst_flag
                        || last_udp
                            .map(|t| t.elapsed() >= Duration::from_secs(10))
                            .unwrap_or(true);
                    let do_tcp_scan = burst_flag
                        || last_tcp
                            .map(|t| t.elapsed() >= Duration::from_secs(30))
                            .unwrap_or(true);
                    if do_udp_scan {
                        *last_udp = Some(Instant::now());
                    }
                    if do_tcp_scan {
                        *last_tcp = Some(Instant::now());
                    }
                    async move {
                        let payload = make_announce(&state);
                        let selected = state.selected_nic();
                        let cfg_clone = cfg.clone();
                        let sel_clone = selected.clone();
                        let payload_bc = payload.clone();
                        let _ = tokio::task::spawn_blocking(move || {
                            broadcast_packet_sync(&payload_bc, &cfg_clone, sel_clone.as_deref());
                        })
                        .await;

                        if state.is_stopped() {
                            return;
                        }

                        // 1. Unicast announce keepalive to known peers directly from recv_sock (45454)
                        let recv_opt = active_recv_sock.read().unwrap().clone();
                        let known_peers = state.list_peers();
                        if !known_peers.is_empty() && cfg.port != 0 {
                            let mut sent_ips = HashSet::new();
                            for peer in &known_peers {
                                for raw_ip in std::iter::once(&peer.ip)
                                    .chain(peer.ips.iter().take(2))
                                {
                                    let Ok(ip) = raw_ip.parse::<Ipv4Addr>() else {
                                        continue;
                                    };
                                    if !sent_ips.insert(ip) {
                                        continue;
                                    }
                                    if let Some(ref rs) = recv_opt {
                                        let _ = rs
                                            .send_to(&payload, SocketAddrV4::new(ip, cfg.port))
                                            .await;
                                    } else {
                                        let p_bytes = payload.clone();
                                        let sel_c = selected.clone();
                                        let disc_port = cfg.port;
                                        tokio::task::spawn_blocking(move || {
                                            send_unicast_announce_sync(
                                                ip,
                                                disc_port,
                                                sel_c.as_deref(),
                                                &p_bytes,
                                            );
                                        });
                                    }
                                }
                            }
                        }

                        // 2. 1-RTT TCP Hello keepalive for non-manual peers approaching TTL
                        //    (keeps VPN peers running older LanDrop versions online).
                        let stale_ids = state.stale_non_manual_peer_ids(cfg.peer_ttl / 2);
                        for pid in stale_ids {
                            let st = state.clone();
                            tokio::spawn(async move {
                                transfer::introduce_to_peer(st, pid).await;
                            });
                        }

                        // 3. Active unicast UDP + TCP Hello sweep on VPN / WireGuard virtual NICs
                        if cfg.enable_vpn_scan && (do_udp_scan || do_tcp_scan) {
                            let all_ifaces = list_interfaces();
                            let local_ips: HashSet<Ipv4Addr> = all_ifaces
                                .iter()
                                .filter_map(|i| i.ip.parse::<Ipv4Addr>().ok())
                                .collect();
                            let pinned = selected
                                .as_deref()
                                .map(str::trim)
                                .filter(|s| !s.is_empty());
                            let vpn_ifaces: Vec<&NetInterface> = all_ifaces
                                .iter()
                                .filter(|i| {
                                    i.is_vpn && pinned.map(|sel| i.ip == sel).unwrap_or(true)
                                })
                                .collect();

                            if !vpn_ifaces.is_empty() {
                                let mut targets = Vec::new();
                                let mut seen_t = HashSet::new();
                                for iface in vpn_ifaces {
                                    for ip in vpn_probe_targets(iface, &local_ips) {
                                        if targets.len() >= 1024 {
                                            break;
                                        }
                                        if seen_t.insert(ip) {
                                            targets.push(ip);
                                        }
                                    }
                                }

                                if do_udp_scan && cfg.port != 0 && !targets.is_empty() {
                                    if let Some(rs) = active_recv_sock.read().unwrap().clone() {
                                        let st = state.clone();
                                        let p_bytes = payload.clone();
                                        let disc_port = cfg.port;
                                        let udp_targets = targets.clone();
                                        tokio::spawn(async move {
                                            for (idx, ip) in udp_targets.into_iter().enumerate() {
                                                if st.is_stopped() {
                                                    break;
                                                }
                                                let _ = rs
                                                    .send_to(
                                                        &p_bytes,
                                                        SocketAddrV4::new(ip, disc_port),
                                                    )
                                                    .await;
                                                if (idx + 1) % 16 == 0 {
                                                    tokio::time::sleep(Duration::from_millis(2))
                                                        .await;
                                                }
                                            }
                                        });
                                    }
                                }

                                if do_tcp_scan
                                    && cfg.tcp_probe_port != 0
                                    && !targets.is_empty()
                                    && vpn_tcp_scanning
                                        .compare_exchange(
                                            false,
                                            true,
                                            Ordering::SeqCst,
                                            Ordering::SeqCst,
                                        )
                                        .is_ok()
                                {
                                    let online_ips: HashSet<Ipv4Addr> = known_peers
                                        .iter()
                                        .flat_map(|p| {
                                            std::iter::once(&p.ip).chain(p.ips.iter())
                                        })
                                        .filter_map(|s| s.parse::<Ipv4Addr>().ok())
                                        .collect();
                                    let tcp_targets: Vec<Ipv4Addr> = targets
                                        .into_iter()
                                        .filter(|ip| !online_ips.contains(ip))
                                        .collect();
                                    let bind_local = selected
                                        .as_deref()
                                        .and_then(|s| s.parse::<Ipv4Addr>().ok());
                                    let tcp_port = cfg.tcp_probe_port;
                                    let st = state.clone();
                                    let flag = vpn_tcp_scanning.clone();
                                    tokio::spawn(async move {
                                        let _guard = ScanGuard(flag);
                                        let sem = Arc::new(Semaphore::new(32));
                                        let mut handles = Vec::with_capacity(tcp_targets.len());
                                        for ip in tcp_targets {
                                            if st.is_stopped() {
                                                break;
                                            }
                                            let Ok(permit) =
                                                sem.clone().acquire_owned().await
                                            else {
                                                break;
                                            };
                                            let st_c = st.clone();
                                            handles.push(tokio::spawn(async move {
                                                let _p = permit;
                                                if !st_c.is_stopped() {
                                                    let _ = transfer::probe_peer_tcp(
                                                        st_c,
                                                        ip,
                                                        tcp_port,
                                                        bind_local,
                                                    )
                                                    .await;
                                                }
                                            }));
                                        }
                                        for h in handles {
                                            let _ = h.await;
                                        }
                                    });
                                }
                            }
                        }
                    }
                };

                run_announce(burst, &mut last_vpn_udp_scan, &mut last_vpn_tcp_scan).await;
                if burst && !state.is_stopped() {
                    tokio::time::sleep(Duration::from_millis(350)).await;
                    if state.is_stopped() {
                        break;
                    }
                    run_announce(true, &mut last_vpn_udp_scan, &mut last_vpn_tcp_scan).await;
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
