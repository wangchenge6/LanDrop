package com.landrop.android

import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.InputStream
import java.io.OutputStream
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList

private class TempStorageBridge(private val root: File) : StorageBridge {
    override val displaySaveDir: String = root.absolutePath

    override fun createIncomingFile(fileName: String): ReceivedFileWriter {
        root.mkdirs()
        val part = File(root, ".part-${UUID.randomUUID()}")
        val fos = FileOutputStream(part)
        return object : ReceivedFileWriter {
            override val outputStream: OutputStream = fos
            override fun commit(): String {
                fos.close()
                var dest = File(root, fileName)
                var idx = 1
                while (dest.exists()) {
                    val dot = fileName.lastIndexOf('.')
                    dest = if (dot > 0) {
                        File(root, "${fileName.substring(0, dot)} ($idx).${fileName.substring(dot + 1)}")
                    } else {
                        File(root, "$fileName ($idx)")
                    }
                    idx++
                }
                assertTrue(part.renameTo(dest))
                return dest.absolutePath
            }

            override fun abort() {
                try { fos.close() } catch (_: Exception) {}
                part.delete()
            }
        }
    }

    override fun createIncomingFolder(folderName: String): ReceivedFolderWriter {
        root.mkdirs()
        val staging = File(root, ".dir-${UUID.randomUUID()}").apply { mkdirs() }
        return object : ReceivedFolderWriter {
            override fun ensureDir(relPath: String) {
                File(staging, relPath).mkdirs()
            }

            override fun openFile(relPath: String, fileName: String): OutputStream {
                val target = File(staging, relPath)
                target.parentFile?.mkdirs()
                return FileOutputStream(target)
            }

            override fun commit(): String {
                var dest = File(root, folderName)
                var idx = 1
                while (dest.exists()) {
                    dest = File(root, "$folderName ($idx)")
                    idx++
                }
                assertTrue(staging.renameTo(dest))
                return dest.absolutePath
            }

            override fun abort() {
                staging.deleteRecursively()
            }
        }
    }

    override fun openOutgoingStream(handle: String): InputStream = FileInputStream(File(handle))

    override fun inspectOutgoingFile(handle: String): OutgoingFileSpec? {
        val f = File(handle)
        return if (f.isFile) OutgoingFileSpec(f.name, f.length(), f.absolutePath) else null
    }

    override fun scanOutgoingFolder(handle: String): OutgoingFolderPlan? {
        val dir = File(handle)
        if (!dir.isDirectory) return null
        val dirs = mutableListOf<String>()
        val files = mutableListOf<Triple<String, String, Long>>()
        var total = 0L
        dir.walkTopDown().forEach { f ->
            if (f == dir) return@forEach
            val rel = f.relativeTo(dir).path.replace(File.separatorChar, '/')
            if (f.isDirectory) dirs.add(rel)
            else if (f.isFile) {
                total += f.length()
                files.add(Triple(rel, f.absolutePath, f.length()))
            }
        }
        return OutgoingFolderPlan(dir.name, dirs.sorted(), files.sortedBy { it.first }, total)
    }
}

class LanDropEngineTest {

    private fun tempDir(tag: String): File =
        File(System.getProperty("java.io.tmpdir"), "landrop-kt-$tag-${UUID.randomUUID()}").apply { mkdirs() }

    private fun waitForStatus(events: List<Pair<String, JSONObject>>, id: String, target: String): JSONObject {
        val deadline = System.currentTimeMillis() + 8000L
        while (System.currentTimeMillis() < deadline) {
            val hit = events.lastOrNull { (ev, j) ->
                ev == "transfer-update" && j.optString("id") == id && j.optString("status") == target
            }
            if (hit != null) return hit.second
            Thread.sleep(40)
        }
        throw AssertionError("Timed out waiting for transfer $id -> $target")
    }

