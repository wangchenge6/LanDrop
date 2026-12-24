package com.landrop.android

import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.provider.OpenableColumns
import androidx.core.content.FileProvider
import androidx.documentfile.provider.DocumentFile
import java.io.BufferedOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.util.UUID

class AndroidStorageBridge(private val context: Context) : StorageBridge {

    override val displaySaveDir: String
        get() = "Download/LanDrop"

    private val legacyBaseDir: File
        get() = File(
            Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
            "LanDrop"
        )

    private fun uniqueFile(dir: File, name: String): File {
        val initial = File(dir, name)
        if (!initial.exists()) return initial
        val dotIdx = name.lastIndexOf('.')
        val (stem, ext) = if (dotIdx > 0 && dotIdx + 1 < name.length) {
            name.substring(0, dotIdx) to name.substring(dotIdx + 1)
        } else {
            name to null
        }
        for (i in 1..100_000) {
            val candName = if (ext != null) "$stem ($i).$ext" else "$stem ($i)"
            val cand = File(dir, candName)
            if (!cand.exists()) return cand
        }
        return File(dir, "${UUID.randomUUID()}_$name")
    }

    private fun uniqueDir(parent: File, name: String): File {
        val initial = File(parent, name)
        if (!initial.exists()) return initial
        for (i in 1..100_000) {
            val cand = File(parent, "$name ($i)")
            if (!cand.exists()) return cand
        }
        return File(parent, "${UUID.randomUUID()}_$name")
    }

    private fun uniqueFolderSuffix(): String {
        val ts = (System.currentTimeMillis() / 1000L).toString().takeLast(6)
        return ts
    }

