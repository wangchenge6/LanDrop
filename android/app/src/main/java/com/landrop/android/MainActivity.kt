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
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.IBinder
import android.provider.DocumentsContract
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
import java.io.File
import java.util.UUID

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private val uiScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var service: LanDropService? = null
    private var bound = false
    private var pendingOpenRoomId: String? = null
    private var pendingPickRoomId: String? = null
    private var pageReady = false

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
        val rid = intent.getStringExtra(NotificationHelper.EXTRA_ROOM_ID)
        if (!rid.isNullOrBlank()) {
            if (pageReady) {
                pushEventToJs("open-room", JSONObject().put("roomId", rid).toString())
            } else {
                pendingOpenRoomId = rid
            }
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

    private fun openSavedPath(path: String) {
        if (path.startsWith("folder:")) {
            openDownloadsFolder()
            return
        }
        try {
            val uri = Uri.parse(path)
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
                        "cancel_transfer" -> eng.cancelTransfer(args.optString("transfer_id", "")).toString()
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
