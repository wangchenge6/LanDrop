package com.landrop.android

import org.json.JSONArray
import org.json.JSONObject
import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.EOFException
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder

object ProtocolConstants {
    const val MAGIC = "landrop"
    const val PROTOCOL_VERSION = 1
    const val DEFAULT_DISCOVERY_PORT = 45454
    const val DEFAULT_TCP_PORT = 45455
    const val MULTICAST_ADDR = "239.255.77.88"
    const val MAX_FRAME_LEN = 4 * 1024 * 1024
    const val STREAM_CHUNK_SIZE = 256 * 1024
    const val MAX_NAME_CHARS = 48
    const val MAX_FOLDER_ENTRIES = 500_000
    const val APP_VERSION = "0.4.7"
}

data class NetInterface(
    val name: String,
    val description: String,
    val ip: String,
    val netmask: String,
    val prefixLen: Int,
    val broadcast: String?,
    val isVirtual: Boolean,
    val isVpn: Boolean = false,
    val routes: List<String> = emptyList()
) {
    fun toJson(): JSONObject = JSONObject().apply {
        put("name", name)
        put("description", description)
        put("ip", ip)
        put("netmask", netmask)
        put("prefix_len", prefixLen)
        if (broadcast != null) put("broadcast", broadcast) else put("broadcast", JSONObject.NULL)
        put("is_virtual", isVirtual)
        put("is_vpn", isVpn)
        put("routes", JSONArray(routes))
    }
}

data class GroupInfo(
    val id: String,
    val name: String,
    val members: List<String>,
    val memberNames: Map<String, String>,
    val creatorId: String
) {
    fun toJson(): JSONObject = JSONObject().apply {
        put("id", id)
        put("name", name)
        put("members", JSONArray(members))
        val namesObj = JSONObject()
        memberNames.forEach { (k, v) -> namesObj.put(k, v) }
        put("member_names", namesObj)
        put("creator_id", creatorId)
    }

    companion object {
        fun fromJson(obj: JSONObject): GroupInfo {
            val membersArr = obj.optJSONArray("members") ?: JSONArray()
            val members = mutableListOf<String>()
            for (i in 0 until membersArr.length()) {
                val m = membersArr.optString(i, "").trim()
                if (m.isNotEmpty() && !members.contains(m)) members.add(m)
            }
            val namesMap = mutableMapOf<String, String>()
            val namesObj = obj.optJSONObject("member_names")
            if (namesObj != null) {
                val keys = namesObj.keys()
                while (keys.hasNext()) {
                    val k = keys.next()
                    val v = namesObj.optString(k, "")
                    if (v.isNotEmpty()) namesMap[k] = v
                }
            }
            return GroupInfo(
                id = obj.optString("id", ""),
                name = obj.optString("name", "局域网群组"),
                members = members,
                memberNames = namesMap,
                creatorId = obj.optString("creator_id", "")
            )
        }
    }
}

data class PeerInfo(
    val id: String,
    var name: String,
    var os: String,
    var ip: String,
    var ips: List<String>,
    var tcpPort: Int,
    var manual: Boolean,
    var userManual: Boolean = false,
    var verifiedIp: String? = null,
    var lastUdpSrc: String? = null,
    var lastSeenMs: Long = System.currentTimeMillis()
) {
    fun copyPeer(): PeerInfo = copy(ips = ips.toList())

    fun toJson(): JSONObject = JSONObject().apply {
        put("id", id)
        put("name", name)
        put("os", os)
        put("ip", ip)
        put("ips", JSONArray(ips))
        put("tcp_port", tcpPort)
        put("manual", manual)
    }
}

data class ChatEvent(
    val id: String,
    val peerId: String,
    val fromId: String,
    val fromName: String,
    val text: String,
    val isGroup: Boolean,
    val groupId: String?,
    val outgoing: Boolean,
    val timestamp: Long,
    val status: String,
    val error: String?,
    val deliveredCount: Int? = null,
    val totalCount: Int? = null,
    val offlineCount: Int? = null
) {
    fun toJson(): JSONObject = JSONObject().apply {
        put("id", id)
        put("peer_id", peerId)
        put("from_id", fromId)
        put("from_name", fromName)
        put("text", text)
        put("is_group", isGroup)
        if (groupId != null) put("group_id", groupId) else put("group_id", JSONObject.NULL)
        put("outgoing", outgoing)
        put("timestamp", timestamp)
        put("status", status)
        if (error != null) put("error", error) else put("error", JSONObject.NULL)
        if (deliveredCount != null) put("delivered_count", deliveredCount)
        if (totalCount != null) put("total_count", totalCount)
        if (offlineCount != null) put("offline_count", offlineCount)
    }
}