    @Test
    fun testSanitizeAndWireFrame() {
        assertEquals("secret.txt", PathSanitizer.sanitizeFilename("../../evil/secret.txt"))
        assertEquals("_CON.txt", PathSanitizer.sanitizeFilename("CON.txt"))
        assertEquals("报_告_.pdf", PathSanitizer.sanitizeFilename("C:\\a\\报:告?.pdf"))
        assertEquals("unnamed_file", PathSanitizer.sanitizeFilename("  ..  "))

        val rel = PathSanitizer.sanitizeRelPath("子目录/sub/测试?.txt")
        assertEquals(listOf("子目录", "sub", "测试_.txt"), rel)

        var threw = false
        try { PathSanitizer.sanitizeRelPath("a/../../b") } catch (_: IllegalArgumentException) { threw = true }
        assertTrue(threw)

        // FrameCodec 4-byte LE length prefix matches Rust protocol.rs
        val msg = JSONObject().put("type", "chat").put("text", "你好桌面端")
        val baos = ByteArrayOutputStream()
        FrameCodec.writeFrame(baos, msg)
        val raw = baos.toByteArray()
        val bodyLen = (raw[0].toInt() and 0xFF) or
            ((raw[1].toInt() and 0xFF) shl 8) or
            ((raw[2].toInt() and 0xFF) shl 16) or
            ((raw[3].toInt() and 0xFF) shl 24)
        assertEquals(raw.size - 4, bodyLen)
        val decoded = FrameCodec.readFrame(ByteArrayInputStream(raw))
        assertEquals("chat", decoded.getString("type"))
        assertEquals("你好桌面端", decoded.getString("text"))
    }

    @Test
    fun testNicFilteringAutoVsPinned() {
        val dir = tempDir("nic")
        val nicA = NetInterface("WLAN", "", "192.168.0.10", "255.255.255.0", 24, "192.168.0.255", false)
        val nicB = NetInterface("以太网", "", "192.168.1.20", "255.255.255.0", 24, "192.168.1.255", false)
        val engine = LanDropEngine(
            id = "self-1", initialName = "Phone", preferredTcpPort = 0, discoveryPort = 0,
            storage = TempStorageBridge(dir),
            interfacesProvider = { listOf(nicA, nicB) }
        )
        engine.start(enableDiscovery = false)
        try {
            engine.upsertPeer("only-a", "OnlyA", "Windows", "192.168.0.50", listOf("192.168.0.50"), 45455, false, false)
            engine.upsertPeer("only-b", "OnlyB", "Windows", "192.168.1.60", listOf("192.168.1.60"), 45455, false, false)
            engine.upsertPeer("dual", "Dual", "Windows", "192.168.0.70", listOf("192.168.0.70", "192.168.1.80"), 45455, false, false)

            // Auto mode shows all 3
            assertEquals(setOf("only-a", "only-b", "dual"), engine.listPeers().map { it.id }.toSet())

            // Pinned to nicA shows only only-a & dual (rewritten to 192.168.0.70)
            engine.selectInterface("192.168.0.10")
            val onA = engine.listPeers()
            assertEquals(setOf("only-a", "dual"), onA.map { it.id }.toSet())
            assertEquals("192.168.0.70", engine.getPeer("dual")?.ip)
            assertNull(engine.getPeer("only-b"))
        } finally {
            engine.stop()
            dir.deleteRecursively()
        }
    }

