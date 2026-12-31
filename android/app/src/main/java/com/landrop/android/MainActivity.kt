package com.landrop.android

import android.Manifest
import android.annotation.SuppressLint
import android.app.DownloadManager
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.IBinder
import android.provider.DocumentsContract
import android.provider.OpenableColumns
import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import androidx.webkit.WebViewAssetLoader
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.UUID

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private val uiScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var service: LanDropService? = null
    private var bound = false
    private var pendingOpenRoomId: String? = null
    private var pendingPickRoomId: String? = null
    private var pendingCameraRoomId: String? = null
    private var pendingCameraPath: String? = null
    private var pageReady = false
    private val pendingShareItems = mutableListOf<JSONObject>()
    private var pendingShareText: String? = null

    private val eventForwarder: (String, JSONObject) -> Unit = { event, payload ->
        pushEventToJs(event, payload.toString())
    }

    private val serviceConn = object : ServiceConnection {
        override fun onServiceConnected(name: ComponentName?, binder: IBinder?) {
            val svc = (binder as? LanDropService.LocalBinder)?.getService() ?: return
            service = svc
            bound = true
            svc.uiInForeground = true
            svc.addEventListener(eventForwarder)
            if (pageReady) {
                pushEventToJs("service-ready", "{}")
                pendingOpenRoomId?.let { rid ->
                    pendingOpenRoomId = null
                    pushEventToJs("open-room", JSONObject().put("roomId", rid).toString())
                }
            }
        }

        override fun onServiceDisconnected(name: ComponentName?) {
            service?.removeEventListener(eventForwarder)
            service = null
            bound = false
        }
    }

    private val permLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { }

    private val pickFilesLauncher = registerForActivityResult(
        ActivityResultContracts.OpenMultipleDocuments()
    ) { uris ->
        val roomId = pendingPickRoomId
        pendingPickRoomId = null
        if (uris.isNullOrEmpty() || roomId == null) return@registerForActivityResult
        val eng = service?.engine ?: return@registerForActivityResult
        uiScope.launch {
            try {
                val handles = uris.map { uri ->
                    try {
                        contentResolver.takePersistableUriPermission(
                            uri, Intent.FLAG_GRANT_READ_URI_PERMISSION
                        )
                    } catch (_: Exception) {}
                    uri.toString()
                }
                val created = eng.sendFiles(roomId, handles)
                val arr = JSONArray()
                created.forEach { arr.put(it.toJson()) }
                pushEventToJs("transfers-created", JSONObject().put("roomId", roomId).put("list", arr).toString())
            } catch (e: Exception) {
                pushEventToJs("toast", JSONObject().put("msg", e.message ?: "发送文件失败").put("kind", "error").toString())
            }
        }
    }

    private val takePictureLauncher = registerForActivityResult(
        ActivityResultContracts.TakePicture()
    ) { ok ->
        val roomId = pendingCameraRoomId
        val path = pendingCameraPath
        pendingCameraRoomId = null
        pendingCameraPath = null
        if (!ok || roomId == null || path == null) return@registerForActivityResult
        val photo = File(path)
        if (!photo.exists() || photo.length() == 0L) {
            pushEventToJs("toast", JSONObject().put("msg", "拍照失败，请重试").put("kind", "error").toString())
            return@registerForActivityResult
        }
        val eng = service?.engine ?: return@registerForActivityResult
        uiScope.launch {
            try {
                val created = eng.sendFiles(roomId, listOf(photo.absolutePath))
                if (created.isEmpty()) {
                    pushEventToJs("toast", JSONObject().put("msg", "照片发送失败").put("kind", "error").toString())
                    return@launch
                }
                val arr = JSONArray()
                created.forEach { arr.put(it.toJson()) }
                pushEventToJs("transfers-created", JSONObject().put("roomId", roomId).put("list", arr).toString())
            } catch (e: Exception) {
                pushEventToJs("toast", JSONObject().put("msg", e.message ?: "发送照片失败").put("kind", "error").toString())
            }
        }
    }

    private val pickFolderLauncher = registerForActivityResult(
        ActivityResultContracts.OpenDocumentTree()
    ) { treeUri ->
        val roomId = pendingPickRoomId
        pendingPickRoomId = null
        if (treeUri == null || roomId == null) return@registerForActivityResult
        val eng = service?.engine ?: return@registerForActivityResult
        uiScope.launch {
            try {
                try {
                    contentResolver.takePersistableUriPermission(
                        treeUri, Intent.FLAG_GRANT_READ_URI_PERMISSION
                    )
                } catch (_: Exception) {}
                val created = eng.sendFolder(roomId, treeUri.toString())
                val arr = JSONArray()
                created.forEach { arr.put(it.toJson()) }
                pushEventToJs("transfers-created", JSONObject().put("roomId", roomId).put("list", arr).toString())
            } catch (e: Exception) {
                pushEventToJs("toast", JSONObject().put("msg", e.message ?: "发送文件夹失败").put("kind", "error").toString())
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        pendingOpenRoomId = intent?.getStringExtra(NotificationHelper.EXTRA_ROOM_ID)
        handleShareIntent(intent)
        requestNeededPermissions()

        val svcIntent = Intent(this, LanDropService::class.java)
        ContextCompat.startForegroundService(this, svcIntent)
        bindService(svcIntent, serviceConn, Context.BIND_AUTO_CREATE)

        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = true
            settings.mediaPlaybackRequiresUserGesture = false
            settings.cacheMode = WebSettings.LOAD_NO_CACHE
            settings.textZoom = 100
            overScrollMode = WebView.OVER_SCROLL_NEVER

            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(
                    view: WebView,
                    request: WebResourceRequest
                ): WebResourceResponse? = assetLoader.shouldInterceptRequest(request.url)

                override fun onPageFinished(view: WebView?, url: String?) {
                    super.onPageFinished(view, url)
                    pageReady = true
                    if (service != null) {
                        pushEventToJs("service-ready", "{}")
                        pendingOpenRoomId?.let { rid ->
                            pendingOpenRoomId = null
                            pushEventToJs("open-room", JSONObject().put("roomId", rid).toString())
                        }
                    }
                    flushShareIfReady()
                }
            }
            addJavascriptInterface(LanDropJsBridge(), "LanDropNative")
        }

        setContentView(webView)
        webView.loadUrl("https://appassets.androidplatform.net/assets/ui/index.html")

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                webView.evaluateJavascript("window.__handleAndroidBack && window.__handleAndroidBack()") { result ->
                    if (result != "true") {
                        moveTaskToBack(true)
                    }
                }
            }
        })
    }

    private fun requestNeededPermissions() {
        val perms = mutableListOf<String>()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED
            ) {
                perms.add(Manifest.permission.POST_NOTIFICATIONS)
            }
        }
        if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.P) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.WRITE_EXTERNAL_STORAGE)
                != PackageManager.PERMISSION_GRANTED
            ) {
                perms.add(Manifest.permission.WRITE_EXTERNAL_STORAGE)
            }
        }
        if (perms.isNotEmpty()) {
            permLauncher.launch(perms.toTypedArray())
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val rid = intent.getStringExtra(NotificationHelper.EXTRA_ROOM_ID)
        if (!rid.isNullOrBlank()) {
            if (pageReady) {
                pushEventToJs("open-room", JSONObject().put("roomId", rid).toString())
            } else {
                pendingOpenRoomId = rid
            }
        }
        handleShareIntent(intent)
    }

    // ---------- 从系统分享进入（ACTION_SEND / ACTION_SEND_MULTIPLE） ----------

    private fun handleShareIntent(intent: Intent?) {
        if (intent == null) return
        val action = intent.action
        if (action != Intent.ACTION_SEND && action != Intent.ACTION_SEND_MULTIPLE) return

        val uris = mutableListOf<Uri>()
        val clip = intent.clipData
        if (clip != null) {
            for (i in 0 until clip.itemCount) {
                clip.getItemAt(i)?.uri?.let { uris.add(it) }
            }
        }
        if (uris.isEmpty()) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)?.let { uris.add(it) }
            } else {
                @Suppress("DEPRECATION")
                (intent.getParcelableExtra(Intent.EXTRA_STREAM) as? Uri)?.let { uris.add(it) }
            }
        }
        val sharedText = intent.getStringExtra(Intent.EXTRA_TEXT)?.trim()?.takeIf { it.isNotEmpty() }

        if (uris.isEmpty() && sharedText == null) return

        uiScope.launch {
            val items = mutableListOf<JSONObject>()
            uris.forEachIndexed { index, uri ->
                val item = try {
                    copySharedUriToCache(uri, index)
                } catch (e: Exception) {
                    null
                }
                if (item != null) items.add(item)
            }
            runOnUiThread {
                pendingShareItems.addAll(items)
                if (sharedText != null) pendingShareText = sharedText
                flushShareIfReady()
            }
        }
    }

    private fun flushShareIfReady() {
        if (pendingShareItems.isEmpty() && pendingShareText == null) return
        if (!pageReady) return
        val arr = JSONArray()
        pendingShareItems.forEach { arr.put(it) }
        val payload = JSONObject()
            .put("items", arr)
            .put("text", pendingShareText ?: "")
        pendingShareItems.clear()
        pendingShareText = null
        pushEventToJs("share-incoming", payload.toString())
    }

    private fun copySharedUriToCache(uri: Uri, index: Int): JSONObject? {
        val displayName = queryDisplayName(uri)
        val dir = File(cacheDir, "share").apply { mkdirs() }
        val rawName = displayName?.takeIf { it.isNotBlank() } ?: "共享文件_${System.currentTimeMillis()}_$index"
        val safeName = rawName.replace(Regex("[\\\\/:*?\"<>|]"), "_")
        var target = File(dir, safeName)
        if (target.exists()) {
            val dot = safeName.lastIndexOf('.')
            val base = if (dot > 0) safeName.substring(0, dot) else safeName
            val ext = if (dot > 0) safeName.substring(dot) else ""
            var n = 1
            while (target.exists()) {
                target = File(dir, "$base($n)$ext")
                n += 1
            }
        }
        val input = contentResolver.openInputStream(uri) ?: return null
        input.use { ins ->
            target.outputStream().use { out -> ins.copyTo(out) }
        }
        if (!target.exists() || target.length() == 0L) return null
        return JSONObject()
            .put("path", target.absolutePath)
            .put("name", target.name)
            .put("size", target.length())
    }

    private fun queryDisplayName(uri: Uri): String? {
        return try {
            contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
                if (c.moveToFirst()) {
                    val idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (idx >= 0) c.getString(idx) else null
                } else {
                    null
                }
            }
        } catch (_: Exception) {
            uri.lastPathSegment
        }
    }

    // ---------- 应用内更新（下载 APK 并调起系统安装器） ----------

    /**
     * 读取 GitHub API 文本：优先走系统代理（Wi-Fi 代理 / 本地代理应用），失败再回退直连。
     */
    private fun httpGetText(url: String): String {
        if (!url.startsWith("https://api.github.com/")) {
            throw IllegalArgumentException("地址不在允许范围内")
        }
        var lastErr: Exception? = null
        try {
            return readUrlText(url, true)
        } catch (e: Exception) {
            lastErr = e
        }
        try {
            return readUrlText(url, false)
        } catch (e: Exception) {
            lastErr = e
        }
        throw lastErr ?: IllegalStateException("网络请求失败")
    }

    private fun readUrlText(url: String, useSystemProxy: Boolean): String {
        val raw = java.net.URL(url)
        val conn = (if (useSystemProxy) raw.openConnection() else raw.openConnection(java.net.Proxy.NO_PROXY)) as java.net.HttpURLConnection
        conn.connectTimeout = 8_000
        conn.readTimeout = 20_000
        conn.instanceFollowRedirects = true
        conn.setRequestProperty("Accept", "application/vnd.github+json")
        conn.setRequestProperty("User-Agent", "LanDrop-Android")
        try {
            conn.connect()
            val code = conn.responseCode
            if (code !in 200..299) throw IllegalStateException("HTTP $code")
            return conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
        } finally {
            runCatching { conn.disconnect() }
        }
    }

    private fun downloadApk(url: String, fileName: String, version: String): File {
        val dir = File(cacheDir, "updates").apply { mkdirs() }
        dir.listFiles()?.forEach { runCatching { it.delete() } }
        val safeName = fileName.replace(Regex("[^A-Za-z0-9._-]"), "_").ifBlank {
            "LanDrop-${version.ifBlank { "update" }}.apk"
        }
        val target = File(dir, if (safeName.endsWith(".apk", true)) safeName else "$safeName.apk")
        var lastErr: Exception? = null
        // 先走系统代理（Wi-Fi 代理 / 本地代理应用），失败再回退直连
        for (useSystemProxy in listOf(true, false)) {
            try {
                if (target.exists()) target.delete()
                val raw = java.net.URL(url)
                val conn = (if (useSystemProxy) raw.openConnection() else raw.openConnection(java.net.Proxy.NO_PROXY)) as java.net.HttpURLConnection
                conn.connectTimeout = 20_000
                conn.readTimeout = 60_000
                conn.instanceFollowRedirects = true
                conn.setRequestProperty("User-Agent", "LanDrop-Android")
                try {
                    conn.connect()
                    if (conn.responseCode !in 200..299) {
                        throw IllegalStateException("下载失败（HTTP ${conn.responseCode}）")
                    }
                    conn.inputStream.use { ins -> target.outputStream().use { out -> ins.copyTo(out) } }
                } finally {
                    runCatching { conn.disconnect() }
                }
                if (!target.exists() || target.length() < 100_000L) {
                    throw IllegalStateException("安装包下载不完整，请重试")
                }
                return target
            } catch (e: Exception) {
                lastErr = e
            }
        }
        throw lastErr ?: IllegalStateException("下载安装包失败")
    }

    private fun startApkInstall(apk: File) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !packageManager.canRequestPackageInstalls()) {
            pushEventToJs(
                "toast",
                JSONObject().put("msg", "请先允许 LanDrop 安装未知来源应用，再点一次更新")
                    .put("kind", "info").toString()
            )
            try {
                startActivity(
                    Intent(
                        android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:$packageName")
                    ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                )
            } catch (_: Exception) {}
            return
        }
        try {
            val uri = androidx.core.content.FileProvider.getUriForFile(this, "$packageName.fileprovider", apk)
            startActivity(
                Intent(Intent.ACTION_VIEW).apply {
                    setDataAndType(uri, "application/vnd.android.package-archive")
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
                }
            )
        } catch (e: Exception) {
            pushEventToJs(
                "toast",
                JSONObject().put("msg", "启动安装失败：${e.message}").put("kind", "error").toString()
            )
        }
    }

    override fun onResume() {
        super.onResume()
        service?.uiInForeground = true
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        val night = (newConfig.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
        pushEventToJs("system-theme", JSONObject().put("theme", if (night) "dark" else "light").toString())
    }

    private fun currentSystemTheme(): String {
        val night = (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
        return if (night) "dark" else "light"
    }

    private fun applySystemBars(dark: Boolean) {
        val bg = if (dark) 0xFF111A2C.toInt() else 0xFFFFFFFF.toInt()
        window.statusBarColor = bg
        window.navigationBarColor = bg
        WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = !dark
            isAppearanceLightNavigationBars = !dark
        }
    }

    override fun onPause() {
        service?.uiInForeground = false
        super.onPause()
    }

    override fun onDestroy() {
        if (bound) {
            service?.removeEventListener(eventForwarder)
            try { unbindService(serviceConn) } catch (_: Exception) {}
            bound = false
        }
        uiScope.cancel()
        super.onDestroy()
    }

    private fun pushEventToJs(event: String, payloadJson: String) {
        val safeEvent = JSONObject.quote(event)
        val safePayload = JSONObject.quote(payloadJson)
        runOnUiThread {
            if (::webView.isInitialized) {
                webView.evaluateJavascript("window.__onBridgeEvent && window.__onBridgeEvent($safeEvent, $safePayload)", null)
            }
        }
    }

    private fun replyToJs(reqId: String, ok: Boolean, dataJson: String) {
        val safeReq = JSONObject.quote(reqId)
        val safeData = JSONObject.quote(dataJson)
        runOnUiThread {
            if (::webView.isInitialized) {
                webView.evaluateJavascript("window.__onBridgeResult && window.__onBridgeResult($safeReq, $ok, $safeData)", null)
            }
        }
    }

    private fun openDownloadsFolder() {
        try {
            val uri = Uri.parse("content://com.android.externalstorage.documents/document/primary%3ADownload%2FLanDrop")
            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, DocumentsContract.Document.MIME_TYPE_DIR)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            startActivity(intent)
            return
        } catch (_: Exception) {}

        try {
            val intent = Intent(DownloadManager.ACTION_VIEW_DOWNLOADS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(intent)
        } catch (_: Exception) {
            pushEventToJs("toast", JSONObject().put("msg", "请打开系统“文件管理 -> Download/LanDrop”查看").put("kind", "info").toString())
        }
    }

    private fun openFileLocation(path: String) {
        if (path.startsWith("folder:")) {
            val raw = path.removePrefix("folder:")
            if (raw.startsWith("Download")) {
                try {
                    val encoded = Uri.encode(raw, "")
                    val uri = Uri.parse("content://com.android.externalstorage.documents/document/primary%3A$encoded")
                    val intent = Intent(Intent.ACTION_VIEW).apply {
                        setDataAndType(uri, DocumentsContract.Document.MIME_TYPE_DIR)
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    }
                    startActivity(intent)
                    return
                } catch (_: Exception) {}
            }
            openDownloadsFolder()
            return
        }
        if (path.startsWith("content://com.android.externalstorage.documents/document/")) {
            val idx = path.lastIndexOf("%2F")
            if (idx > 0) {
                try {
                    val parentUri = Uri.parse(path.substring(0, idx))
                    val intent = Intent(Intent.ACTION_VIEW).apply {
                        setDataAndType(parentUri, DocumentsContract.Document.MIME_TYPE_DIR)
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    }
                    startActivity(intent)
                    return
                } catch (_: Exception) {}
            }
        }
        if (path.startsWith(cacheDir.absolutePath)) {
            pushEventToJs("toast", JSONObject().put("msg", "该文件来自临时分享缓存，可直接点击「打开」查看").put("kind", "info").toString())
            return
        }
        openDownloadsFolder()
    }

    private fun openSavedPath(path: String) {
        if (path.isBlank() || path.startsWith("folder:")) {
            openFileLocation(path)
            return
        }
        try {
            val uri = when {
                path.startsWith("content://") -> Uri.parse(path)
                path.startsWith("file://") -> {
                    val f = File(Uri.parse(path).path ?: path.removePrefix("file://"))
                    androidx.core.content.FileProvider.getUriForFile(this, "$packageName.fileprovider", f)
                }
                else -> {
                    val f = File(path)
                    androidx.core.content.FileProvider.getUriForFile(this, "$packageName.fileprovider", f)
                }
            }
            val mime = contentResolver.getType(uri) ?: PathSanitizer.guessMimeType(path)
            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, mime)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(Intent.createChooser(intent, "打开文件"))
        } catch (_: Exception) {
            openDownloadsFolder()
        }
    }

    private fun mediaKindOfPath(path: String): String? {
        val clean = path.substringBefore('?').substringBefore('#')
        val ext = clean.substringAfterLast('.', "").lowercase()
        return when (ext) {
            "png", "jpg", "jpeg", "gif", "webp", "bmp", "heic", "heif", "avif" -> "image"
            "mp4", "mkv", "avi", "mov", "wmv", "flv", "webm", "m4v", "3gp" -> "video"
            else -> null
        }
    }

    private fun calcMediaSampleSize(width: Int, height: Int, maxDim: Int): Int {
        var sample = 1
        val limit = maxDim * 2
        while ((width / sample) > limit || (height / sample) > limit) {
            sample *= 2
        }
        return sample
    }

    private fun decodeImageThumbnail(path: String, maxDim: Int): Bitmap? {
        if (path.startsWith("content://")) {
            val uri = Uri.parse(path)
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
            val opts = BitmapFactory.Options().apply {
                inSampleSize = calcMediaSampleSize(bounds.outWidth, bounds.outHeight, maxDim)
            }
            return contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, opts) }
        }
        val file = File(path)
        if (!file.isFile) return null
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(path, bounds)
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
        val opts = BitmapFactory.Options().apply {
            inSampleSize = calcMediaSampleSize(bounds.outWidth, bounds.outHeight, maxDim)
        }
        return BitmapFactory.decodeFile(path, opts)
    }

    private fun scaleBitmapToMax(src: Bitmap, maxDim: Int): Bitmap {
        val w = src.width
        val h = src.height
        val maxSide = maxOf(w, h)
        if (maxSide <= maxDim || maxSide <= 0) return src
        val ratio = maxDim.toFloat() / maxSide.toFloat()
        val nw = (w * ratio).toInt().coerceAtLeast(1)
        val nh = (h * ratio).toInt().coerceAtLeast(1)
        return Bitmap.createScaledBitmap(src, nw, nh, true)
    }

    private fun extractVideoFrame(path: String): Bitmap? {
        val mmr = MediaMetadataRetriever()
        return try {
            if (path.startsWith("content://")) {
                mmr.setDataSource(this, Uri.parse(path))
            } else {
                val file = File(path)
                if (!file.isFile) return null
                mmr.setDataSource(path)
            }
            mmr.getFrameAtTime(0L, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
                ?: mmr.getFrameAtTime()
        } catch (_: Exception) {
            null
        } finally {
            try { mmr.release() } catch (_: Exception) {}
        }
    }

    private fun mediaThumbDataUrl(path: String, maxDim: Int): String? {
        if (path.isBlank()) return null
        val kind = mediaKindOfPath(path) ?: return null
        val raw = if (kind == "video") extractVideoFrame(path) else decodeImageThumbnail(path, maxDim)
        val bmp = raw ?: return null
        val scaled = try {
            scaleBitmapToMax(bmp, maxDim)
        } catch (_: Exception) {
            bmp
        }
        return try {
            val out = ByteArrayOutputStream()
            val ok = scaled.compress(Bitmap.CompressFormat.JPEG, 82, out)
            if (!ok || out.size() == 0) null
            else "data:image/jpeg;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
        } catch (_: Exception) {
            null
        } finally {
            try { if (scaled !== bmp) scaled.recycle() } catch (_: Exception) {}
            try { bmp.recycle() } catch (_: Exception) {}
        }
    }

    inner class LanDropJsBridge {
        @JavascriptInterface
        fun call(reqId: String, method: String, argsJson: String) {
            uiScope.launch {
                val eng = service?.engine
                try {
                    val args = if (argsJson.isBlank()) JSONObject() else JSONObject(argsJson)
                    if (method == "minimize_app") {
                        runOnUiThread { moveTaskToBack(true) }
                        replyToJs(reqId, true, "{}")
                        return@launch
                    }
                    if (method == "quit_app") {
                        runOnUiThread {
                            stopService(Intent(this@MainActivity, LanDropService::class.java))
                            finishAffinity()
                        }
                        replyToJs(reqId, true, "{}")
                        return@launch
                    }
                    if (method == "open_save_dir") {
                        runOnUiThread { openDownloadsFolder() }
                        replyToJs(reqId, true, "{}")
                        return@launch
                    }
                    if (method == "open_file") {
                        val p = args.optString("path", "")
                        runOnUiThread { openSavedPath(p) }
                        replyToJs(reqId, true, "{}")
                        return@launch
                    }
                    if (method == "reveal_in_folder") {
                        val p = args.optString("path", "")
                        runOnUiThread { openFileLocation(p) }
                        replyToJs(reqId, true, "{}")
                        return@launch
                    }
                    if (method == "get_system_theme") {
                        replyToJs(reqId, true, JSONObject.quote(currentSystemTheme()))
                        return@launch
                    }
                    if (method == "set_ui_theme") {
                        val dark = args.optBoolean("dark", false)
                        runOnUiThread { applySystemBars(dark) }
                        replyToJs(reqId, true, "{}")
                        return@launch
                    }
                    if (method == "copy_text") {
                        val text = args.optString("text", "")
                        runOnUiThread {
                            val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                            cm.setPrimaryClip(ClipData.newPlainText("LanDrop", text))
                        }
                        replyToJs(reqId, true, "{}")
                        return@launch
                    }
                    if (method == "read_clipboard_image") {
                        val res = readClipboardImageOrText()
                        replyToJs(reqId, true, res.toString())
                        return@launch
                    }
                    if (method == "pick_files") {
                        pendingPickRoomId = args.optString("room_id")
                        runOnUiThread { pickFilesLauncher.launch(arrayOf("*/*")) }
                        replyToJs(reqId, true, "{}")
                        return@launch
                    }
                    if (method == "pick_folder") {
                        pendingPickRoomId = args.optString("room_id")
                        runOnUiThread { pickFolderLauncher.launch(null) }
                        replyToJs(reqId, true, "{}")
                        return@launch
                    }
                    if (method == "open_url") {
                        val url = args.optString("url", "").trim()
                        if (!url.startsWith("https://") && !url.startsWith("http://")) {
                            replyToJs(reqId, false, JSONObject.quote("只允许打开 http/https 链接"))
                            return@launch
                        }
                        runOnUiThread {
                            try {
                                startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
                                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                                })
                            } catch (_: Exception) {}
                        }
                        replyToJs(reqId, true, "{}")
                        return@launch
                    }
                    if (method == "install_update") {
                        val url = args.optString("url", "").trim()
                        val fileName = args.optString("file_name", "LanDrop-update.apk")
                        val version = args.optString("version", "")
                        if (!url.startsWith("https://")) {
                            replyToJs(reqId, false, JSONObject.quote("更新地址无效"))
                            return@launch
                        }
                        try {
                            val apk = downloadApk(url, fileName, version)
                            runOnUiThread { startApkInstall(apk) }
                            replyToJs(reqId, true, "{}")
                        } catch (e: Exception) {
                            replyToJs(reqId, false, JSONObject.quote(e.message ?: "下载安装包失败"))
                        }
                        return@launch
                    }
                    if (method == "http_get") {
                        val url = args.optString("url", "").trim()
                        try {
                            val text = httpGetText(url)
                            replyToJs(reqId, true, JSONObject.quote(text))
                        } catch (e: Exception) {
                            replyToJs(reqId, false, JSONObject.quote(e.message ?: "网络请求失败"))
                        }
                        return@launch
                    }
                    if (method == "media_thumb") {
                        val path = args.optString("path", "")
                        val maxDim = args.optInt("max", 480).coerceIn(64, 2048)
                        try {
                            val dataUrl = mediaThumbDataUrl(path, maxDim)
                            if (dataUrl == null) {
                                replyToJs(reqId, false, JSONObject.quote("无法读取媒体文件"))
                            } else {
                                replyToJs(reqId, true, JSONObject.quote(dataUrl))
                            }
                        } catch (e: Exception) {
                            replyToJs(reqId, false, JSONObject.quote(e.message ?: "无法读取媒体文件"))
                        }
                        return@launch
                    }
                    if (method == "take_photo") {
                        val roomId = args.optString("room_id", "")
                        if (roomId.isBlank()) {
                            replyToJs(reqId, false, JSONObject.quote("请先选择接收对象"))
                            return@launch
                        }
                        try {
                            val dir = File(cacheDir, "camera").apply { mkdirs() }
                            val stamp = java.text.SimpleDateFormat("yyyyMMdd_HHmmss", java.util.Locale.US).format(java.util.Date())
                            val photo = File(dir, "照片_${stamp}.jpg")
                            val uri = androidx.core.content.FileProvider.getUriForFile(this@MainActivity, "$packageName.fileprovider", photo)
                            pendingCameraRoomId = roomId
                            pendingCameraPath = photo.absolutePath
                            runOnUiThread {
                                try {
                                    takePictureLauncher.launch(uri)
                                } catch (e: Exception) {
                                    pendingCameraRoomId = null
                                    pendingCameraPath = null
                                    pushEventToJs("toast", JSONObject().put("msg", "未找到可用的相机应用").put("kind", "error").toString())
                                }
                            }
                            replyToJs(reqId, true, "{}")
                        } catch (e: Exception) {
                            pendingCameraRoomId = null
                            pendingCameraPath = null
                            replyToJs(reqId, false, JSONObject.quote(e.message ?: "无法启动相机"))
                        }
                        return@launch
                    }

                    if (eng == null) {
                        replyToJs(reqId, false, JSONObject.quote("服务正在启动，请稍候"))
                        return@launch
                    }

                    val resultStr = when (method) {
                        "get_self_info" -> eng.selfInfoJson().toString()
                        "get_peers" -> JSONArray(eng.listPeers().map { it.toJson() }).toString()
                        "get_groups" -> JSONArray(eng.listGroups().map { it.toJson() }).toString()
                        "rename_device" -> {
                            val updated = eng.setDeviceName(args.optString("name", ""))
                            service?.refreshForegroundNotification()
                            JSONObject.quote(updated)
                        }
                        "select_interface" -> {
                            val ip = if (args.isNull("ip")) null else args.optString("ip", "").takeIf { it.isNotBlank() }
                            val info = eng.selectInterface(ip)
                            service?.refreshForegroundNotification()
                            info.toString()
                        }
                        "refresh_peers" -> {
                            eng.refreshPeers()
                            eng.selfInfoJson().toString()
                        }
                        "set_auto_accept" -> eng.setAutoAcceptValue(args.optBoolean("enabled", false)).toString()
                        "set_notify_enabled" -> eng.setNotifyEnabledValue(args.optBoolean("enabled", true)).toString()
                        "add_peer_manual" -> {
                            val p = eng.connectPeerManual(args.optString("ip", ""), args.optInt("port", ProtocolConstants.DEFAULT_TCP_PORT))
                            p.toJson().toString()
                        }
                        "remove_peer" -> eng.removePeer(args.optString("peer_id", "")).toString()
                        "create_group" -> {
                            val members = mutableListOf<String>()
                            val arr = args.optJSONArray("member_ids") ?: JSONArray()
                            for (i in 0 until arr.length()) members.add(arr.optString(i))
                            eng.createGroup(args.optString("name", ""), members).toJson().toString()
                        }
                        "update_group" -> {
                            val members = mutableListOf<String>()
                            val arr = args.optJSONArray("member_ids") ?: JSONArray()
                            for (i in 0 until arr.length()) members.add(arr.optString(i))
                            eng.updateGroup(args.optString("group_id", ""), args.optString("name", ""), members).toJson().toString()
                        }
                        "leave_group" -> {
                            eng.leaveGroup(args.optString("group_id", ""))
                            "{}"
                        }
                        "send_message" -> {
                            val evt = eng.sendMessage(args.optString("peer_id", ""), args.optString("text", ""))
                            evt.toJson().toString()
                        }
                        "respond_file_offer" -> {
                            eng.respondOffer(args.optString("transfer_id", ""), args.optBoolean("accept", false))
                            "{}"
                        }
                        "respond_batch_offer" -> {
                            eng.respondBatchOffer(args.optString("batch_id", ""), args.optBoolean("accept", false)).toString()
                        }
                        "cancel_transfer" -> eng.cancelTransfer(args.optString("transfer_id", "")).toString()
                        "cancel_batch" -> eng.cancelBatch(args.optString("batch_id", "")).toString()
                        "save_pasted_image_send" -> {
                            val roomId = args.optString("room_id", "")
                            val b64 = args.optString("base64", "")
                            val mime = args.optString("mime", "image/png")
                            val ext = when {
                                mime.contains("jpeg") || mime.contains("jpg") -> "jpg"
                                mime.contains("webp") -> "webp"
                                mime.contains("gif") -> "gif"
                                else -> "png"
                            }
                            val bytes = android.util.Base64.decode(b64, android.util.Base64.DEFAULT)
                            val dir = File(cacheDir, "paste").apply { mkdirs() }
                            val f = File(dir, "截图_${System.currentTimeMillis() / 1000}_${UUID.randomUUID().toString().take(4)}.$ext")
                            f.writeBytes(bytes)
                            val created = eng.sendFiles(roomId, listOf(f.absolutePath))
                            val arr = JSONArray()
                            created.forEach { arr.put(it.toJson()) }
                            arr.toString()
                        }
                        "send_clipboard_uri" -> {
                            val roomId = args.optString("room_id", "")
                            val uriStr = args.optString("uri", "")
                            val created = eng.sendFiles(roomId, listOf(uriStr))
                            val arr = JSONArray()
                            created.forEach { arr.put(it.toJson()) }
                            arr.toString()
                        }
                        "send_shared_files" -> {
                            val roomId = args.optString("room_id", "")
                            val pathsArr = args.optJSONArray("paths") ?: JSONArray()
                            val paths = mutableListOf<String>()
                            for (i in 0 until pathsArr.length()) {
                                val p = pathsArr.optString(i, "")
                                if (p.isNotBlank() && File(p).exists()) paths.add(p)
                            }
                            if (paths.isEmpty()) {
                                replyToJs(reqId, false, JSONObject.quote("分享的文件已失效，请重新分享"))
                                return@launch
                            }
                            val created = eng.sendFiles(roomId, paths)
                            val arr = JSONArray()
                            created.forEach { arr.put(it.toJson()) }
                            arr.toString()
                        }
                        "send_card_files" -> {
                            // 聊天文件卡片「分享」：直接把卡片对应的本机文件/句柄发出去
                            val roomId = args.optString("room_id", "")
                            val pathsArr = args.optJSONArray("paths") ?: JSONArray()
                            val paths = mutableListOf<String>()
                            for (i in 0 until pathsArr.length()) {
                                val p = pathsArr.optString(i, "")
                                if (p.isNotBlank()) paths.add(p)
                            }
                            if (paths.isEmpty()) {
                                replyToJs(reqId, false, JSONObject.quote("该文件已不在本机，无法分享"))
                                return@launch
                            }
                            val created = eng.sendFiles(roomId, paths)
                            if (created.isEmpty()) {
                                replyToJs(reqId, false, JSONObject.quote("该文件已不在本机，无法分享"))
                                return@launch
                            }
                            val arr = JSONArray()
                            created.forEach { arr.put(it.toJson()) }
                            arr.toString()
                        }
                        else -> throw IllegalArgumentException("未知命令: $method")
                    }
                    replyToJs(reqId, true, resultStr)
                } catch (e: Exception) {
                    replyToJs(reqId, false, JSONObject.quote(e.message ?: e.toString()))
                }
            }
        }

        private fun readClipboardImageOrText(): JSONObject {
            val out = JSONObject()
            val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
            val clip = cm.primaryClip ?: return out
            if (clip.itemCount == 0) return out
            val item = clip.getItemAt(0)
            val uri = item.uri
            if (uri != null) {
                val mime = contentResolver.getType(uri) ?: "application/octet-stream"
                out.put("kind", "uri")
                out.put("uri", uri.toString())
                out.put("mime", mime)
                return out
            }
            val text = item.coerceToText(this@MainActivity)?.toString()
            if (!text.isNullOrEmpty()) {
                out.put("kind", "text")
                out.put("text", text)
            }
            return out
        }
    }
}
