package de.gamehub.lan

import java.net.Inet4Address
import java.net.NetworkInterface

data class Addr(val iface: String, val ip: String)

object NetUtil {
    // Mobilfunk-, Tunnel- und virtuelle Schnittstellen sind für Mitspieler nicht erreichbar
    private val SKIP = listOf("lo", "rmnet", "ccmni", "v4-", "dummy", "tun", "ppp", "pdp", "sit", "ip6")

    /** Lokale IPv4-Adressen, unter denen Mitspieler das Handy erreichen können (Hotspot zuerst). */
    fun candidates(): List<Addr> {
        val out = ArrayList<Addr>()
        try {
            val ifaces = NetworkInterface.getNetworkInterfaces() ?: return out
            for (ni in ifaces) {
                if (!ni.isUp || ni.isLoopback) continue
                val name = ni.name ?: continue
                if (SKIP.any { name.startsWith(it) }) continue
                for (a in ni.inetAddresses) {
                    if (a is Inet4Address && !a.isLoopbackAddress && a.isSiteLocalAddress) {
                        val ip = a.hostAddress ?: continue
                        out.add(Addr(name, ip))
                    }
                }
            }
        } catch (e: Exception) {
            // keine Schnittstellen lesbar
        }
        return out.sortedBy { rank(it.iface) }
    }

    private fun rank(name: String): Int = when {
        name.startsWith("ap") || name.startsWith("swlan") || name.contains("softap") -> 0
        name.startsWith("wlan1") -> 1
        name.startsWith("wlan") -> 2
        else -> 3
    }
}