    @Test
    fun testLoopbackChatFileFolderAndGroup() = runBlocking {
        val dirA = tempDir("a")
        val dirB = tempDir("b")
        val dirC = tempDir("c")
        val eventsA = CopyOnWriteArrayList<Pair<String, JSONObject>>()
        val eventsB = CopyOnWriteArrayList<Pair<String, JSONObject>>()
        val eventsC = CopyOnWriteArrayList<Pair<String, JSONObject>>()

        val a = LanDropEngine("id-a", "PhoneA", "Android", 0, 0, false, true, null, emptyList(), TempStorageBridge(dirA), onEvent = { e, j -> eventsA.add(e to j) })
        val b = LanDropEngine("id-b", "DeskB", "Windows", 0, 0, false, true, null, emptyList(), TempStorageBridge(dirB), onEvent = { e, j -> eventsB.add(e to j) })
        val c = LanDropEngine("id-c", "DeskC", "Linux", 0, 0, true, true, null, emptyList(), TempStorageBridge(dirC), onEvent = { e, j -> eventsC.add(e to j) })
        a.start(false); b.start(false); c.start(false)
        try {
            // Happy-Eyeballs: seed blackholed 192.0.2.1 as verified + real 127.0.0.1
            a.upsertPeer("id-b", "DeskB", "Windows", "192.0.2.1", listOf("127.0.0.1"), b.tcpPort, true, true)
            val sent = a.sendMessage("id-b", "你好 Android!")
            assertEquals("sent", sent.status)
            assertEquals("127.0.0.1", a.getPeer("id-b")?.ip)
            // B had no UDP discovery for A and must auto-register A and reply
            assertNotNull(b.getPeer("id-a"))
            val reply = b.sendMessage("id-a", "收到啦")
            assertEquals("sent", reply.status)

            // File transfer (manual accept)
            val srcFile = File(dirA, "测试文档.bin")
            val payload = ByteArray(512 * 1024) { i -> (i * 29 + 3).toByte() }
            srcFile.writeBytes(payload)
            val fInit = a.sendFiles("id-b", listOf(srcFile.absolutePath)).first()
            waitForStatus(eventsB, fInit.id, "pending")
            b.respondOffer(fInit.id, true)
            val fDone = waitForStatus(eventsB, fInit.id, "completed")
            waitForStatus(eventsA, fInit.id, "completed")
            assertTrue(File(fDone.getString("save_path")).readBytes().contentEquals(payload))

            // Folder transfer (auto accept on C)
            val folder = File(dirA, "项目资料").apply { mkdirs() }
            File(folder, "sub/空目录").mkdirs()
            File(folder, "readme.txt").writeText("hello folder")
            File(folder, "sub/data.bin").writeBytes(payload.copyOfRange(0, 64 * 1024))
            a.connectPeerManual("127.0.0.1", c.tcpPort)
            val dInit = a.sendFolder("id-c", folder.absolutePath).first()
            val dDone = waitForStatus(eventsC, dInit.id, "completed")
            waitForStatus(eventsA, dInit.id, "completed")
            val savedDir = File(dDone.getString("save_path"))
            assertTrue(File(savedDir, "sub/空目录").isDirectory)
            assertEquals("hello folder", File(savedDir, "readme.txt").readText())
            assertTrue(File(savedDir, "sub/data.bin").readBytes().contentEquals(payload.copyOfRange(0, 64 * 1024)))

            // Custom group sync (A + B only; C excluded)
            val grp = a.createGroup("测试群组", listOf("id-b"))
            assertEquals("测试群组", b.listGroups().firstOrNull { it.id == grp.id }?.name)
            assertTrue(c.listGroups().none { it.id == grp.id })
            val gMsg = a.sendMessage("group:${grp.id}", "群里好")
            assertEquals("sent", gMsg.status)
            assertTrue(eventsB.any { (e, j) -> e == "chat-message" && j.optString("text") == "群里好" && j.optString("group_id") == grp.id })
            assertFalse(eventsC.any { (e, j) -> e == "chat-message" && j.optString("text") == "群里好" })
            b.leaveGroup(grp.id)
            Thread.sleep(150)
            assertEquals(listOf("id-a"), a.listGroups().first { it.id == grp.id }.members)
        } finally {
            a.stop(); b.stop(); c.stop()
            dirA.deleteRecursively(); dirB.deleteRecursively(); dirC.deleteRecursively()
        }
    }

    @Test
    fun testBatchTransferAndGroupCounts() = runBlocking {
        val dirA = tempDir("ba")
        val dirB = tempDir("bb")
        val dirC = tempDir("bc")
        val eventsA = CopyOnWriteArrayList<Pair<String, JSONObject>>()
        val eventsB = CopyOnWriteArrayList<Pair<String, JSONObject>>()
        val eventsC = CopyOnWriteArrayList<Pair<String, JSONObject>>()

        val a = LanDropEngine("ba", "PhoneA", "Android", 0, 0, false, true, null, emptyList(), TempStorageBridge(dirA), onEvent = { e, j -> eventsA.add(e to j) })
        val b = LanDropEngine("bb", "PhoneB", "Android", 0, 0, false, true, null, emptyList(), TempStorageBridge(dirB), onEvent = { e, j -> eventsB.add(e to j) })
        val c = LanDropEngine("bc", "PhoneC", "Android", 0, 0, true, true, null, emptyList(), TempStorageBridge(dirC), onEvent = { e, j -> eventsC.add(e to j) })
        a.start(false); b.start(false); c.start(false)
        try {
            a.connectPeerManual("127.0.0.1", b.tcpPort)
            a.connectPeerManual("127.0.0.1", c.tcpPort)

            // Group chat counts
            val gEvt = a.sendMessage("__all__", "群发计数")
            assertEquals("sent", gEvt.status)
            assertEquals(2, gEvt.deliveredCount)
            assertEquals(2, gEvt.totalCount)
            assertEquals(0, gEvt.offlineCount)

            // Multi-file send -> batch accept all (including late arrivals)
            val f1 = File(dirA, "one.txt").apply { writeText("one") }
            val f2 = File(dirA, "two.txt").apply { writeText("two") }
            val f3 = File(dirA, "three.txt").apply { writeText("three") }
            val batch = a.sendFiles("bb", listOf(f1.absolutePath, f2.absolutePath, f3.absolutePath))
            assertEquals(3, batch.size)
            val batchId = batch[0].batchId
            assertNotNull(batchId)
            batch.forEachIndexed { idx, ev ->
                assertEquals(batchId, ev.batchId)
                assertEquals(idx, ev.batchIndex)
                assertEquals(3, ev.batchTotal)
            }
            waitForStatus(eventsB, batch[0].id, "pending")
            b.respondBatchOffer(batchId!!, true)
            for (ev in batch) {
                val done = waitForStatus(eventsB, ev.id, "completed")
                assertEquals(batchId, done.optString("batch_id"))
                assertEquals(3, done.optInt("batch_total"))
            }

            // Single file group send -> sender gets local batchId & targetCount=2, receiver gets no batchId
            val single = a.sendFiles("__all__", listOf(f1.absolutePath))
            assertEquals(2, single.size)
            val localBid = single[0].batchId
            assertNotNull(localBid)
            assertEquals(localBid, single[1].batchId)
            assertEquals(1, single[0].batchTotal)
            assertEquals(2, single[0].targetCount)
            val cEv = single.first { it.peerId == "bc" }
            val cDone = waitForStatus(eventsC, cEv.id, "completed")
            assertFalse(cDone.has("batch_id"))

            // Cancel batch on sender side
            val cancelBatchList = a.sendFiles("bb", listOf(f1.absolutePath, f2.absolutePath))
            val cancelBid = cancelBatchList[0].batchId!!
            waitForStatus(eventsB, cancelBatchList[0].id, "pending")
            val affected = a.cancelBatch(cancelBid)
            assertTrue(affected >= 1)
            for (ev in cancelBatchList) {
                val cancelled = waitForStatus(eventsA, ev.id, "cancelled")
                assertEquals(cancelBid, cancelled.optString("batch_id"))
            }
        } finally {
            a.stop(); b.stop(); c.stop()
            dirA.deleteRecursively(); dirB.deleteRecursively(); dirC.deleteRecursively()
        }
    }

