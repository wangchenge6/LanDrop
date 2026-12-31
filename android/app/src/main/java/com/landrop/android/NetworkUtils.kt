package com.landrop.android

import java.io.File
import java.net.Inet4Address
import java.net.InetAddress
import java.net.NetworkInterface
import java.util.Collections

object NetworkUtils {
    private val VIRTUAL_PREFIXES = listOf(
        "tun", "utun", "tap", "wg", "zt", "tailscale", "easytier", "ppp", "vpn",
        "docker", "br-", "veth", "virbr", "vmnet", "vboxnet", "dummy"
    )
    private val VPN_PREFIXES = listOf(
        "tun", "utun", "tap", "wg", "zt", "tailscale", "ppp", "vpn", "easytier"
    )
    private val VPN_KEYWORDS = listOf(
        "wireguard", "zerotier", "tailscale", "openvpn", "easytier", "nebula", "vpn"
    )
    private val VPN_EXCLUDE_KEYWORDS = listOf(
        "rmnet", "ccmni", "pdp", "wwan", "dummy",
        "clash", "mihomo", "sing-box", "singbox", "v2ray", "xray", "nekobox", "flclash", "shadowsocks",
        "docker", "veth", "virbr", "br-", "vmnet", "vboxnet"
    )

    fun ipv4ToInt(ip: String): Int? {
        val parts = ip.split('.')
        if (parts.size != 4) return null
        var acc = 0
        for (p in parts) {
            val n = p.toIntOrNull() ?: return null
            if (n !in 0..255) return null
            acc = (acc shl 8) or n
        }
        return acc
    }

    fun intToIpv4(value: Int): String =
        "${(value ushr 24) and 0xFF}.${(value ushr 16) and 0xFF}.${(value ushr 8) and 0xFF}.${value and 0xFF}"

    fun prefixToMask(prefixLen: Int): Int = when {
        prefixLen <= 0 -> 0
        prefixLen >= 32 -> -1
        else -> (-1) shl (32 - prefixLen)
    }

    fun maskToPrefix(mask: Int): Int = Integer.bitCount(mask)

    fun parseCidr(cidr: String): Pair<Int, Int>? {
        val idx = cidr.indexOf('/')
        if (idx <= 0 || idx >= cidr.length - 1) return null
        val ip = ipv4ToInt(cidr.substring(0, idx).trim()) ?: return null
        val plen = cidr.substring(idx + 1).trim().toIntOrNull() ?: return null
        if (plen !in 0..32) return null
        return ip to plen
    }

    fun isLoopback(ip: String): Boolean = ip.startsWith("127.")

    fun isProxyFakeIp(ip: String): Boolean {
        val v = ipv4ToInt(ip) ?: return false
        val o0 = (v ushr 24) and 0xFF
        val o1 = (v ushr 16) and 0xFF
        return (o0 == 169 && o1 == 254) || (o0 == 198 && (o1 == 18 || o1 == 19))
    }

    fun looksVpnTunnel(ifName: String, displayName: String, ip: String, isPointToPoint: Boolean): Boolean {
        val v = ipv4ToInt(ip) ?: return false
        val o0 = (v ushr 24) and 0xFF
        if (o0 == 127 || o0 == 0 || isProxyFakeIp(ip)) return false
        val lowerName = ifName.lowercase()
        val combined = "$ifName $displayName".lowercase()
        if (VPN_EXCLUDE_KEYWORDS.any { combined.contains(it) }) return false
        if (isPointToPoint) return true
        if (VPN_PREFIXES.any { lowerName.startsWith(it) }) return true
        return VPN_KEYWORDS.any { combined.contains(it) }
    }

    fun ipv4Priority(ip: String): Int {
        val v = ipv4ToInt(ip) ?: return 0
        val o0 = (v ushr 24) and 0xFF
        val o1 = (v ushr 16) and 0xFF
        return when {
            o0 == 127 -> 5
            o0 == 192 && o1 == 168 -> 4
            o0 == 10 -> 3
            o0 == 172 && o1 in 16..31 -> 2
            o0 == 100 && o1 in 64..127 -> 2
            (o0 == 169 && o1 == 254) || (o0 == 198 && (o1 == 18 || o1 == 19)) -> 0
            else -> 1
        }
    }

