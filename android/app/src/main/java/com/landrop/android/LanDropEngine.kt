package com.landrop.android

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.cancel
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.selects.select
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.IOException
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.MulticastSocket
import java.net.ServerSocket
import java.net.Socket
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

class CancelHandle {
    val cancelled = AtomicBoolean(false)
    private val socketRef = AtomicReference<Socket?>(null)
    private val deferred = CompletableDeferred<Unit>()

    fun attachSocket(sock: Socket) {
        socketRef.set(sock)
        if (cancelled.get()) {
            try { sock.close() } catch (_: Exception) {}
        }
    }

    fun cancel() {
        if (cancelled.compareAndSet(false, true)) {
            deferred.complete(Unit)
            try { socketRef.get()?.close() } catch (_: Exception) {}
        }
    }

    fun isCancelled(): Boolean = cancelled.get()
}

class LanDropEngine(
    val id: String,
    initialName: String,
    val osName: String = "Android",
    preferredTcpPort: Int = ProtocolConstants.DEFAULT_TCP_PORT,
    val discoveryPort: Int = ProtocolConstants.DEFAULT_DISCOVERY_PORT,
    initialAutoAccept: Boolean = false,
    initialNotifyEnabled: Boolean = true,
    initialSelectedNic: String? = null,
    initialGroups: List<GroupInfo> = emptyList(),
    private val storage: StorageBridge,
    private val onPersistName: (String) -> Unit = {},
    private val onPersistAutoAccept: (Boolean) -> Unit = {},
    private val onPersistNotify: (Boolean) -> Unit = {},
    private val onPersistSelectedNic: (String?) -> Unit = {},
    private val onPersistGroups: (List<GroupInfo>) -> Unit = {},
    private val onEvent: (String, JSONObject) -> Unit = { _, _ -> },
    private val interfacesProvider: () -> List<NetInterface> = { NetworkUtils.listInterfaces() },
    private val enableBroadcast: Boolean = true,
    private val announceIntervalMs: Long = 2000L,
    private val peerTtlMs: Long = 8000L,
    private val enableVpnScan: Boolean = true,
    private val tcpProbePort: Int = ProtocolConstants.DEFAULT_TCP_PORT
) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val stopped = AtomicBoolean(false)
    private val vpnTcpScanning = AtomicBoolean(false)
    private val rebindSignal = Channel<Unit>(Channel.CONFLATED)
    private val announceSignal = Channel<Unit>(Channel.CONFLATED)

    @Volatile var name: String = initialName
        private set
    @Volatile var autoAccept: Boolean = initialAutoAccept
        private set
    @Volatile var notifyEnabled: Boolean = initialNotifyEnabled
        private set
    @Volatile var selectedNic: String? = initialSelectedNic?.trim()?.takeIf { it.isNotEmpty() }
        private set

    var tcpPort: Int = 0
        private set

    private var serverSocket: ServerSocket? = null
    @Volatile private var currentRecvSocket: MulticastSocket? = null

    private val peers = ConcurrentHashMap<String, PeerInfo>()
    private val groups = ConcurrentHashMap<String, GroupInfo>()
    private val offerLock = Any()
    private val pendingOffers = mutableMapOf<String, Pair<String?, CompletableDeferred<Boolean>>>()
    private val batchDecisions = mutableMapOf<String, Pair<Boolean, Long>>()
    private val cancelledBatches = mutableMapOf<String, Long>()
    private val cancellations = ConcurrentHashMap<String, Pair<String?, CancelHandle>>()
    private val preferredTcpPortVal = preferredTcpPort
    private val batchDecisionTtlMs = 600_000L

    init {
        for (g in initialGroups) {
            if (g.id.isNotBlank()) groups[g.id] = g
        }
    }

    fun start(enableDiscovery: Boolean = true) {
        val srv = bindTcpServer(preferredTcpPortVal)
        serverSocket = srv
        tcpPort = srv.localPort

        // Accept loop
        scope.launch {
            while (isActive && !stopped.get()) {
                val client = try {
                    srv.accept()
                } catch (_: Exception) {
                    if (stopped.get()) break
                    delay(100)
                    continue
                }
                try { client.tcpNoDelay = true } catch (_: Exception) {}
                scope.launch { handleIncoming(client) }
            }
        }

        if (enableDiscovery && discoveryPort > 0) {
            startDiscoveryLoops()
        }
    }

    fun stop() {
        if (!stopped.compareAndSet(false, true)) return
        try { sendByeSync() } catch (_: Exception) {}
        try { currentRecvSocket?.close() } catch (_: Exception) {}
        try { serverSocket?.close() } catch (_: Exception) {}
        cancellations.values.forEach { it.second.cancel() }
        synchronized(offerLock) {
            pendingOffers.values.forEach { it.second.complete(false) }
            pendingOffers.clear()
        }
        rebindSignal.trySend(Unit)
        announceSignal.trySend(Unit)
        scope.cancel()
    }

    private fun bindTcpServer(preferred: Int): ServerSocket {
        if (preferred > 0) {
            try {
                return ServerSocket().apply {
                    reuseAddress = true
                    bind(InetSocketAddress("0.0.0.0", preferred))
                }
            } catch (_: Exception) {
            }
        }
        return ServerSocket().apply {
            reuseAddress = true
            bind(InetSocketAddress("0.0.0.0", 0))
        }
    }

    private fun activeInterfaces(sel: String? = selectedNic): List<NetInterface> {
        val all = interfacesProvider()
        val pinned = sel?.trim().orEmpty()
        return if (pinned.isEmpty()) all else all.filter { it.ip == pinned }
    }

    private fun advertisedIps(): List<String> = activeInterfaces().map { it.ip }

    private fun matchLocalIp(targetIp: String, sel: String? = selectedNic): String? {
        if (NetworkUtils.isLoopback(targetIp)) return "127.0.0.1"
        val ifaces = activeInterfaces(sel)
        val matched = ifaces.firstOrNull { NetworkUtils.sameSubnet(targetIp, it) }
        if (matched != null) return matched.ip
        return sel?.trim()?.takeIf { it.isNotEmpty() }
    }

    fun selfInfoJson(): JSONObject {
        val ifaces = interfacesProvider()
        val localIps = if (ifaces.isEmpty()) listOf("127.0.0.1") else ifaces.map { it.ip }
        val sel = selectedNic
        val primaryIp = if (sel != null && localIps.contains(sel)) sel else localIps[0]
        return JSONObject().apply {
            put("id", id)
            put("name", name)
            put("os", osName)
            put("tcp_port", tcpPort)
            put("discovery_port", discoveryPort)
            put("local_ips", JSONArray(localIps))
            put("primary_ip", primaryIp)
            val arr = JSONArray()
            ifaces.forEach { arr.put(it.toJson()) }
            put("interfaces", arr)
            if (sel != null) put("selected_nic", sel) else put("selected_nic", JSONObject.NULL)
            put("save_dir", storage.displaySaveDir)
            put("auto_accept", autoAccept)
            put("notify_enabled", notifyEnabled)
            put("version", ProtocolConstants.APP_VERSION)
        }
    }

    fun setDeviceName(raw: String): String {
        val clean = PathSanitizer.sanitizeDeviceName(raw)
        name = clean
        onPersistName(clean)
        announceSignal.trySend(Unit)
        scope.launch { notifyRenameToPeers() }
        emitGroups()
        return clean
    }

    fun setAutoAcceptValue(enabled: Boolean): Boolean {
        autoAccept = enabled
        onPersistAutoAccept(enabled)
        return enabled
    }

    fun setNotifyEnabledValue(enabled: Boolean): Boolean {
        notifyEnabled = enabled
        onPersistNotify(enabled)
        return enabled
    }

    fun selectInterface(ip: String?): JSONObject {
        val norm = ip?.trim()?.takeIf { it.isNotEmpty() }
        val all = interfacesProvider()
        if (norm != null && all.none { it.ip == norm }) {
            throw IllegalArgumentException("所选网卡当前不可用或已断开，请刷新后再试")
        }
        val prev = selectedNic
        if (prev != norm) {
            try { sendByeSync() } catch (_: Exception) {}
            selectedNic = norm
            onPersistSelectedNic(norm)
            prunePeersForSelectedNic()
            rebindSignal.trySend(Unit)
            announceSignal.trySend(Unit)
        } else {
            prunePeersForSelectedNic()
            announceSignal.trySend(Unit)
        }
        return selfInfoJson()
    }

    fun refreshPeers() {
        prunePeersForSelectedNic()
        announceSignal.trySend(Unit)
        emitPeers()
        emitGroups()
    }

    private fun filterPeerForNic(peer: PeerInfo, activeIface: NetInterface?): PeerInfo? {
        if (activeIface == null) return peer.copyPeer()
        val matched = mutableListOf<String>()
        val loopback = mutableListOf<String>()
        for (raw in listOf(peer.ip) + peer.ips) {
            if (NetworkUtils.ipv4ToInt(raw) == null) continue
            if (!NetworkUtils.ipMatchesInterface(raw, activeIface)) continue
            if (NetworkUtils.isLoopback(raw)) {
                if (!loopback.contains(raw)) loopback.add(raw)
            } else {
                if (!matched.contains(raw)) matched.add(raw)
            }
        }
        val combined = matched + loopback
        if (combined.isEmpty()) return null
        return peer.copy(ip = combined[0], ips = combined)
    }

    private fun prunePeersForSelectedNic() {
        val sel = selectedNic
        val activeIface = if (sel != null) activeInterfaces(sel).firstOrNull() else null
        synchronized(peers) {
            if (activeIface != null) {
                val it = peers.entries.iterator()
                while (it.hasNext()) {
                    val p = it.next().value
                    val keep = (listOf(p.ip) + p.ips).any { ip ->
                        NetworkUtils.ipv4ToInt(ip) != null && NetworkUtils.ipMatchesInterface(ip, activeIface)
                    }
                    if (!keep) it.remove()
                }
            } else if (sel != null) {
                peers.clear()
            }
            for (p in peers.values) {
                p.verifiedIp = null
            }
        }
        rerankAllPeers()
        emitPeers()
    }

    fun listPeers(): List<PeerInfo> {
        val sel = selectedNic
        val activeIface = if (sel != null) activeInterfaces(sel).firstOrNull() else null
        if (sel != null && activeIface == null) return emptyList()
        return peers.values
            .mapNotNull { filterPeerForNic(it, activeIface) }
            .sortedWith(compareBy({ it.name.lowercase() }, { it.id }))
    }

    fun getPeer(peerId: String): PeerInfo? {
        val sel = selectedNic
        val activeIface = if (sel != null) activeInterfaces(sel).firstOrNull() else null
        if (sel != null && activeIface == null) return null
        val raw = peers[peerId] ?: return null
        return filterPeerForNic(raw, activeIface)
    }

    private fun scoreCandidateIp(
        ip: String,
        verifiedIp: String?,
        lastUdpSrc: String?,
        localIfaces: List<NetInterface>,
        selNic: String?
    ): Int {
        var score = NetworkUtils.ipv4Priority(ip)
        if (verifiedIp == ip) score += 120
        if (NetworkUtils.isLoopback(ip)) {
            score += 45
        } else {
            for (iface in localIfaces) {
                if (NetworkUtils.sameSubnet(ip, iface)) {
                    score += when {
                        selNic == iface.ip -> 70
                        !iface.isVirtual -> 60
                        iface.isVpn -> 40
                        else -> 30
                    }
                    break
                }
            }
        }
        if (lastUdpSrc == ip) score += 10
        return score
    }

    private fun mergeAndRankIps(
        existing: List<String>,
        incoming: List<String>,
        verifiedIp: String?,
        lastUdpSrc: String?,
        localIfaces: List<NetInterface>,
        selNic: String?
    ): List<String> {
        val list = mutableListOf<String>()
        for (raw in incoming + existing) {
            val trimmed = raw.trim()
            if (trimmed.isEmpty() || trimmed == "0.0.0.0") continue
            val v = NetworkUtils.ipv4ToInt(trimmed) ?: continue
            val o0 = (v ushr 24) and 0xFF
            if (o0 == 0 || o0 in 224..239 || trimmed == "255.255.255.255") continue
            if (!list.contains(trimmed)) list.add(trimmed)
        }
        list.sortWith(
            compareByDescending<String> { scoreCandidateIp(it, verifiedIp, lastUdpSrc, localIfaces, selNic) }
                .thenBy { it }
        )
        return list.take(12)
    }

    private fun rerankAllPeers() {
        val sel = selectedNic
        val localIfaces = activeInterfaces(sel)
        synchronized(peers) {
            for (p in peers.values) {
                val ranked = mergeAndRankIps(p.ips, emptyList(), p.verifiedIp, p.lastUdpSrc, localIfaces, sel)
                if (ranked.isNotEmpty()) {
                    p.ip = ranked[0]
                    p.ips = ranked
                }
            }
        }
    }

    /** Returns Pair(isNew, changed) */
    fun upsertPeer(
        peerId: String,
        peerName: String,
        peerOs: String,
        observedIp: String,
        advertisedIps: List<String>,
        peerTcpPort: Int,
        fromManual: Boolean,
        tcpVerified: Boolean
    ): Pair<Boolean, Boolean> {
        if (peerId == id || peerId.isEmpty() || peerTcpPort <= 0) return false to false
        val sel = selectedNic
        val localIfaces = activeInterfaces(sel)
        val incoming = mutableListOf<String>()
        if (observedIp.isNotBlank()) incoming.add(observedIp.trim())
        incoming.addAll(advertisedIps)

        val now = System.currentTimeMillis()
        var isNew = false
        var changed = false
        synchronized(peers) {
            val existing = peers[peerId]
            if (existing != null) {
                if (peerName.isNotEmpty() && existing.name != peerName) {
                    existing.name = peerName
                    changed = true
                }
                if (peerOs.isNotEmpty() && existing.os != peerOs) {
                    existing.os = peerOs
                    changed = true
                }
                if (existing.tcpPort != peerTcpPort) {
                    existing.tcpPort = peerTcpPort
                    changed = true
                }
                if (tcpVerified && observedIp.isNotEmpty()) {
                    existing.verifiedIp = observedIp
                } else if (!fromManual && observedIp.isNotEmpty()) {
                    existing.lastUdpSrc = observedIp
                }
                val ranked = mergeAndRankIps(
                    existing.ips, incoming, existing.verifiedIp, existing.lastUdpSrc, localIfaces, sel
                )
                if (ranked.isNotEmpty() && existing.ip != ranked[0]) {
                    existing.ip = ranked[0]
                    changed = true
                }
                if (!fromManual && !existing.userManual && !tcpVerified && existing.manual) {
                    existing.manual = false
                    changed = true
                }
                if (fromManual && tcpVerified) {
                    existing.userManual = true
                    existing.manual = true
                }
                existing.ips = ranked
                existing.lastSeenMs = now
            } else {
                val verified = if (tcpVerified && observedIp.isNotEmpty()) observedIp else null
                val udpSrc = if (!fromManual && !tcpVerified && observedIp.isNotEmpty()) observedIp else null
                val ranked = mergeAndRankIps(emptyList(), incoming, verified, udpSrc, localIfaces, sel)
                val best = ranked.firstOrNull() ?: observedIp
                if (best.isEmpty()) return false to false
                peers[peerId] = PeerInfo(
                    id = peerId,
                    name = peerName,
                    os = peerOs,
                    ip = best,
                    ips = ranked,
                    tcpPort = peerTcpPort,
                    manual = fromManual,
                    userManual = fromManual && tcpVerified,
                    verifiedIp = verified,
                    lastUdpSrc = udpSrc,
                    lastSeenMs = now
                )
                isNew = true
                changed = true
            }
        }
        if (isNew || changed) emitPeers()
        return isNew to changed
    }

    fun removePeer(peerId: String): Boolean {
        val removed = peers.remove(peerId) != null
        if (removed) emitPeers()
        return removed
    }

    private fun emitPeers() {
        val arr = JSONArray()
        listPeers().forEach { arr.put(it.toJson()) }
        onEvent("peers-updated", JSONObject().put("list", arr))
    }

    fun listGroups(): List<GroupInfo> {
        val myName = name
        return groups.values.map { g ->
            val names = g.memberNames.toMutableMap()
            names[id] = myName
            for (mid in g.members) {
                peers[mid]?.let { names[mid] = it.name }
            }
            g.copy(memberNames = names)
        }.sortedWith(compareBy({ it.name.lowercase() }, { it.id }))
    }

    private fun emitGroups() {
        val arr = JSONArray()
        listGroups().forEach { arr.put(it.toJson()) }
        onEvent("groups-updated", JSONObject().put("list", arr))
    }

    fun upsertGroup(group: GroupInfo): GroupInfo {
        val members = mutableListOf<String>()
        if (!group.members.contains(id)) members.add(id)
        for (m in group.members) {
            if (m.isNotBlank() && !members.contains(m)) members.add(m)
        }
        val names = group.memberNames.toMutableMap()
        names[id] = name
        for (m in members) peers[m]?.let { names[m] = it.name }
        val saved = group.copy(members = members, memberNames = names)
        groups[saved.id] = saved
        onPersistGroups(listGroups())
        emitGroups()
        return saved
    }

    private fun ensureGroupStub(groupId: String, groupName: String?, senderId: String, senderName: String) {
        if (groupId.isBlank()) return
        var changed = false
        synchronized(groups) {
            val existing = groups[groupId]
            if (existing != null) {
                val newName = if (!groupName.isNullOrBlank()) groupName else existing.name
                val members = existing.members.toMutableList()
                val names = existing.memberNames.toMutableMap()
                if (newName != existing.name) changed = true
                if (senderId.isNotEmpty() && !members.contains(senderId)) {
                    members.add(senderId)
                    changed = true
                }
                if (senderId.isNotEmpty() && senderName.isNotEmpty()) names[senderId] = senderName
                groups[groupId] = existing.copy(name = newName, members = members, memberNames = names)
            } else {
                val members = mutableListOf(id)
                val names = mutableMapOf(id to name)
                if (senderId.isNotEmpty() && senderId != id) {
                    members.add(senderId)
                    if (senderName.isNotEmpty()) names[senderId] = senderName
                }
                groups[groupId] = GroupInfo(
                    id = groupId,
                    name = groupName?.takeIf { it.isNotBlank() } ?: "局域网群组",
                    members = members,
                    memberNames = names,
                    creatorId = senderId
                )
                changed = true
            }
        }
        if (changed) {
            onPersistGroups(listGroups())
            emitGroups()
        }
    }

    fun removeGroup(groupId: String): GroupInfo? {
        val removed = groups.remove(groupId)
        if (removed != null) {
            onPersistGroups(listGroups())
            emitGroups()
        }
        return removed
    }

    fun removeGroupMember(groupId: String, memberId: String) {
        var changed = false
        synchronized(groups) {
            val g = groups[groupId] ?: return
            val next = g.members.filter { it != memberId }
            if (next.size != g.members.size) {
                groups[groupId] = g.copy(members = next)
                changed = true
            }
        }
        if (changed) {
            onPersistGroups(listGroups())
            emitGroups()
        }
    }

    suspend fun createGroup(rawName: String, memberIds: List<String>): GroupInfo {
        val cleanName = PathSanitizer.sanitizeDeviceName(rawName)
        val members = mutableListOf(id)
        for (m in memberIds) {
            val t = m.trim()
            if (t.isNotEmpty() && !members.contains(t)) members.add(t)
        }
        if (members.size < 2) throw IllegalArgumentException("请至少选择 1 台其他设备加入群组")
        val names = mutableMapOf(id to name)
        for (m in members) peers[m]?.let { names[m] = it.name }
        val group = GroupInfo(
            id = UUID.randomUUID().toString(),
            name = cleanName,
            members = members,
            memberNames = names,
            creatorId = id
        )
        val saved = upsertGroup(group)
        syncGroupToMembers(saved, emptyList())
        return saved
    }

    suspend fun updateGroup(groupId: String, rawName: String, memberIds: List<String>): GroupInfo {
        val cleanName = PathSanitizer.sanitizeDeviceName(rawName)
        val existing = groups[groupId] ?: throw IllegalArgumentException("群组不存在或已退出")
        val members = mutableListOf(id)
        for (m in memberIds) {
            val t = m.trim()
            if (t.isNotEmpty() && !members.contains(t)) members.add(t)
        }
        if (members.size < 2) throw IllegalArgumentException("群组内至少需要包含 1 台其他设备")
        val removed = existing.members.filter { !members.contains(it) }
        val names = existing.memberNames.toMutableMap()
        names[id] = name
        for (m in members) peers[m]?.let { names[m] = it.name }
        val saved = upsertGroup(existing.copy(name = cleanName, members = members, memberNames = names))
        syncGroupToMembers(saved, removed)
        return saved
    }

    suspend fun leaveGroup(groupId: String) {
        val removed = removeGroup(groupId) ?: return
        val msg = JSONObject().apply {
            put("type", "group_leave")
            put("group_id", removed.id)
            put("member_id", id)
            put("member_name", name)
        }
        for (mid in removed.members) {
            if (mid == id) continue
            val p = getPeer(mid) ?: continue
            scope.launch {
                try { sendWireWithAck(p, msg) } catch (_: Exception) {}
            }
        }
    }

    private suspend fun syncGroupToMembers(group: GroupInfo, extraIds: List<String>): Int {
        val targets = (group.members + extraIds).distinct().filter { it != id }
        val msg = JSONObject().apply {
            put("type", "group_sync")
            put("group", group.toJson())
            put("from_id", id)
            put("from_name", name)
            put("from_os", osName)
            put("from_tcp_port", tcpPort)
            put("from_ips", JSONArray(advertisedIps()))
        }
        val jobs = targets.mapNotNull { mid ->
            val p = getPeer(mid) ?: return@mapNotNull null
            scope.async {
                try { sendWireWithAck(p, msg); true } catch (_: Exception) { false }
            }
        }
        return jobs.awaitAll().count { it }
    }

    private fun pruneBatchMapsLocked(now: Long) {
        batchDecisions.entries.removeIf { now - it.value.second > batchDecisionTtlMs }
        cancelledBatches.entries.removeIf { now - it.value > batchDecisionTtlMs }
    }

    fun respondOffer(transferId: String, accept: Boolean) {
        val d = synchronized(offerLock) { pendingOffers.remove(transferId)?.second }
            ?: throw IllegalStateException("该传输请求已过期或已处理")
        d.complete(accept)
    }

    fun respondBatchOffer(batchId: String, accept: Boolean): Int {
        if (batchId.isBlank()) return 0
        val now = System.currentTimeMillis()
        val matched = mutableListOf<CompletableDeferred<Boolean>>()
        synchronized(offerLock) {
            pruneBatchMapsLocked(now)
            batchDecisions[batchId] = accept to now
            val it = pendingOffers.entries.iterator()
            while (it.hasNext()) {
                val entry = it.next()
                if (entry.value.first == batchId) {
                    matched.add(entry.value.second)
                    it.remove()
                }
            }
        }
        var count = 0
        for (d in matched) {
            if (d.complete(accept)) count++
        }
        return count
    }

    fun cancelTransfer(transferId: String): Boolean {
        val pending = synchronized(offerLock) { pendingOffers.remove(transferId)?.second }
        if (pending != null) {
            pending.complete(false)
            return true
        }
        val handle = cancellations[transferId]?.second
        if (handle != null) {
            handle.cancel()
            return true
        }
        return false
    }

    fun cancelBatch(batchId: String): Int {
        if (batchId.isBlank()) return 0
        val now = System.currentTimeMillis()
        val pendingList = mutableListOf<CompletableDeferred<Boolean>>()
        synchronized(offerLock) {
            pruneBatchMapsLocked(now)
            cancelledBatches[batchId] = now
            val it = pendingOffers.entries.iterator()
            while (it.hasNext()) {
                val entry = it.next()
                if (entry.value.first == batchId) {
                    pendingList.add(entry.value.second)
                    it.remove()
                }
            }
        }
        var count = 0
        for (d in pendingList) {
            if (d.complete(false)) count++
        }
        val handles = cancellations.values.filter { it.first == batchId }.map { it.second }
        for (h in handles) {
            h.cancel()
            count++
        }
        return count
    }

    private fun registerCancel(transferId: String, batchId: String?): CancelHandle {
        val handle = CancelHandle()
        val preCancelled = if (!batchId.isNullOrBlank()) {
            synchronized(offerLock) {
                pruneBatchMapsLocked(System.currentTimeMillis())
                cancelledBatches.containsKey(batchId)
            }
        } else {
            false
        }
        if (preCancelled) handle.cancel()
        cancellations[transferId] = batchId to handle
        return handle
    }

    private fun makeAnnounceBytes(): ByteArray {
        val obj = JSONObject().apply {
            put("kind", "announce")
            put("magic", ProtocolConstants.MAGIC)
            put("version", ProtocolConstants.PROTOCOL_VERSION)
            put("id", id)
            put("name", name)
            put("os", osName)
            put("tcp_port", tcpPort)
            put("ips", JSONArray(advertisedIps()))
        }
        return obj.toString().toByteArray(Charsets.UTF_8)
    }

    private fun makeByeBytes(): ByteArray {
        val obj = JSONObject().apply {
            put("kind", "bye")
            put("magic", ProtocolConstants.MAGIC)
            put("id", id)
        }
        return obj.toString().toByteArray(Charsets.UTF_8)
    }

    private fun broadcastPacketSync(payload: ByteArray) {
        if (payload.isEmpty() || discoveryPort <= 0) return
        val mcastAddr = InetAddress.getByName(ProtocolConstants.MULTICAST_ADDR)
        val bcastAll = InetAddress.getByName("255.255.255.255")

        // Loopback for local probe/tests
        try {
            MulticastSocket(0).use { s ->
                s.reuseAddress = true
                s.loopbackMode = false
                s.timeToLive = 2
                s.networkInterface = NetworkUtils.findJavaNetworkInterface("127.0.0.1")
                s.send(DatagramPacket(payload, payload.size, mcastAddr, discoveryPort))
            }
        } catch (_: Exception) {}

        val ifaces = activeInterfaces()
        for (iface in ifaces) {
            try {
                MulticastSocket(InetSocketAddress(iface.ip, 0)).use { s ->
                    s.broadcast = true
                    s.timeToLive = 2
                    NetworkUtils.findJavaNetworkInterface(iface.ip)?.let { s.networkInterface = it }
                    s.send(DatagramPacket(payload, payload.size, mcastAddr, discoveryPort))
                    if (enableBroadcast) {
                        iface.broadcast?.takeIf { it != iface.ip }?.let { bc ->
                            s.send(DatagramPacket(payload, payload.size, InetAddress.getByName(bc), discoveryPort))
                        }
                        s.send(DatagramPacket(payload, payload.size, bcastAll, discoveryPort))
                    }
                }
            } catch (_: Exception) {}
        }

        if (selectedNic == null && ifaces.isEmpty()) {
            try {
                DatagramSocket().use { s ->
                    s.broadcast = true
                    s.send(DatagramPacket(payload, payload.size, mcastAddr, discoveryPort))
                    if (enableBroadcast) {
                        s.send(DatagramPacket(payload, payload.size, bcastAll, discoveryPort))
                    }
                }
            } catch (_: Exception) {}
        }
    }

    private fun sendUnicastAnnounceSync(targetIp: String, payload: ByteArray) {
        if (payload.isEmpty() || discoveryPort <= 0) return
        val bindIp = matchLocalIp(targetIp)
        try {
            val sock = if (bindIp != null) DatagramSocket(InetSocketAddress(bindIp, 0)) else DatagramSocket()
            sock.use {
                it.send(DatagramPacket(payload, payload.size, InetAddress.getByName(targetIp), discoveryPort))
            }
        } catch (_: Exception) {}
    }

    private fun sendUdpFromRecvOrFallback(targetIp: String, targetPort: Int, payload: ByteArray) {
        if (payload.isEmpty() || targetPort <= 0) return
        val recv = currentRecvSocket
        if (recv != null && !recv.isClosed) {
            try {
                recv.send(DatagramPacket(payload, payload.size, InetAddress.getByName(targetIp), targetPort))
                return
            } catch (_: Exception) {}
        }
        sendUnicastAnnounceSync(targetIp, payload)
    }

    fun sendByeSync() {
        val bye = makeByeBytes()
        broadcastPacketSync(bye)
        if (discoveryPort > 0) {
            for (p in listPeers()) {
                sendUdpFromRecvOrFallback(p.ip, discoveryPort, bye)
            }
        }
    }

    private fun packetMatchesPinnedNic(srcIp: String, advIps: List<String>, selNic: String): Boolean {
        if (NetworkUtils.isLoopback(srcIp)) return true
        val iface = activeInterfaces(selNic).firstOrNull() ?: return false
        if (NetworkUtils.sameSubnet(srcIp, iface)) return true
        return advIps.any { NetworkUtils.sameSubnet(it, iface) }
    }

    private fun bindReceiver(sel: String?): MulticastSocket {
        val sock = MulticastSocket(null).apply {
            reuseAddress = true
            broadcast = true
            soTimeout = 1000
            bind(InetSocketAddress("0.0.0.0", discoveryPort))
        }
        val group = InetAddress.getByName(ProtocolConstants.MULTICAST_ADDR)
        try { sock.joinGroup(InetSocketAddress(group, discoveryPort), NetworkUtils.findJavaNetworkInterface("127.0.0.1")) } catch (_: Exception) {}
        val ifaces = activeInterfaces(sel)
        if (ifaces.isEmpty() && sel == null) {
            try { sock.joinGroup(group) } catch (_: Exception) {}
        }
        for (iface in ifaces) {
            try {
                val ni = NetworkUtils.findJavaNetworkInterface(iface.ip)
                if (ni != null) {
                    sock.joinGroup(InetSocketAddress(group, discoveryPort), ni)
                }
            } catch (_: Exception) {}
        }
        return sock
    }

    private fun startDiscoveryLoops() {
        // Receive + rebind loop
        scope.launch {
            val buf = ByteArray(4096)
            while (isActive && !stopped.get()) {
                val sel = selectedNic
                val sock = try {
                    bindReceiver(sel)
                } catch (_: Exception) {
                    delay(1500)
                    continue
                }
                currentRecvSocket = sock
                var lastIfIps = activeInterfaces(sel).map { it.ip }
                var lastRejoinMs = System.currentTimeMillis()
                try {
                    while (isActive && !stopped.get()) {
                        if (rebindSignal.tryReceive().isSuccess) break
                        val now = System.currentTimeMillis()
                        if (now - lastRejoinMs > 10_000L) {
                            lastRejoinMs = now
                            val curIps = activeInterfaces(selectedNic).map { it.ip }
                            if (curIps != lastIfIps) {
                                announceSignal.trySend(Unit)
                                break
                            }
                            lastIfIps = curIps
                        }

                        val pkt = DatagramPacket(buf, buf.size)
                        try {
                            sock.receive(pkt)
                        } catch (_: java.net.SocketTimeoutException) {
                            continue
                        } catch (_: Exception) {
                            if (stopped.get()) break
                            break
                        }

                        val json = try {
                            JSONObject(String(pkt.data, pkt.offset, pkt.length, Charsets.UTF_8))
                        } catch (_: Exception) {
                            continue
                        }
                        if (json.optString("magic") != ProtocolConstants.MAGIC) continue
                        val kind = json.optString("kind")
                        val peerId = json.optString("id")
                        if (peerId.isEmpty() || peerId == id) continue

                        if (kind == "bye") {
                            removePeer(peerId)
                        } else if (kind == "announce") {
                            if (json.optInt("version") != ProtocolConstants.PROTOCOL_VERSION) continue
                            val srcIp = pkt.address?.hostAddress ?: continue
                            val ipsArr = json.optJSONArray("ips") ?: JSONArray()
                            val advIps = mutableListOf<String>()
                            for (i in 0 until ipsArr.length()) {
                                val s = ipsArr.optString(i, "")
                                if (s.isNotBlank()) advIps.add(s)
                            }
                            val curSel = selectedNic
                            if (curSel != null && !packetMatchesPinnedNic(srcIp, advIps, curSel)) continue
                            val (isNew, _) = upsertPeer(
                                peerId = peerId,
                                peerName = json.optString("name", "设备"),
                                peerOs = json.optString("os", ""),
                                observedIp = srcIp,
                                advertisedIps = advIps,
                                peerTcpPort = json.optInt("tcp_port", 0),
                                fromManual = false,
                                tcpVerified = false
                            )
                            if (isNew) {
                                val reply = makeAnnounceBytes()
                                val srcPort = pkt.port
                                scope.launch {
                                    sendUdpFromRecvOrFallback(srcIp, srcPort, reply)
                                    if (srcPort != discoveryPort) {
                                        sendUdpFromRecvOrFallback(srcIp, discoveryPort, reply)
                                    }
                                }
                                scope.launch { introduceToPeer(peerId) }
                            }
                        }
                    }
                } finally {
                    try { sock.close() } catch (_: Exception) {}
                }
            }
        }

        // Announce + unicast keepalive + VPN/WireGuard active sweep loop
        scope.launch {
            var lastVpnUdpMs = 0L
            var lastVpnTcpMs = 0L
            var burst = true
            while (isActive && !stopped.get()) {
                val payload = makeAnnounceBytes()
                broadcastPacketSync(payload)

                // 1. Unicast announce keepalive to known peers directly from discovery socket
                val knownPeers = listPeers()
                if (knownPeers.isNotEmpty() && discoveryPort > 0) {
                    val sentIps = mutableSetOf<String>()
                    for (p in knownPeers) {
                        for (ip in (listOf(p.ip) + p.ips.take(2))) {
                            if (ip.isNotBlank() && sentIps.add(ip)) {
                                sendUdpFromRecvOrFallback(ip, discoveryPort, payload)
                            }
                        }
                    }
                }

                val now = System.currentTimeMillis()
                // 2. 1-RTT TCP Hello keepalive for non-manual peers approaching TTL
                for (p in knownPeers) {
                    if (!p.manual && now - p.lastSeenMs >= peerTtlMs / 2) {
                        scope.launch { introduceToPeer(p.id) }
                    }
                }

                // 3. VPN / WireGuard active unicast UDP + TCP Hello sweep
                if (enableVpnScan) {
                    val doUdp = burst || now - lastVpnUdpMs >= 10_000L
                    val doTcp = burst || now - lastVpnTcpMs >= 30_000L
                    if (doUdp || doTcp) {
                        val vpnIfaces = activeInterfaces().filter { it.isVpn }
                        if (vpnIfaces.isNotEmpty()) {
                            val localIps = interfacesProvider().map { it.ip }.toSet()
                            val targets = mutableListOf<String>()
                            val seenT = mutableSetOf<String>()
                            for (iface in vpnIfaces) {
                                for (ip in NetworkUtils.vpnProbeTargets(iface, localIps)) {
                                    if (targets.size >= 1024) break
                                    if (seenT.add(ip)) targets.add(ip)
                                }
                            }
                            if (doUdp && discoveryPort > 0 && targets.isNotEmpty()) {
                                lastVpnUdpMs = now
                                val udpTargets = targets.toList()
                                scope.launch {
                                    for ((idx, ip) in udpTargets.withIndex()) {
                                        if (stopped.get()) break
                                        sendUdpFromRecvOrFallback(ip, discoveryPort, payload)
                                        if ((idx + 1) % 16 == 0) delay(2)
                                    }
                                }
                            }
                            if (doTcp && tcpProbePort > 0 && targets.isNotEmpty() &&
                                vpnTcpScanning.compareAndSet(false, true)
                            ) {
                                lastVpnTcpMs = now
                                val onlineIps = knownPeers.flatMap { listOf(it.ip) + it.ips }.toSet()
                                val tcpTargets = targets.filter { !onlineIps.contains(it) }
                                val bindLocal = selectedNic
                                val probePort = tcpProbePort
                                scope.launch {
                                    try {
                                        val sem = Semaphore(24)
                                        tcpTargets.map { ip ->
                                            async {
                                                sem.withPermit {
                                                    if (!stopped.get()) {
                                                        probePeerTcp(ip, probePort, bindLocal)
                                                    }
                                                }
                                            }
                                        }.awaitAll()
                                    } finally {
                                        vpnTcpScanning.set(false)
                                    }
                                }
                            }
                        }
                    }
                }

                burst = withTimeoutOrNull(announceIntervalMs) {
                    announceSignal.receive()
                    true
                } ?: false
                if (burst && !stopped.get()) {
                    broadcastPacketSync(makeAnnounceBytes())
                    delay(350)
                }
            }
        }

        // Prune stale peers loop
        scope.launch {
            while (isActive && !stopped.get()) {
                delay(2000)
                val now = System.currentTimeMillis()
                var removedAny = false
                synchronized(peers) {
                    val it = peers.entries.iterator()
                    while (it.hasNext()) {
                        val p = it.next().value
                        if (!p.manual && now - p.lastSeenMs > peerTtlMs) {
                            it.remove()
                            removedAny = true
                        }
                    }
                }
                if (removedAny) emitPeers()
            }
        }
    }

    private fun dialSingle(ip: String, port: Int, bindLocal: String?): Socket {
        val sock = Socket()
        try {
            sock.tcpNoDelay = true
            if (bindLocal != null && !NetworkUtils.isLoopback(ip)) {
                try { sock.bind(InetSocketAddress(bindLocal, 0)) } catch (_: Exception) {}
            }
            sock.connect(InetSocketAddress(ip, port), 3500)
            return sock
        } catch (e: Exception) {
            try { sock.close() } catch (_: Exception) {}
            throw e
        }
    }

    private suspend fun connectPeerTcp(
        peer: PeerInfo,
        cancel: CancelHandle? = null,
        overallTimeoutMs: Long = 6000L
    ): Pair<Socket, String> {
        val candidates = (listOf(peer.ip) + peer.ips).filter { it.isNotBlank() }.distinct()
        if (candidates.isEmpty()) throw IOException("目标设备没有可用的 IP 地址")
        val bindLocal = selectedNic
        val port = peer.tcpPort

        val resultChan = Channel<Result<Pair<Socket, String>>>(candidates.size)
        val jobs = candidates.mapIndexed { idx, ip ->
            scope.launch {
                if (idx > 0) delay(idx * 200L)
                if (cancel?.isCancelled() == true) return@launch
                try {
                    val s = dialSingle(ip, port, bindLocal)
                    if (resultChan.trySend(Result.success(s to ip)).isFailure) {
                        try { s.close() } catch (_: Exception) {}
                    }
                } catch (e: Exception) {
                    resultChan.trySend(Result.failure(IOException("$ip:$port (${e.message})")))
                }
            }
        }

        val won = withTimeoutOrNull(overallTimeoutMs) {
            var remaining = jobs.size
            while (remaining > 0) {
                if (cancel?.isCancelled() == true) throw CancelledException()
                val res = resultChan.receive()
                remaining--
                if (res.isSuccess) return@withTimeoutOrNull res.getOrThrow()
            }
            throw IOException("无法连接对方（已尝试 ${candidates.take(3).joinToString(", ") { "$it:$port" }}），请确认双方在同一网段且防火墙已放行")
        }

        jobs.forEach { it.cancel() }
        if (won == null) {
            peers[peer.id]?.verifiedIp = null
            throw IOException("连接超时（已尝试 ${candidates.take(3).joinToString(", ") { "$it:$port" }}），请确认双方在同一网段且防火墙已放行")
        }
        val (sock, winIp) = won
        cancel?.attachSocket(sock)
        // Mark verified IP
        synchronized(peers) {
            peers[peer.id]?.let { p ->
                p.verifiedIp = winIp
                p.lastSeenMs = System.currentTimeMillis()
                val ranked = mergeAndRankIps(p.ips, listOf(winIp), winIp, p.lastUdpSrc, activeInterfaces(), selectedNic)
                if (ranked.isNotEmpty()) {
                    p.ip = ranked[0]
                    p.ips = ranked
                }
            }
        }
        emitPeers()
        return sock to winIp
    }

    suspend fun probePeerTcp(targetIp: String, port: Int, bindLocal: String?): Boolean {
        if (port <= 0 || NetworkUtils.ipv4ToInt(targetIp) == null) return false
        val sock = Socket()
        return try {
            sock.tcpNoDelay = true
            if (bindLocal != null && !NetworkUtils.isLoopback(targetIp)) {
                try { sock.bind(InetSocketAddress(bindLocal, 0)) } catch (_: Exception) {}
            }
            sock.connect(InetSocketAddress(targetIp, port), 550)
            sock.soTimeout = 1200
            val hello = JSONObject().apply {
                put("type", "hello")
                put("id", id)
                put("name", name)
                put("os", osName)
                put("tcp_port", tcpPort)
                put("ips", JSONArray(advertisedIps()))
            }
            FrameCodec.writeFrame(BufferedOutputStream(sock.getOutputStream()), hello)
            val ack = FrameCodec.readFrame(BufferedInputStream(sock.getInputStream()))
            if (ack.optString("type") != "hello_ack") return false
            val rid = ack.optString("id")
            if (rid.isEmpty() || rid == id) return false
            val advIps = jsonStringList(ack.optJSONArray("ips"))
            val curSel = selectedNic
            if (curSel != null && !packetMatchesPinnedNic(targetIp, advIps, curSel)) return false
            val rPort = ack.optInt("tcp_port", port).takeIf { p -> p > 0 } ?: port
            upsertPeer(
                peerId = rid,
                peerName = ack.optString("name", targetIp),
                peerOs = ack.optString("os", ""),
                observedIp = targetIp,
                advertisedIps = advIps,
                peerTcpPort = rPort,
                fromManual = false,
                tcpVerified = true
            )
            true
        } catch (_: Exception) {
            false
        } finally {
            try { sock.close() } catch (_: Exception) {}
        }
    }

    private suspend fun introduceToPeer(peerId: String) {
        val peer = getPeer(peerId) ?: return
        try {
            val (sock, winIp) = connectPeerTcp(peer, overallTimeoutMs = 4000L)
            sock.use {
                it.soTimeout = 4000
                val hello = JSONObject().apply {
                    put("type", "hello")
                    put("id", id)
                    put("name", name)
                    put("os", osName)
                    put("tcp_port", tcpPort)
                    put("ips", JSONArray(advertisedIps()))
                }
                FrameCodec.writeFrame(BufferedOutputStream(it.getOutputStream()), hello)
                val ack = FrameCodec.readFrame(BufferedInputStream(it.getInputStream()))
                if (ack.optString("type") == "hello_ack") {
                    val rid = ack.optString("id")
                    if (rid.isNotEmpty() && rid != id) {
                        val isManual = peers[rid]?.manual ?: false
                        upsertPeer(
                            peerId = rid,
                            peerName = ack.optString("name", peer.name),
                            peerOs = ack.optString("os", peer.os),
                            observedIp = winIp,
                            advertisedIps = jsonStringList(ack.optJSONArray("ips")),
                            peerTcpPort = ack.optInt("tcp_port", peer.tcpPort).takeIf { p -> p > 0 } ?: peer.tcpPort,
                            fromManual = isManual,
                            tcpVerified = true
                        )
                    }
                }
            }
        } catch (_: Exception) {
        }
    }

    private suspend fun notifyRenameToPeers() {
        for (p in listPeers()) {
            scope.launch { introduceToPeer(p.id) }
        }
    }

    suspend fun connectPeerManual(ip: String, port: Int): PeerInfo {
        val cleanIp = ip.trim()
        if (NetworkUtils.ipv4ToInt(cleanIp) == null) {
            throw IllegalArgumentException("IP 地址格式不正确，例如 192.168.1.50")
        }
        val actualPort = if (port <= 0) ProtocolConstants.DEFAULT_TCP_PORT else port
        val sock = dialSingle(cleanIp, actualPort, selectedNic)
        sock.use {
            it.soTimeout = 5000
            val hello = JSONObject().apply {
                put("type", "hello")
                put("id", id)
                put("name", name)
                put("os", osName)
                put("tcp_port", tcpPort)
                put("ips", JSONArray(advertisedIps()))
            }
            FrameCodec.writeFrame(BufferedOutputStream(it.getOutputStream()), hello)
            val reply = FrameCodec.readFrame(BufferedInputStream(it.getInputStream()))
            if (reply.optString("type") != "hello_ack") {
                throw IOException("对方返回的协议响应无效")
            }
            val rid = reply.optString("id")
            if (rid == id) throw IllegalArgumentException("不能添加当前设备自身")
            val rPort = reply.optInt("tcp_port", actualPort).takeIf { p -> p > 0 } ?: actualPort
            val rIps = jsonStringList(reply.optJSONArray("ips"))
            upsertPeer(
                peerId = rid,
                peerName = reply.optString("name", cleanIp),
                peerOs = reply.optString("os", ""),
                observedIp = cleanIp,
                advertisedIps = rIps,
                peerTcpPort = rPort,
                fromManual = true,
                tcpVerified = true
            )
            return peers[rid]?.copyPeer() ?: PeerInfo(
                rid, reply.optString("name", cleanIp), reply.optString("os", ""),
                cleanIp, (listOf(cleanIp) + rIps).distinct(), rPort, manual = true, userManual = true, verifiedIp = cleanIp
            )
        }
    }

    private suspend fun sendWireWithAck(peer: PeerInfo, msg: JSONObject) {
        val (sock, _) = connectPeerTcp(peer, overallTimeoutMs = 6000L)
        sock.use {
            it.soTimeout = 6000
            FrameCodec.writeFrame(BufferedOutputStream(it.getOutputStream()), msg)
            val ack = FrameCodec.readFrame(BufferedInputStream(it.getInputStream()))
            if (ack.optString("type") != "ack" || !ack.optBoolean("ok", false)) {
                throw IOException(ack.optString("error", "对方处理失败"))
            }
        }
    }

    suspend fun sendMessage(roomId: String, text: String): ChatEvent {
        if (text.trim().isEmpty()) throw IllegalArgumentException("消息内容不能为空")
        return when {
            roomId == "__all__" -> fanoutChat("__all__", null, null, listPeers(), 0, text)
            roomId.startsWith("group:") -> {
                val gid = roomId.removePrefix("group:")
                val g = groups[gid] ?: throw IllegalArgumentException("群组不存在或已退出")
                val online = mutableListOf<PeerInfo>()
                var offline = 0
                for (mid in g.members) {
                    if (mid == id) continue
                    val p = getPeer(mid)
                    if (p != null) online.add(p) else offline++
                }
                fanoutChat(roomId, g.id, g.name, online, offline, text)
            }
            else -> {
                val peer = getPeer(roomId) ?: throw IllegalArgumentException("目标设备已离线或不存在")
                val msgId = UUID.randomUUID().toString()
                val ts = System.currentTimeMillis()
                val wire = JSONObject().apply {
                    put("type", "chat")
                    put("id", msgId)
                    put("from_id", id)
                    put("from_name", name)
                    put("from_os", osName)
                    put("from_tcp_port", tcpPort)
                    put("from_ips", JSONArray(advertisedIps()))
                    put("text", text)
                    put("is_group", false)
                    put("timestamp", ts)
                }
                val (status, err) = try {
                    sendWireWithAck(peer, wire)
                    "sent" to null
                } catch (e: Exception) {
                    "failed" to (e.message ?: "发送失败")
                }
                ChatEvent(msgId, roomId, id, name, text, false, null, true, ts, status, err)
            }
        }
    }

    private suspend fun fanoutChat(
        roomPeerId: String,
        groupId: String?,
        groupName: String?,
        onlinePeers: List<PeerInfo>,
        offlineCount: Int,
        text: String
    ): ChatEvent {
        if (onlinePeers.isEmpty()) {
            throw IllegalArgumentException(if (groupId != null) "该群组当前没有其他在线成员" else "当前没有其他在线设备")
        }
        val msgId = UUID.randomUUID().toString()
        val ts = System.currentTimeMillis()
        val wire = JSONObject().apply {
            put("type", "chat")
            put("id", msgId)
            put("from_id", id)
            put("from_name", name)
            put("from_os", osName)
            put("from_tcp_port", tcpPort)
            put("from_ips", JSONArray(advertisedIps()))
            put("text", text)
            put("is_group", true)
            if (groupId != null) put("group_id", groupId)
            if (groupName != null) put("group_name", groupName)
            put("timestamp", ts)
        }
        val okCount = onlinePeers.map { p ->
            scope.async {
                try { sendWireWithAck(p, wire); true } catch (_: Exception) { false }
            }
        }.awaitAll().count { it }

        val (status, err) = if (okCount > 0) {
            "sent" to null
        } else {
            "failed" to "未能送达任何在线成员"
        }
        return ChatEvent(
            msgId, roomPeerId, id, name, text, true, groupId, true, ts, status, err,
            deliveredCount = okCount, totalCount = onlinePeers.size, offlineCount = offlineCount
        )
    }

    private fun resolveTargets(roomId: String): Triple<List<PeerInfo>, String?, String?> {
        return when {
            roomId == "__all__" -> {
                val ps = listPeers()
                if (ps.isEmpty()) throw IllegalArgumentException("当前没有其他在线设备")
                Triple(ps, null, null)
            }
            roomId.startsWith("group:") -> {
                val gid = roomId.removePrefix("group:")
                val g = groups[gid] ?: throw IllegalArgumentException("群组不存在或已退出")
                val ps = g.members.filter { it != id }.mapNotNull { getPeer(it) }
                if (ps.isEmpty()) throw IllegalArgumentException("该群组当前没有其他在线成员")
                Triple(ps, g.id, g.name)
            }
            else -> {
                val p = getPeer(roomId) ?: throw IllegalArgumentException("目标设备已离线或不存在")
                Triple(listOf(p), null, null)
            }
        }
    }

    fun sendFiles(roomId: String, handles: List<String>): List<TransferEvent> {
        val (targets, groupId, groupName) = resolveTargets(roomId)
        val isGroup = roomId == "__all__" || groupId != null
        val specs = handles.mapNotNull { storage.inspectOutgoingFile(it) }
        if (specs.isEmpty()) return emptyList()
        val batchTotal = specs.size
        val targetCount = targets.size
        val localBatchId = if (batchTotal > 1 || isGroup) UUID.randomUUID().toString() else null
        val wireBatchId = if (batchTotal > 1) localBatchId else null
        val created = mutableListOf<TransferEvent>()
        for ((idx, spec) in specs.withIndex()) {
            val batchIdx = if (localBatchId != null) idx else null
            val batchTot = if (localBatchId != null) batchTotal else null
            for (peer in targets) {
                val evt = startSendFile(
                    peer, spec, isGroup, groupId, groupName,
                    localBatchId, wireBatchId, batchIdx, batchTot, targetCount
                )
                created.add(evt)
            }
        }
        return created
    }

    fun sendFolder(roomId: String, handle: String): List<TransferEvent> {
        val (targets, groupId, groupName) = resolveTargets(roomId)
        val isGroup = roomId == "__all__" || groupId != null
        val plan = storage.scanOutgoingFolder(handle)
            ?: throw IllegalArgumentException("无法读取所选文件夹")
        val targetCount = targets.size
        val localBatchId = if (isGroup) UUID.randomUUID().toString() else null
        val batchIdx = if (localBatchId != null) 0 else null
        val batchTot = if (localBatchId != null) 1 else null
        return targets.map { peer ->
            startSendFolder(
                peer, plan, handle, isGroup, groupId, groupName,
                localBatchId, null, batchIdx, batchTot, targetCount
            )
        }
    }

    private fun startSendFile(
        peer: PeerInfo,
        spec: OutgoingFileSpec,
        isGroup: Boolean,
        groupId: String?,
        groupName: String?,
        localBatchId: String? = null,
        wireBatchId: String? = null,
        batchIndex: Int? = null,
        batchTotal: Int? = null,
        targetCount: Int? = null
    ): TransferEvent {
        val tid = UUID.randomUUID().toString()
        val ts = System.currentTimeMillis()
        val evt = TransferEvent(
            id = tid, peerId = peer.id, peerName = peer.name,
            fromId = id, fromName = name,
            fileName = spec.name, fileSize = spec.size,
            isDir = false, fileCount = null,
            isGroup = isGroup, groupId = groupId, outgoing = true,
            status = "pending", transferred = 0, speedBps = 0,
            savePath = spec.handle, timestamp = ts, error = null,
            batchId = localBatchId, batchIndex = batchIndex,
            batchTotal = batchTotal, targetCount = targetCount
        )
        val cancel = registerCancel(tid, localBatchId)
        scope.launch {
            try {
                val offer = JSONObject().apply {
                    put("type", "file_offer")
                    put("id", tid)
                    put("from_id", id)
                    put("from_name", name)
                    put("from_os", osName)
                    put("from_tcp_port", tcpPort)
                    put("from_ips", JSONArray(advertisedIps()))
                    put("file_name", spec.name)
                    put("file_size", spec.size)
                    put("is_group", isGroup)
                    if (groupId != null) put("group_id", groupId)
                    if (groupName != null) put("group_name", groupName)
                    if (wireBatchId != null) {
                        put("batch_id", wireBatchId)
                        if (batchIndex != null) put("batch_index", batchIndex)
                        if (batchTotal != null) put("batch_total", batchTotal)
                    }
                    put("timestamp", ts)
                }
                val (sock, _) = connectPeerTcp(peer, cancel, 8000L)
                sock.use {
                    it.soTimeout = 600_000
                    val out = BufferedOutputStream(it.getOutputStream(), ProtocolConstants.STREAM_CHUNK_SIZE)
                    val inp = BufferedInputStream(it.getInputStream())
                    FrameCodec.writeFrame(out, offer)
                    val resp = FrameCodec.readFrame(inp)
                    if (resp.optString("type") != "file_response") throw IOException("对方响应无效")
                    if (!resp.optBoolean("accept", false)) {
                        evt.status = "declined"
                        evt.error = resp.optString("reason", "对方拒绝了文件").takeIf { r -> r.isNotEmpty() }
                        emitTransfer(evt)
                        return@launch
                    }
                    evt.status = "transferring"
                    emitTransfer(evt)

                    it.soTimeout = 30_000
                    val buf = ByteArray(ProtocolConstants.STREAM_CHUNK_SIZE)
                    var sent = 0L
                    var lastEmit = System.currentTimeMillis()
                    var lastBytes = 0L
                    storage.openOutgoingStream(spec.handle).use { fis ->
                        FrameCodec.readExactToStream(fis, out, spec.size, buf, { cancel.isCancelled() }) { delta ->
                            sent += delta
                            val now = System.currentTimeMillis()
                            if (now - lastEmit >= 100L) {
                                evt.transferred = sent
                                evt.speedBps = ((sent - lastBytes) * 1000L) / maxOf(1L, now - lastEmit)
                                emitTransfer(evt)
                                lastEmit = now
                                lastBytes = sent
                            }
                        }
                    }
                    val done = FrameCodec.readFrame(inp)
                    if (done.optString("type") == "file_done" && done.optBoolean("ok", false)) {
                        evt.status = "completed"
                        evt.transferred = spec.size
                        evt.speedBps = 0
                    } else {
                        evt.status = "failed"
                        evt.error = done.optString("error", "对方保存失败")
                    }
                    emitTransfer(evt)
                }
            } catch (_: CancelledException) {
                evt.status = "cancelled"
                evt.speedBps = 0
                emitTransfer(evt)
            } catch (e: Exception) {
                if (cancel.isCancelled()) {
                    evt.status = "cancelled"
                    evt.speedBps = 0
                } else {
                    evt.status = "failed"
                    evt.speedBps = 0
                    evt.error = e.message ?: "发送失败"
                }
                emitTransfer(evt)
            } finally {
                cancellations.remove(tid)
            }
        }
        return evt
    }

    private fun startSendFolder(
        peer: PeerInfo,
        plan: OutgoingFolderPlan,
        sourceHandle: String,
        isGroup: Boolean,
        groupId: String?,
        groupName: String?,
        localBatchId: String? = null,
        wireBatchId: String? = null,
        batchIndex: Int? = null,
        batchTotal: Int? = null,
        targetCount: Int? = null
    ): TransferEvent {
        val tid = UUID.randomUUID().toString()
        val ts = System.currentTimeMillis()
        val evt = TransferEvent(
            id = tid, peerId = peer.id, peerName = peer.name,
            fromId = id, fromName = name,
            fileName = plan.folderName, fileSize = plan.totalSize,
            isDir = true, fileCount = plan.files.size.toLong(),
            isGroup = isGroup, groupId = groupId, outgoing = true,
            status = "pending", transferred = 0, speedBps = 0,
            savePath = sourceHandle, timestamp = ts, error = null,
            batchId = localBatchId, batchIndex = batchIndex,
            batchTotal = batchTotal, targetCount = targetCount
        )
        val cancel = registerCancel(tid, localBatchId)
        scope.launch {
            try {
                val offer = JSONObject().apply {
                    put("type", "folder_offer")
                    put("id", tid)
                    put("from_id", id)
                    put("from_name", name)
                    put("from_os", osName)
                    put("from_tcp_port", tcpPort)
                    put("from_ips", JSONArray(advertisedIps()))
                    put("folder_name", plan.folderName)
                    put("file_count", plan.files.size)
                    put("total_size", plan.totalSize)
                    put("is_group", isGroup)
                    if (groupId != null) put("group_id", groupId)
                    if (groupName != null) put("group_name", groupName)
                    if (wireBatchId != null) {
                        put("batch_id", wireBatchId)
                        if (batchIndex != null) put("batch_index", batchIndex)
                        if (batchTotal != null) put("batch_total", batchTotal)
                    }
                    put("timestamp", ts)
                }
                val (sock, _) = connectPeerTcp(peer, cancel, 8000L)
                sock.use {
                    it.soTimeout = 600_000
                    val out = BufferedOutputStream(it.getOutputStream(), ProtocolConstants.STREAM_CHUNK_SIZE)
                    val inp = BufferedInputStream(it.getInputStream())
                    FrameCodec.writeFrame(out, offer)
                    val resp = FrameCodec.readFrame(inp)
                    if (resp.optString("type") != "file_response") throw IOException("对方响应无效")
                    if (!resp.optBoolean("accept", false)) {
                        evt.status = "declined"
                        evt.error = resp.optString("reason", "对方拒绝了文件夹").takeIf { r -> r.isNotEmpty() }
                        emitTransfer(evt)
                        return@launch
                    }
                    evt.status = "transferring"
                    emitTransfer(evt)

                    it.soTimeout = 30_000
                    for (relDir in plan.dirs) {
                        if (cancel.isCancelled()) throw CancelledException()
                        FrameCodec.writeFrame(out, JSONObject().apply {
                            put("type", "folder_entry")
                            put("rel_path", relDir)
                            put("is_dir", true)
                            put("size", 0)
                        })
                    }

                    val buf = ByteArray(ProtocolConstants.STREAM_CHUNK_SIZE)
                    var totalSent = 0L
                    var lastEmit = System.currentTimeMillis()
                    var lastBytes = 0L
                    for ((relPath, handle, size) in plan.files) {
                        if (cancel.isCancelled()) throw CancelledException()
                        FrameCodec.writeFrame(out, JSONObject().apply {
                            put("type", "folder_entry")
                            put("rel_path", relPath)
                            put("is_dir", false)
                            put("size", size)
                        })
                        storage.openOutgoingStream(handle).use { fis ->
                            FrameCodec.readExactToStream(fis, out, size, buf, { cancel.isCancelled() }) { delta ->
                                totalSent += delta
                                val now = System.currentTimeMillis()
                                if (now - lastEmit >= 100L) {
                                    evt.transferred = totalSent
                                    evt.speedBps = ((totalSent - lastBytes) * 1000L) / maxOf(1L, now - lastEmit)
                                    emitTransfer(evt)
                                    lastEmit = now
                                    lastBytes = totalSent
                                }
                            }
                        }
                    }

                    FrameCodec.writeFrame(out, JSONObject().put("type", "folder_end"))
                    val done = FrameCodec.readFrame(inp)
                    if (done.optString("type") == "file_done" && done.optBoolean("ok", false)) {
                        evt.status = "completed"
                        evt.transferred = plan.totalSize
                        evt.speedBps = 0
                    } else {
                        evt.status = "failed"
                        evt.error = done.optString("error", "对方保存文件夹失败")
                    }
                    emitTransfer(evt)
                }
            } catch (_: CancelledException) {
                evt.status = "cancelled"
                evt.speedBps = 0
                emitTransfer(evt)
            } catch (e: Exception) {
                if (cancel.isCancelled()) {
                    evt.status = "cancelled"
                    evt.speedBps = 0
                } else {
                    evt.status = "failed"
                    evt.speedBps = 0
                    evt.error = e.message ?: "发送失败"
                }
                emitTransfer(evt)
            } finally {
                cancellations.remove(tid)
            }
        }
        return evt
    }

    private fun recordInboundPeer(msg: JSONObject, observedIp: String) {
        val fromId = msg.optString("from_id")
        val fromPort = msg.optInt("from_tcp_port", 0)
        if (fromId.isEmpty() || fromId == id || fromPort <= 0) return
        val exists = peers.containsKey(fromId)
        upsertPeer(
            peerId = fromId,
            peerName = msg.optString("from_name", observedIp),
            peerOs = msg.optString("from_os", ""),
            observedIp = observedIp,
            advertisedIps = jsonStringList(msg.optJSONArray("from_ips")),
            peerTcpPort = fromPort,
            fromManual = !exists,
            tcpVerified = false
        )
    }

    private suspend fun handleIncoming(sock: Socket) {
        try {
            sock.soTimeout = 15_000
            val observedIp = sock.inetAddress?.hostAddress ?: ""
            val inp = BufferedInputStream(sock.getInputStream())
            val out = BufferedOutputStream(sock.getOutputStream(), ProtocolConstants.STREAM_CHUNK_SIZE)
            val msg = FrameCodec.readFrame(inp)
            when (msg.optString("type")) {
                "hello" -> {
                    val reply = JSONObject().apply {
                        put("type", "hello_ack")
                        put("id", id)
                        put("name", name)
                        put("os", osName)
                        put("tcp_port", tcpPort)
                        put("ips", JSONArray(advertisedIps()))
                    }
                    FrameCodec.writeFrame(out, reply)
                    val rid = msg.optString("id")
                    if (rid.isNotEmpty() && rid != id) {
                        val exists = peers.containsKey(rid)
                        upsertPeer(
                            rid, msg.optString("name", observedIp), msg.optString("os", ""),
                            observedIp, jsonStringList(msg.optJSONArray("ips")),
                            msg.optInt("tcp_port", 0), fromManual = !exists, tcpVerified = false
                        )
                    }
                }
                "group_sync" -> {
                    recordInboundPeer(msg, observedIp)
                    val gObj = msg.optJSONObject("group")
                    if (gObj != null) {
                        val g = GroupInfo.fromJson(gObj)
                        if (g.id.isNotBlank()) {
                            if (g.members.contains(id)) upsertGroup(g) else removeGroup(g.id)
                        }
                    }
                    FrameCodec.writeFrame(out, JSONObject().put("type", "ack").put("ok", true))
                }
                "group_leave" -> {
                    val gid = msg.optString("group_id")
                    val mid = msg.optString("member_id")
                    if (gid.isNotBlank() && mid != id) removeGroupMember(gid, mid)
                    FrameCodec.writeFrame(out, JSONObject().put("type", "ack").put("ok", true))
                }
                "chat" -> {
                    val fromId = msg.optString("from_id")
                    if (fromId != id) {
                        recordInboundPeer(msg, observedIp)
                        val gid = msg.optString("group_id", "").takeIf { it.isNotEmpty() && it != "null" }
                        val gName = msg.optString("group_name", "").takeIf { it.isNotEmpty() && it != "null" }
                        val fromName = msg.optString("from_name", observedIp)
                        if (gid != null) ensureGroupStub(gid, gName, fromId, fromName)
                        val evt = ChatEvent(
                            id = msg.optString("id", UUID.randomUUID().toString()),
                            peerId = fromId,
                            fromId = fromId,
                            fromName = fromName,
                            text = msg.optString("text", ""),
                            isGroup = msg.optBoolean("is_group", false) || gid != null,
                            groupId = gid,
                            outgoing = false,
                            timestamp = msg.optLong("timestamp", System.currentTimeMillis()),
                            status = "received",
                            error = null
                        )
                        onEvent("chat-message", evt.toJson())
                    }
                    FrameCodec.writeFrame(out, JSONObject().put("type", "ack").put("ok", true))
                }
                "file_offer" -> {
                    val fromId = msg.optString("from_id")
                    if (fromId == id) return
                    recordInboundPeer(msg, observedIp)
                    val gid = msg.optString("group_id", "").takeIf { it.isNotEmpty() && it != "null" }
                    val gName = msg.optString("group_name", "").takeIf { it.isNotEmpty() && it != "null" }
                    val fromName = msg.optString("from_name", observedIp)
                    if (gid != null) ensureGroupStub(gid, gName, fromId, fromName)
                    handleIncomingFile(sock, inp, out, msg, fromId, fromName, gid)
                }
                "folder_offer" -> {
                    val fromId = msg.optString("from_id")
                    if (fromId == id) return
                    recordInboundPeer(msg, observedIp)
                    val gid = msg.optString("group_id", "").takeIf { it.isNotEmpty() && it != "null" }
                    val gName = msg.optString("group_name", "").takeIf { it.isNotEmpty() && it != "null" }
                    val fromName = msg.optString("from_name", observedIp)
                    if (gid != null) ensureGroupStub(gid, gName, fromId, fromName)
                    handleIncomingFolder(sock, inp, out, msg, fromId, fromName, gid)
                }
            }
        } catch (_: Exception) {
        } finally {
            try { sock.close() } catch (_: Exception) {}
        }
    }

    private suspend fun waitOfferDecision(tid: String, evt: TransferEvent): Boolean? {
        val batchId = evt.batchId
        if (autoAccept) {
            if (!batchId.isNullOrBlank()) {
                val cancelled = synchronized(offerLock) {
                    pruneBatchMapsLocked(System.currentTimeMillis())
                    cancelledBatches.containsKey(batchId)
                }
                if (cancelled) return null
            }
            return true
        }
        val deferred = CompletableDeferred<Boolean>()
        val preDecision: Int? = synchronized(offerLock) {
            pruneBatchMapsLocked(System.currentTimeMillis())
            if (!batchId.isNullOrBlank()) {
                if (cancelledBatches.containsKey(batchId)) return@synchronized -1
                val decided = batchDecisions[batchId]
                if (decided != null) return@synchronized if (decided.first) 1 else 0
            }
            pendingOffers[tid] = batchId to deferred
            null
        }
        when (preDecision) {
            1 -> return true
            0 -> return false
            -1 -> return null
        }
        emitTransfer(evt)

        return try {
            withTimeoutOrNull(600_000L) {
                deferred.await()
            } ?: false
        } finally {
            synchronized(offerLock) { pendingOffers.remove(tid) }
        }
    }

    private fun parseOptionalBatchFields(msg: JSONObject): Triple<String?, Int?, Int?> {
        val batchId = msg.optString("batch_id", "").takeIf { it.isNotBlank() && it != "null" }
        val batchIndex = if (batchId != null && msg.has("batch_index") && !msg.isNull("batch_index")) {
            msg.optInt("batch_index", 0)
        } else null
        val batchTotal = if (batchId != null && msg.has("batch_total") && !msg.isNull("batch_total")) {
            msg.optInt("batch_total", 0).takeIf { it > 0 }
        } else null
        return Triple(batchId, batchIndex, batchTotal)
    }

    private suspend fun handleIncomingFile(
        sock: Socket,
        inp: BufferedInputStream,
        out: BufferedOutputStream,
        msg: JSONObject,
        fromId: String,
        fromName: String,
        groupId: String?
    ) {
        val tid = msg.optString("id", UUID.randomUUID().toString())
        val safeName = PathSanitizer.sanitizeFilename(msg.optString("file_name", "unnamed_file"))
        val fileSize = msg.optLong("file_size", 0L)
        val (batchId, batchIndex, batchTotal) = parseOptionalBatchFields(msg)
        val evt = TransferEvent(
            id = tid, peerId = fromId, peerName = fromName,
            fromId = fromId, fromName = fromName,
            fileName = safeName, fileSize = fileSize,
            isDir = false, fileCount = null,
            isGroup = msg.optBoolean("is_group", false) || groupId != null,
            groupId = groupId, outgoing = false,
            status = "pending", transferred = 0, speedBps = 0,
            savePath = null, timestamp = msg.optLong("timestamp", System.currentTimeMillis()),
            error = null,
            batchId = batchId, batchIndex = batchIndex, batchTotal = batchTotal
        )

        val decision = waitOfferDecision(tid, evt)
        if (decision == null) {
            evt.status = "cancelled"
            evt.error = "对方已取消发送"
            emitTransfer(evt)
            return
        }
        if (!decision) {
            try {
                FrameCodec.writeFrame(out, JSONObject().put("type", "file_response").put("accept", false).put("reason", "对方拒绝了文件"))
            } catch (_: Exception) {}
            evt.status = "declined"
            emitTransfer(evt)
            return
        }

        val writer = try {
            storage.createIncomingFile(safeName)
        } catch (e: Exception) {
            val errMsg = "无法创建保存文件: ${e.message}"
            try { FrameCodec.writeFrame(out, JSONObject().put("type", "file_response").put("accept", false).put("reason", errMsg)) } catch (_: Exception) {}
            evt.status = "failed"
            evt.error = errMsg
            emitTransfer(evt)
            return
        }

        val cancel = registerCancel(tid, batchId)
        cancel.attachSocket(sock)
        try {
            FrameCodec.writeFrame(out, JSONObject().put("type", "file_response").put("accept", true))
            evt.status = "transferring"
            emitTransfer(evt)

            sock.soTimeout = 30_000
            val buf = ByteArray(ProtocolConstants.STREAM_CHUNK_SIZE)
            var received = 0L
            var lastEmit = System.currentTimeMillis()
            var lastBytes = 0L
            FrameCodec.readExactToStream(inp, writer.outputStream, fileSize, buf, { cancel.isCancelled() }) { delta ->
                received += delta
                val now = System.currentTimeMillis()
                if (now - lastEmit >= 100L) {
                    evt.transferred = received
                    evt.speedBps = ((received - lastBytes) * 1000L) / maxOf(1L, now - lastEmit)
                    emitTransfer(evt)
                    lastEmit = now
                    lastBytes = received
                }
            }
            val savedPath = writer.commit()
            FrameCodec.writeFrame(out, JSONObject().put("type", "file_done").put("ok", true))
            evt.status = "completed"
            evt.transferred = fileSize
            evt.speedBps = 0
            evt.savePath = savedPath
            emitTransfer(evt)
        } catch (_: CancelledException) {
            writer.abort()
            evt.status = "cancelled"
            evt.speedBps = 0
            emitTransfer(evt)
        } catch (e: Exception) {
            writer.abort()
            if (cancel.isCancelled()) {
                evt.status = "cancelled"
                evt.speedBps = 0
            } else {
                evt.status = "failed"
                evt.speedBps = 0
                evt.error = e.message ?: "接收失败"
            }
            emitTransfer(evt)
        } finally {
            cancellations.remove(tid)
        }
    }

    private suspend fun handleIncomingFolder(
        sock: Socket,
        inp: BufferedInputStream,
        out: BufferedOutputStream,
        msg: JSONObject,
        fromId: String,
        fromName: String,
        groupId: String?
    ) {
        val tid = msg.optString("id", UUID.randomUUID().toString())
        val safeName = PathSanitizer.sanitizeFilename(msg.optString("folder_name", "unnamed_folder"))
        val fileCount = msg.optLong("file_count", 0L)
        val totalSize = msg.optLong("total_size", 0L)
        val (batchId, batchIndex, batchTotal) = parseOptionalBatchFields(msg)
        val evt = TransferEvent(
            id = tid, peerId = fromId, peerName = fromName,
            fromId = fromId, fromName = fromName,
            fileName = safeName, fileSize = totalSize,
            isDir = true, fileCount = fileCount,
            isGroup = msg.optBoolean("is_group", false) || groupId != null,
            groupId = groupId, outgoing = false,
            status = "pending", transferred = 0, speedBps = 0,
            savePath = null, timestamp = msg.optLong("timestamp", System.currentTimeMillis()),
            error = null,
            batchId = batchId, batchIndex = batchIndex, batchTotal = batchTotal
        )

        val decision = waitOfferDecision(tid, evt)
        if (decision == null) {
            evt.status = "cancelled"
            evt.error = "对方已取消发送"
            emitTransfer(evt)
            return
        }
        if (!decision) {
            try {
                FrameCodec.writeFrame(out, JSONObject().put("type", "file_response").put("accept", false).put("reason", "对方拒绝了文件夹"))
            } catch (_: Exception) {}
            evt.status = "declined"
            emitTransfer(evt)
            return
        }

        val writer = try {
            storage.createIncomingFolder(safeName)
        } catch (e: Exception) {
            val errMsg = "无法创建保存文件夹: ${e.message}"
            try { FrameCodec.writeFrame(out, JSONObject().put("type", "file_response").put("accept", false).put("reason", errMsg)) } catch (_: Exception) {}
            evt.status = "failed"
            evt.error = errMsg
            emitTransfer(evt)
            return
        }

        val cancel = registerCancel(tid, batchId)
        cancel.attachSocket(sock)
        try {
            FrameCodec.writeFrame(out, JSONObject().put("type", "file_response").put("accept", true))
            evt.status = "transferring"
            emitTransfer(evt)

            sock.soTimeout = 30_000
            val buf = ByteArray(ProtocolConstants.STREAM_CHUNK_SIZE)
            var received = 0L
            var lastEmit = System.currentTimeMillis()
            var lastBytes = 0L
            var seen = 0

            while (true) {
                if (cancel.isCancelled()) throw CancelledException()
                val entry = FrameCodec.readFrame(inp)
                when (entry.optString("type")) {
                    "folder_end" -> break
                    "folder_entry" -> {
                        seen++
                        if (seen > ProtocolConstants.MAX_FOLDER_ENTRIES) {
                            throw IOException("文件夹条目数量超过安全上限")
                        }
                        val segs = PathSanitizer.sanitizeRelPath(entry.optString("rel_path", ""))
                        val cleanRel = segs.joinToString("/")
                        val isDir = entry.optBoolean("is_dir", false)
                        if (isDir) {
                            writer.ensureDir(cleanRel)
                        } else {
                            val size = entry.optLong("size", 0L)
                            val fileName = segs.last()
                            writer.openFile(cleanRel, fileName).use { fos ->
                                FrameCodec.readExactToStream(inp, fos, size, buf, { cancel.isCancelled() }) { delta ->
                                    received += delta
                                    val now = System.currentTimeMillis()
                                    if (now - lastEmit >= 100L) {
                                        evt.transferred = received
                                        evt.speedBps = ((received - lastBytes) * 1000L) / maxOf(1L, now - lastEmit)
                                        emitTransfer(evt)
                                        lastEmit = now
                                        lastBytes = received
                                    }
                                }
                            }
                        }
                    }
                    else -> throw IOException("收到意外的文件夹协议帧")
                }
            }

            val savedPath = writer.commit()
            FrameCodec.writeFrame(out, JSONObject().put("type", "file_done").put("ok", true))
            evt.status = "completed"
            evt.transferred = maxOf(received, totalSize)
            evt.speedBps = 0
            evt.savePath = savedPath
            emitTransfer(evt)
        } catch (_: CancelledException) {
            writer.abort()
            evt.status = "cancelled"
            evt.speedBps = 0
            emitTransfer(evt)
        } catch (e: Exception) {
            writer.abort()
            if (cancel.isCancelled()) {
                evt.status = "cancelled"
                evt.speedBps = 0
            } else {
                evt.status = "failed"
                evt.speedBps = 0
                evt.error = e.message ?: "接收文件夹失败"
            }
            emitTransfer(evt)
        } finally {
            cancellations.remove(tid)
        }
    }

    private fun emitTransfer(evt: TransferEvent) {
        onEvent("transfer-update", evt.toJson())
    }

    private fun jsonStringList(arr: JSONArray?): List<String> {
        if (arr == null) return emptyList()
        val out = mutableListOf<String>()
        for (i in 0 until arr.length()) {
            val s = arr.optString(i, "").trim()
            if (s.isNotEmpty()) out.add(s)
        }
        return out
    }
}