    override fun createIncomingFile(fileName: String): ReceivedFileWriter {
        val safeName = PathSanitizer.sanitizeFilename(fileName)
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            createMediaStoreFileWriter(safeName, "${Environment.DIRECTORY_DOWNLOADS}/LanDrop")
        } else {
            createLegacyFileWriter(safeName)
        }
    }

    private fun createMediaStoreFileWriter(fileName: String, relativeDir: String): ReceivedFileWriter {
        val resolver = context.contentResolver
        val relPath = relativeDir.trimEnd('/') + "/"
        val mime = PathSanitizer.guessMimeType(fileName)
        val values = ContentValues().apply {
            put(MediaStore.Downloads.DISPLAY_NAME, fileName)
            put(MediaStore.Downloads.MIME_TYPE, mime)
            put(MediaStore.Downloads.RELATIVE_PATH, relPath)
            put(MediaStore.Downloads.IS_PENDING, 1)
        }
        val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
            ?: throw IOException("无法在下载目录创建文件")
        val rawOut = resolver.openOutputStream(uri)
            ?: run {
                try { resolver.delete(uri, null, null) } catch (_: Exception) {}
                throw IOException("无法打开输出流")
            }
        val out = BufferedOutputStream(rawOut, ProtocolConstants.STREAM_CHUNK_SIZE)
        return object : ReceivedFileWriter {
            override val outputStream: OutputStream = out
            override fun commit(): String {
                try { out.flush() } catch (_: Exception) {}
                try { out.close() } catch (_: Exception) {}
                val done = ContentValues().apply {
                    put(MediaStore.Downloads.IS_PENDING, 0)
                }
                resolver.update(uri, done, null, null)
                return uri.toString()
            }

            override fun abort() {
                try { out.close() } catch (_: Exception) {}
                try { resolver.delete(uri, null, null) } catch (_: Exception) {}
            }
        }
    }

    private fun createLegacyFileWriter(safeName: String): ReceivedFileWriter {
        val dir = legacyBaseDir
        if (!dir.exists() && !dir.mkdirs()) throw IOException("无法创建下载目录")
        val partFile = File(dir, ".landrop-${UUID.randomUUID()}.part")
        val out = BufferedOutputStream(FileOutputStream(partFile), ProtocolConstants.STREAM_CHUNK_SIZE)
        return object : ReceivedFileWriter {
            override val outputStream: OutputStream = out
            override fun commit(): String {
                try { out.flush() } catch (_: Exception) {}
                try { out.close() } catch (_: Exception) {}
                val dest = uniqueFile(dir, safeName)
                if (!partFile.renameTo(dest)) {
                    partFile.copyTo(dest, overwrite = true)
                    partFile.delete()
                }
                try {
                    MediaScannerConnection.scanFile(context, arrayOf(dest.absolutePath), null, null)
                } catch (_: Exception) {}
                return try {
                    FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", dest).toString()
                } catch (_: Exception) {
                    dest.absolutePath
                }
            }

            override fun abort() {
                try { out.close() } catch (_: Exception) {}
                try { partFile.delete() } catch (_: Exception) {}
            }
        }
    }

    override fun createIncomingFolder(folderName: String): ReceivedFolderWriter {
        val safeName = PathSanitizer.sanitizeFilename(folderName)
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            createMediaStoreFolderWriter(safeName)
        } else {
            createLegacyFolderWriter(safeName)
        }
    }

    private fun createMediaStoreFolderWriter(safeName: String): ReceivedFolderWriter {
        val resolver = context.contentResolver
        // Avoid merging into an unrelated existing folder when names repeat.
        val rootFolder = "$safeName-${uniqueFolderSuffix()}"
        val baseRel = "${Environment.DIRECTORY_DOWNLOADS}/LanDrop/$rootFolder"
        val createdUris = mutableListOf<Uri>()
        var openStream: OutputStream? = null

        return object : ReceivedFolderWriter {
            override fun ensureDir(relPath: String) {
                // MediaStore automatically creates parent folders when files are inserted.
            }

            override fun openFile(relPath: String, fileName: String): OutputStream {
                val segs = relPath.split('/').filter { it.isNotEmpty() }
                val parentRel = if (segs.size > 1) {
                    "$baseRel/${segs.dropLast(1).joinToString("/")}/"
                } else {
                    "$baseRel/"
                }
                val cleanName = PathSanitizer.sanitizeFilename(fileName)
                val values = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, cleanName)
                    put(MediaStore.Downloads.MIME_TYPE, PathSanitizer.guessMimeType(cleanName))
                    put(MediaStore.Downloads.RELATIVE_PATH, parentRel)
                    put(MediaStore.Downloads.IS_PENDING, 1)
                }
                val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                    ?: throw IOException("无法创建文件 $cleanName")
                createdUris.add(uri)
                val raw = resolver.openOutputStream(uri)
                    ?: throw IOException("无法写入文件 $cleanName")
                val bos = BufferedOutputStream(raw, ProtocolConstants.STREAM_CHUNK_SIZE)
                openStream = bos
                return bos
            }

            override fun commit(): String {
                try { openStream?.close() } catch (_: Exception) {}
                openStream = null
                val done = ContentValues().apply {
                    put(MediaStore.Downloads.IS_PENDING, 0)
                }
                for (uri in createdUris) {
                    try { resolver.update(uri, done, null, null) } catch (_: Exception) {}
                }
                return "folder:$baseRel"
            }

            override fun abort() {
                try { openStream?.close() } catch (_: Exception) {}
                openStream = null
                for (uri in createdUris) {
                    try { resolver.delete(uri, null, null) } catch (_: Exception) {}
                }
                createdUris.clear()
            }
        }
    }

    private fun createLegacyFolderWriter(safeName: String): ReceivedFolderWriter {
        val base = legacyBaseDir
        if (!base.exists() && !base.mkdirs()) throw IOException("无法创建下载目录")
        val staging = File(base, ".landrop-dir-${UUID.randomUUID()}.part")
        if (!staging.mkdirs()) throw IOException("无法创建临时目录")

        return object : ReceivedFolderWriter {
            override fun ensureDir(relPath: String) {
                val segs = PathSanitizer.sanitizeRelPath(relPath)
                var cur = staging
                for (s in segs) cur = File(cur, s)
                cur.mkdirs()
            }

            override fun openFile(relPath: String, fileName: String): OutputStream {
                val segs = PathSanitizer.sanitizeRelPath(relPath)
                var cur = staging
                for (s in segs) cur = File(cur, s)
                cur.parentFile?.mkdirs()
                return BufferedOutputStream(FileOutputStream(cur), ProtocolConstants.STREAM_CHUNK_SIZE)
            }

            override fun commit(): String {
                val dest = uniqueDir(base, safeName)
                if (!staging.renameTo(dest)) {
                    staging.copyRecursively(dest, overwrite = true)
                    staging.deleteRecursively()
                }
                try {
                    MediaScannerConnection.scanFile(context, arrayOf(dest.absolutePath), null, null)
                } catch (_: Exception) {}
                return "folder:${dest.absolutePath}"
            }

            override fun abort() {
                try { staging.deleteRecursively() } catch (_: Exception) {}
            }
        }
    }

    override fun openOutgoingStream(handle: String): InputStream {
        return if (handle.startsWith("content://") || handle.startsWith("file://")) {
            val uri = Uri.parse(handle)
            context.contentResolver.openInputStream(uri)
                ?: throw IOException("无法读取所选文件")
        } else {
            FileInputStream(File(handle))
        }
    }

    override fun inspectOutgoingFile(handle: String): OutgoingFileSpec? {
        if (handle.startsWith("content://") || handle.startsWith("file://")) {
            val uri = Uri.parse(handle)
            var name: String? = null
            var size = -1L
            var cursor: Cursor? = null
            try {
                cursor = context.contentResolver.query(
                    uri,
                    arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE),
                    null, null, null
                )
                if (cursor != null && cursor.moveToFirst()) {
                    val nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    val sizeIdx = cursor.getColumnIndex(OpenableColumns.SIZE)
                    if (nameIdx >= 0 && !cursor.isNull(nameIdx)) name = cursor.getString(nameIdx)
                    if (sizeIdx >= 0 && !cursor.isNull(sizeIdx)) size = cursor.getLong(sizeIdx)
                }
            } catch (_: Exception) {
            } finally {
                cursor?.close()
            }
            if (size < 0) {
                try {
                    context.contentResolver.openAssetFileDescriptor(uri, "r")?.use { afd ->
                        if (afd.length >= 0) size = afd.length
                    }
                } catch (_: Exception) {}
            }
            if (size < 0) return null
            val finalName = PathSanitizer.sanitizeFilename(
                name ?: uri.lastPathSegment?.substringAfterLast('/') ?: "unnamed_file"
            )
            return OutgoingFileSpec(finalName, size, handle)
        } else {
            val f = File(handle)
            if (!f.exists() || !f.isFile) return null
            return OutgoingFileSpec(f.name, f.length(), handle)
        }
    }

    override fun scanOutgoingFolder(handle: String): OutgoingFolderPlan? {
        val treeUri = Uri.parse(handle)
        val root = DocumentFile.fromTreeUri(context, treeUri) ?: return null
        if (!root.exists() || !root.isDirectory) return null
        val folderName = PathSanitizer.sanitizeFilename(root.name ?: "folder")
        val dirs = mutableListOf<String>()
        val files = mutableListOf<Triple<String, String, Long>>()
        var totalSize = 0L

        fun walk(dir: DocumentFile, prefix: String) {
            for (child in dir.listFiles()) {
                val childName = child.name ?: continue
                val rel = if (prefix.isEmpty()) childName else "$prefix/$childName"
                if (child.isDirectory) {
                    dirs.add(rel)
                    walk(child, rel)
                } else if (child.isFile) {
                    val sz = child.length().coerceAtLeast(0L)
                    totalSize += sz
                    files.add(Triple(rel, child.uri.toString(), sz))
                }
                if (dirs.size + files.size > ProtocolConstants.MAX_FOLDER_ENTRIES) {
                    throw IOException("文件夹条目数量超过上限")
                }
            }
        }

        walk(root, "")
        dirs.sort()
        files.sortBy { it.first }
        return OutgoingFolderPlan(folderName, dirs, files, totalSize)
    }
}
