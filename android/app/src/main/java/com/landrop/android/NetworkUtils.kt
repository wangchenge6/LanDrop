package com.landrop.android

import java.net.Inet4Address
import java.net.InetAddress
import java.net.NetworkInterface
import java.util.Collections

object NetworkUtils {
    private val VIRTUAL_PREFIXES = listOf(
        "tun", "tap", "wg", "zt", "tailscale", "ppp", "vpn", "docker", "br-", "veth", "virbr", "vmnet", "vboxnet", "dummy"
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

    fun isLoopback(ip: String): Boolean = ip.startsWith("127.")

    fun ipv4Priority(ip: String): Int {
        val v = ipv4ToInt(ip) ?: return 0
        val o0 = (v ushr 24) and 0xFF
        val o1 = (v ushr 16) and 0xFF
        return when {
            o0 == 127 -> 5
            o0 == 192 && o1 == 168 -> 4
            o0 == 10 -> 3
            o0 == 172 && o1 in 16..31 -> 2
            (o0 == 169 && o1 == 254) || (o0 == 198 && (o1 == 18 || o1 == 19)) -> 0
            else -> 1
        }
    }

    fun sameSubnet(ip: String, iface: NetInterface): Boolean {
        val a = ipv4ToInt(ip) ?: return false
        val b = ipv4ToInt(iface.ip) ?: return false
        val mask = prefixToMask(iface.prefixLen)
        if (mask == 0) return false
        return (a and mask) == (b and mask)
    }

    fun ipMatchesInterface(ip: String, iface: NetInterface): Boolean =
        isLoopback(ip) || sameSubnet(ip, iface)

    private fun friendlyNameFor(ifName: String): String {
        val lower = ifName.lowercase()
        return when {
            lower.startsWith("wlan") || lower.startsWith("wifi") -> "WLAN ($ifName)"
            lower.startsWith("ap") || lower.startsWith("swlan") || lower.startsWith("rndis") -> "热点/共享 ($ifName)"
            lower.startsWith("eth") || lower.startsWith("en") -> "以太网 ($ifName)"
            lower.startsWith("tun") || lower.startsWith("wg") || lower.startsWith("ppp") -> "VPN ($ifName)"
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
        try {
            val all = Collections.list(NetworkInterface.getNetworkInterfaces())
            for (ni in all) {
                val up = try { ni.isUp } catch (_: Exception) { false }
                val loop = try { ni.isLoopback } catch (_: Exception) { true }
                if (!up || loop) continue
                val ifName = ni.name ?: continue
                val isVirt = looksVirtual(ifName)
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
                    out.add(
                        NetInterface(
                            name = friendly,
                            description = ni.displayName ?: ifName,
                            ip = ip,
                            netmask = intToIpv4(maskInt),
                            prefixLen = prefix,
                            broadcast = bcast,
                            isVirtual = isVirt
                        )
                    )
                }
            }
        } catch (_: Exception) {
        }

        out.sortWith(
            compareBy<NetInterface>(
                { it.isVirtual || ipv4Priority(it.ip) == 0 },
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