    fun sameSubnet(ip: String, iface: NetInterface): Boolean {
        val a = ipv4ToInt(ip) ?: return false
        val b = ipv4ToInt(iface.ip)
        if (b != null) {
            when {
                iface.prefixLen in 1..31 -> {
                    val mask = prefixToMask(iface.prefixLen)
                    if ((a and mask) == (b and mask)) return true
                }
                iface.prefixLen == 32 && iface.isVpn -> {
                    val mask = prefixToMask(24)
                    if ((a and mask) == (b and mask)) return true
                }
                iface.prefixLen == 32 && a == b -> return true
            }
        }
        for (cidr in iface.routes) {
            val (net, plen) = parseCidr(cidr) ?: continue
            if (plen > 0) {
                val mask = prefixToMask(plen)
                if ((a and mask) == (net and mask)) return true
            }
        }
        return false
    }

    private fun expandPrefix(
        base: Int,
        prefixLen: Int,
        out: MutableList<String>,
        seen: MutableSet<String>,
        localIps: Set<String>,
        cap: Int
    ) {
        if (out.size >= cap) return
        if (prefixLen == 32) {
            val s = intToIpv4(base)
            val o0 = (base ushr 24) and 0xFF
            if (o0 != 0 && o0 != 127 && o0 !in 224..239 && s != "255.255.255.255" &&
                !isProxyFakeIp(s) && !localIps.contains(s) && seen.add(s)
            ) {
                out.add(s)
            }
            return
        }
        if (prefixLen !in 24..30) return
        val mask = prefixToMask(prefixLen)
        val net = base and mask
        val bcast = net or mask.inv()
        val start = (net.toLong() and 0xFFFFFFFFL) + 1L
        val end = bcast.toLong() and 0xFFFFFFFFL
        var cur = start
        while (cur < end && out.size < cap) {
            val s = intToIpv4(cur.toInt())
            if (!isProxyFakeIp(s) && !localIps.contains(s) && seen.add(s)) {
                out.add(s)
            }
            cur++
        }
    }

    fun vpnProbeTargets(
        iface: NetInterface,
        localIps: Set<String>,
        maxPerIface: Int = 512
    ): List<String> {
        if (!iface.isVpn) return emptyList()
        val out = mutableListOf<String>()
        val seen = mutableSetOf<String>()
        val base = ipv4ToInt(iface.ip)
        if (base != null) {
            if (iface.prefixLen in 24..30) {
                expandPrefix(base, iface.prefixLen, out, seen, localIps, maxPerIface)
            } else if (iface.prefixLen == 32 || iface.prefixLen in 1..23) {
                expandPrefix(base, 24, out, seen, localIps, maxPerIface)
            }
        }
        for (cidr in iface.routes) {
            if (out.size >= maxPerIface) break
            val (net, plen) = parseCidr(cidr) ?: continue
            if (plen == 32 || plen in 24..30) {
                expandPrefix(net, plen, out, seen, localIps, maxPerIface)
            }
        }
        return out
    }

    private fun readLinuxRoutesByIfName(): Map<String, List<String>> {
        val map = mutableMapOf<String, MutableList<String>>()
        try {
            val file = File("/proc/net/route")
            if (!file.canRead()) return emptyMap()
            val lines = file.readLines()
            for (line in lines.drop(1)) {
                val cols = line.trim().split(Regex("\\s+"))
                if (cols.size < 8) continue
                val flags = cols[3].toIntOrNull(16) ?: continue
                if ((flags and 0x1) == 0) continue
                val destRaw = cols[1].toLongOrNull(16)?.toInt() ?: continue
                val maskRaw = cols[7].toLongOrNull(16)?.toInt() ?: continue
                // /proc/net/route encodes IPv4 integers in host (little-endian on arm/x86) byte order
                val dest = Integer.reverseBytes(destRaw)
                val mask = Integer.reverseBytes(maskRaw)
                if (mask == 0) continue
                val plen = maskToPrefix(mask)
                if (prefixToMask(plen) != mask) continue
                val o0 = (dest ushr 24) and 0xFF
                if (o0 == 0 || o0 == 127 || o0 in 224..239) continue
                val netStr = intToIpv4(dest and mask)
                if (isProxyFakeIp(netStr) || netStr == "255.255.255.255") continue
                map.getOrPut(cols[0]) { mutableListOf() }.add("$netStr/$plen")
            }
        } catch (_: Exception) {
        }
        return map
    }

    fun ipMatchesInterface(ip: String, iface: NetInterface): Boolean =
        isLoopback(ip) || sameSubnet(ip, iface)