    @Test
    fun testVpnWireGuardDetectionAndTcpProbe() = runBlocking {
        assertTrue(NetworkUtils.looksVpnTunnel("wcg", "WireGuard Tunnel", "10.8.0.13", false))
        assertTrue(NetworkUtils.looksVpnTunnel("wg0", "wg0", "10.8.0.8", true))
        assertTrue(NetworkUtils.looksVpnTunnel("tun0", "tun0", "100.64.0.2", true))
        assertFalse(NetworkUtils.looksVpnTunnel("tun0", "Clash Meta", "198.18.0.1", true))
        assertFalse(NetworkUtils.looksVpnTunnel("rmnet_data0", "rmnet", "10.12.3.4", true))
        assertFalse(NetworkUtils.looksVpnTunnel("docker0", "docker0", "172.17.0.1", false))

        val wg = NetInterface(
            name = "VPN (wg0)",
            description = "WireGuard Tunnel",
            ip = "10.8.0.13",
            netmask = "255.255.255.255",
            prefixLen = 32,
            broadcast = null,
            isVirtual = true,
            isVpn = true,
            routes = listOf("192.168.1.248/32", "192.168.50.0/24")
        )
        assertTrue(NetworkUtils.sameSubnet("10.8.0.14", wg))
        assertTrue(NetworkUtils.sameSubnet("192.168.1.248", wg))
        assertTrue(NetworkUtils.sameSubnet("192.168.50.10", wg))
        assertFalse(NetworkUtils.sameSubnet("192.168.2.10", wg))

        val targets = NetworkUtils.vpnProbeTargets(wg, setOf("10.8.0.13"))
        assertFalse(targets.contains("10.8.0.13"))
        assertTrue(targets.contains("10.8.0.8"))
        assertTrue(targets.contains("192.168.1.248"))
        assertTrue(targets.contains("192.168.50.1"))

        val dirA = tempDir("vpna")
        val dirB = tempDir("vpnb")
        val a = LanDropEngine("va", "NodeA", "Android", 0, 0, false, true, null, emptyList(), TempStorageBridge(dirA))
        val b = LanDropEngine("vb", "NodeB", "Windows", 0, 0, false, true, null, emptyList(), TempStorageBridge(dirB))
        a.start(false); b.start(false)
        try {
            val found = a.probePeerTcp("127.0.0.1", b.tcpPort, null)
            assertTrue(found)
            val peerB = a.getPeer("vb")
            assertNotNull(peerB)
            assertFalse(peerB!!.manual)
            assertEquals("127.0.0.1", peerB.verifiedIp)
            assertNotNull(b.getPeer("va"))
        } finally {
            a.stop(); b.stop()
            dirA.deleteRecursively(); dirB.deleteRecursively()
        }
    }
}