data class TransferEvent(
    val id: String,
    val peerId: String,
    val peerName: String,
    val fromId: String,
    val fromName: String,
    val fileName: String,
    val fileSize: Long,
    val isDir: Boolean,
    val fileCount: Long?,
    val isGroup: Boolean,
    val groupId: String?,
    val outgoing: Boolean,
    var status: String,
    var transferred: Long,
    var speedBps: Long,
    var savePath: String?,
    val timestamp: Long,
    var error: String?,
    val batchId: String? = null,
    val batchIndex: Int? = null,
    val batchTotal: Int? = null,
    val targetCount: Int? = null
) {
    fun toJson(): JSONObject = JSONObject().apply {
        put("id", id)
        put("peer_id", peerId)
        put("peer_name", peerName)
        put("from_id", fromId)
        put("from_name", fromName)
        put("file_name", fileName)
        put("file_size", fileSize)
        put("is_dir", isDir)
        if (fileCount != null) put("file_count", fileCount) else put("file_count", JSONObject.NULL)
        put("is_group", isGroup)
        if (groupId != null) put("group_id", groupId) else put("group_id", JSONObject.NULL)
        put("outgoing", outgoing)
        put("status", status)
        put("transferred", transferred)
        put("speed_bps", speedBps)
        if (savePath != null) put("save_path", savePath) else put("save_path", JSONObject.NULL)
        put("timestamp", timestamp)
        if (error != null) put("error", error) else put("error", JSONObject.NULL)
        if (batchId != null) put("batch_id", batchId)
        if (batchIndex != null) put("batch_index", batchIndex)
        if (batchTotal != null) put("batch_total", batchTotal)
        if (targetCount != null) put("target_count", targetCount)
    }
}

data class OutgoingFileSpec(
    val name: String,
    val size: Long,
    val handle: String
)

data class OutgoingFolderPlan(
    val folderName: String,
    val dirs: List<String>,
    val files: List<Triple<String, String, Long>>, // (relPath, handle, size)
    val totalSize: Long
)

interface ReceivedFileWriter {
    val outputStream: OutputStream
    fun commit(): String
    fun abort()
}

interface ReceivedFolderWriter {
    fun ensureDir(relPath: String)
    fun openFile(relPath: String, fileName: String): OutputStream
    fun commit(): String
    fun abort()
}

interface StorageBridge {
    val displaySaveDir: String
    fun createIncomingFile(fileName: String): ReceivedFileWriter
    fun createIncomingFolder(folderName: String): ReceivedFolderWriter
    fun openOutgoingStream(handle: String): InputStream
    fun inspectOutgoingFile(handle: String): OutgoingFileSpec?
    fun scanOutgoingFolder(handle: String): OutgoingFolderPlan?
}

object FrameCodec {
    fun writeFrame(out: OutputStream, obj: JSONObject) {
        val bytes = obj.toString().toByteArray(Charsets.UTF_8)
        if (bytes.size > ProtocolConstants.MAX_FRAME_LEN) {
            throw IOException("消息内容过大")
        }
        val lenBuf = ByteBuffer.allocate(4).order(ByteOrder.LITTLE_ENDIAN).putInt(bytes.size).array()
        out.write(lenBuf)
        out.write(bytes)
        out.flush()
    }

    fun readFrame(input: InputStream): JSONObject {
        val dis = input as? DataInputStream ?: DataInputStream(input)
        val lenBuf = ByteArray(4)
        try {
            dis.readFully(lenBuf)
        } catch (e: EOFException) {
            throw IOException("early eof", e)
        }
        val len = ByteBuffer.wrap(lenBuf).order(ByteOrder.LITTLE_ENDIAN).int
        if (len <= 0 || len > ProtocolConstants.MAX_FRAME_LEN) {
            throw IOException("非法数据帧长度: $len")
        }
        val body = ByteArray(len)
        try {
            dis.readFully(body)
        } catch (e: EOFException) {
            throw IOException("early eof", e)
        }
        return JSONObject(String(body, Charsets.UTF_8))
    }