    private fun friendlyNameFor(ifName: String): String {
        val lower = ifName.lowercase()
        return when {
            lower.startsWith("wlan") || lower.startsWith("wifi") -> "WLAN ($ifName)"
            lower.startsWith("ap") || lower.startsWith("swlan") || lower.startsWith("rndis") -> "热点/共享 ($ifName)"
            lower.startsWith("eth") || lower.startsWith("en") -> "以太网 ($ifName)"
            lower.startsWith("tun") || lower.startsWith("utun") || lower.startsWith("wg") || lower.startsWith("ppp") -> "VPN ($ifName)"
            lower.startsWith("rmnet") || lower.startsWith("ccmni") -> "移动网络 ($ifName)"
            else -> ifName
        }
    }

    private fun looksVirtual(ifName: String): Boolean {
        val lower = ifName.lowercase()
        return VIRTUAL_PREFIXES.any { lower.startsWith(it) } ||
            lower.startsWith("rmnet") || lower.startsWith("ccmni")
    }

    fun listInterfaces(): List<NetInterface> {
        val out = mutableListOf<NetInterface>()
        val seen = mutableSetOf<String>()
        val routesMap = readLinuxRoutesByIfName()
        try {
            val all = Collections.list(NetworkInterface.getNetworkInterfaces())
            for (ni in all) {
                val up = try { ni.isUp } catch (_: Exception) { false }
                val loop = try { ni.isLoopback } catch (_: Exception) { true }
                if (!up || loop) continue
                val ifName = ni.name ?: continue
                val dispName = ni.displayName ?: ifName
                val isP2p = try { ni.isPointToPoint } catch (_: Exception) { false }
                val friendly = friendlyNameFor(ifName)

                for (ia in ni.interfaceAddresses) {
                    val addr = ia.address
                    if (addr !is Inet4Address) continue
                    val ip = addr.hostAddress ?: continue
                    if (addr.isLoopbackAddress || addr.isLinkLocalAddress || addr.isAnyLocalAddress) continue
                    if (!seen.add(ip)) continue
                    val prefix = ia.networkPrefixLength.toInt().coerceIn(0, 32)
                    val maskInt = prefixToMask(prefix)
                    val ipInt = ipv4ToInt(ip) ?: continue
                    val bcast = ia.broadcast?.hostAddress ?: if (maskInt != 0 && maskInt != -1) {
                        intToIpv4(ipInt or maskInt.inv())
                    } else null
                    val isVpn = looksVpnTunnel(ifName, dispName, ip, isP2p)
                    val isVirt = isVpn || looksVirtual(ifName)
                    val routes = if (isVpn) {
                        val selfHost = "$ip/32"
                        val bcastHost = bcast?.let { "$it/32" }
                        routesMap[ifName].orEmpty()
                            .filter { it != selfHost && it != bcastHost }
                            .distinct()
                            .sorted()
                    } else {
                        emptyList()
                    }
                    out.add(
                        NetInterface(
                            name = friendly,
                            description = dispName,
                            ip = ip,
                            netmask = intToIpv4(maskInt),
                            prefixLen = prefix,
                            broadcast = bcast,
                            isVirtual = isVirt,
                            isVpn = isVpn,
                            routes = routes
                        )
                    )
                }
            }
        } catch (_: Exception) {
        }

        out.sortWith(
            compareBy<NetInterface>(
                {
                    val prio = ipv4Priority(it.ip)
                    when {
                        !it.isVirtual && prio > 0 -> 0
                        it.isVpn && prio > 0 -> 1
                        else -> 2
                    }
                },
                { !(it.name.startsWith("WLAN")) },
                { -ipv4Priority(it.ip) },
                { it.name.lowercase() },
                { it.ip }
            )
        )
        return out
    }

    fun listActiveInterfacesFor(selectedNic: String?): List<NetInterface> {
        val all = listInterfaces()
        val sel = selectedNic?.trim().orEmpty()
        return if (sel.isEmpty()) all else all.filter { it.ip == sel }
    }

    fun findMatchingLocalIp(targetIp: String, selectedNic: String?): String? {
        if (isLoopback(targetIp)) return "127.0.0.1"
        val ifaces = listActiveInterfacesFor(selectedNic)
        val matched = ifaces.firstOrNull { sameSubnet(targetIp, it) }
        if (matched != null) return matched.ip
        return selectedNic?.trim()?.takeIf { it.isNotEmpty() }
    }

    fun findJavaNetworkInterface(ip: String): NetworkInterface? {
        return try {
            NetworkInterface.getByInetAddress(InetAddress.getByName(ip))
        } catch (_: Exception) {
            null
        }
    }
}