    fun readExactToStream(
        input: InputStream,
        output: OutputStream,
        byteCount: Long,
        buf: ByteArray,
        isCancelled: () -> Boolean,
        onProgress: (Long) -> Unit
    ) {
        var remaining = byteCount
        var delta = 0L
        while (remaining > 0) {
            if (isCancelled()) throw CancelledException()
            val want = minOf(remaining, buf.size.toLong()).toInt()
            val n = input.read(buf, 0, want)
            if (n <= 0) throw IOException("连接中断，数据未完整接收")
            output.write(buf, 0, n)
            remaining -= n.toLong()
            delta += n.toLong()
            onProgress(delta)
            delta = 0L
        }
        output.flush()
    }
}

class CancelledException : IOException("已取消")

object PathSanitizer {
    private val WINDOWS_RESERVED = setOf(
        "CON", "PRN", "AUX", "NUL",
        "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9",
        "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9"
    )
    private val INVALID_CHARS = setOf('<', '>', ':', '"', '/', '\\', '|', '?', '*')

    fun sanitizeFilename(raw: String): String {
        val base = raw.split('/', '\\').lastOrNull { it.isNotEmpty() } ?: ""
        val sb = StringBuilder(base.length)
        for (c in base) {
            if (c.code < 0x20 || c.code == 0x7f || c in INVALID_CHARS) {
                sb.append('_')
            } else {
                sb.append(c)
            }
        }
        val cleaned = sb.toString().trim().trimEnd('.').trim()
        if (cleaned.isEmpty() || cleaned == "." || cleaned == "..") return "unnamed_file"

        val dotIdx = cleaned.lastIndexOf('.')
        val (stemRaw, extRaw) = if (dotIdx > 0 && dotIdx + 1 < cleaned.length) {
            cleaned.substring(0, dotIdx) to cleaned.substring(dotIdx + 1)
        } else {
            cleaned to null
        }

        var stem = stemRaw.take(180)
        if (stem.isBlank()) stem = "unnamed_file"
        if (stem.uppercase() in WINDOWS_RESERVED) stem = "_$stem"

        return if (extRaw != null) {
            val ext = extRaw.take(32)
            if (ext.isEmpty()) stem else "$stem.$ext"
        } else {
            stem
        }
    }

    fun sanitizeRelPath(raw: String): List<String> {
        val segments = mutableListOf<String>()
        for (seg in raw.split('/', '\\')) {
            if (seg.isEmpty() || seg == ".") continue
            if (seg == "..") throw IllegalArgumentException("检测到非法的父目录路径")
            val clean = sanitizeFilename(seg)
            if (clean.isEmpty() || clean == "." || clean == "..") {
                throw IllegalArgumentException("检测到非法的路径片段")
            }
            segments.add(clean)
        }
        if (segments.isEmpty()) throw IllegalArgumentException("相对路径不能为空")
        return segments
    }

    fun sanitizeDeviceName(raw: String): String {
        val clean = raw.filter { it.code >= 0x20 && it.code != 0x7f }
            .trim()
            .take(ProtocolConstants.MAX_NAME_CHARS)
        require(clean.isNotEmpty()) { "名称不能为空" }
        return clean
    }

    fun guessMimeType(name: String): String {
        val ext = name.substringAfterLast('.', "").lowercase()
        return when (ext) {
            "png" -> "image/png"
            "jpg", "jpeg" -> "image/jpeg"
            "gif" -> "image/gif"
            "webp" -> "image/webp"
            "bmp" -> "image/bmp"
            "svg" -> "image/svg+xml"
            "mp4", "m4v" -> "video/mp4"
            "mkv" -> "video/x-matroska"
            "webm" -> "video/webm"
            "avi" -> "video/x-msvideo"
            "mov" -> "video/quicktime"
            "mp3" -> "audio/mpeg"
            "wav" -> "audio/wav"
            "flac" -> "audio/flac"
            "ogg" -> "audio/ogg"
            "m4a" -> "audio/mp4"
            "pdf" -> "application/pdf"
            "txt", "log", "md", "csv" -> "text/plain"
            "json" -> "application/json"
            "xml" -> "application/xml"
            "html", "htm" -> "text/html"
            "zip" -> "application/zip"
            "7z" -> "application/x-7z-compressed"
            "rar" -> "application/vnd.rar"
            "tar" -> "application/x-tar"
            "gz" -> "application/gzip"
            "apk" -> "application/vnd.android.package-archive"
            "doc" -> "application/msword"
            "docx" -> "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            "xls" -> "application/vnd.ms-excel"
            "xlsx" -> "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            "ppt" -> "application/vnd.ms-powerpoint"
            "pptx" -> "application/vnd.openxmlformats-officedocument.presentationml.presentation"
            else -> "application/octet-stream"
        }
    }
}
