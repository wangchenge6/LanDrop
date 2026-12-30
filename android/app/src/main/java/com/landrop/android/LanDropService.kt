package com.landrop.android

import android.app.Service
import android.content.Context
import android.content.Intent
import android.net.wifi.WifiManager
import android.os.Binder
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import org.json.JSONObject
import java.util.concurrent.CopyOnWriteArrayList

class LanDropService : Service() {

    companion object {
        const val ACTION_STOP = "com.landrop.android.ACTION_STOP"
        @Volatile var instance: LanDropService? = null
            private set
    }

    inner class LocalBinder : Binder() {
        fun getService(): LanDropService = this@LanDropService
    }

    private val binder = LocalBinder()
    lateinit var configStore: ConfigStore
        private set
    lateinit var engine: LanDropEngine
        private set

    private var multicastLock: WifiManager.MulticastLock? = null
    private var wifiLock: WifiManager.WifiLock? = null
    private var wakeLock: PowerManager.WakeLock? = null

    @Volatile var uiInForeground: Boolean = false
    private val listeners = CopyOnWriteArrayList<(String, JSONObject) -> Unit>()
    private val notifyLock = Any()
    private val notifiedBatchPending = mutableMapOf<String, Long>()
    private val notifiedBatchAutoDone = mutableMapOf<String, Long>()
    private val batchCompletedIds = mutableMapOf<String, MutableSet<String>>()

    fun addEventListener(cb: (String, JSONObject) -> Unit) {
        listeners.add(cb)
    }

    fun removeEventListener(cb: (String, JSONObject) -> Unit) {
        listeners.remove(cb)
    }

    override fun onCreate() {
        super.onCreate()
        instance = this
        configStore = ConfigStore(applicationContext)
        val storage = AndroidStorageBridge(applicationContext)

        val savedNic = configStore.selectedNic?.takeIf { sel ->
            NetworkUtils.listInterfaces().any { it.ip == sel }
        }

        engine = LanDropEngine(
            id = configStore.deviceId,
            initialName = configStore.deviceName,
            osName = "Android",
            preferredTcpPort = ProtocolConstants.DEFAULT_TCP_PORT,
            discoveryPort = ProtocolConstants.DEFAULT_DISCOVERY_PORT,
            initialAutoAccept = configStore.autoAccept,
            initialNotifyEnabled = configStore.notifyEnabled,
            initialSelectedNic = savedNic,
            initialGroups = configStore.loadGroups(),
            storage = storage,
            onPersistName = { configStore.deviceName = it },
            onPersistAutoAccept = { configStore.autoAccept = it },
            onPersistNotify = { configStore.notifyEnabled = it },
            onPersistSelectedNic = { configStore.selectedNic = it },
            onPersistGroups = { configStore.saveGroups(it) },
            onEvent = { event, payload -> dispatchEvent(event, payload) }
        )

        acquireLocks()
        engine.start(enableDiscovery = true)

        val self = engine.selfInfoJson()
        val subtitle = "${self.optString("name")} · ${self.optString("primary_ip")}:${engine.tcpPort}"
        startForeground(
            NotificationHelper.SERVICE_NOTIF_ID,
            NotificationHelper.buildServiceNotification(this, subtitle)
        )
    }

    private fun acquireLocks() {
        try {
            val wm = applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
            multicastLock = wm.createMulticastLock("landrop-multicast").apply {
                setReferenceCounted(false)
                acquire()
            }
            @Suppress("DEPRECATION")
            val lockMode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                WifiManager.WIFI_MODE_FULL_HIGH_PERF
            } else {
                WifiManager.WIFI_MODE_FULL_HIGH_PERF
            }
            wifiLock = wm.createWifiLock(lockMode, "landrop-wifi").apply {
                setReferenceCounted(false)
                acquire()
            }
        } catch (_: Exception) {}
        try {
            val pm = applicationContext.getSystemService(Context.POWER_SERVICE) as PowerManager
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "landrop:transfer").apply {
                setReferenceCounted(false)
                acquire(60 * 60 * 1000L)
            }
        } catch (_: Exception) {}
    }

    private fun releaseLocks() {
        try { multicastLock?.let { if (it.isHeld) it.release() } } catch (_: Exception) {}
        try { wifiLock?.let { if (it.isHeld) it.release() } } catch (_: Exception) {}
        try { wakeLock?.let { if (it.isHeld) it.release() } } catch (_: Exception) {}
    }

    fun refreshForegroundNotification() {
        val self = engine.selfInfoJson()
        val subtitle = "${self.optString("name")} · ${self.optString("primary_ip")}:${engine.tcpPort}"
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as android.app.NotificationManager
        nm.notify(
            NotificationHelper.SERVICE_NOTIF_ID,
            NotificationHelper.buildServiceNotification(this, subtitle)
        )
    }

    private fun dispatchEvent(event: String, payload: JSONObject) {
        listeners.forEach { cb ->
            try { cb(event, payload) } catch (_: Exception) {}
        }
        // Native notification when UI is backgrounded
        if (!uiInForeground && engine.notifyEnabled) {
            when (event) {
                "chat-message" -> {
                    if (!payload.optBoolean("outgoing", false)) {
                        val gid = payload.optString("group_id", "").takeIf { it.isNotEmpty() && it != "null" }
                        val roomId = when {
                            gid != null -> "group:$gid"
                            payload.optBoolean("is_group", false) -> "__all__"
                            else -> payload.optString("peer_id", "")
                        }
                        val title = payload.optString("from_name", "新消息")
                        val body = payload.optString("text", "")
                        NotificationHelper.showMessageNotification(this, title, body, roomId)
                    }
                }
                "transfer-update" -> {
                    val outgoing = payload.optBoolean("outgoing", false)
                    val status = payload.optString("status", "")
                    if (!outgoing && (status == "pending" || (status == "completed" && engine.autoAccept))) {
                        val gid = payload.optString("group_id", "").takeIf { it.isNotEmpty() && it != "null" }
                        val roomId = when {
                            gid != null -> "group:$gid"
                            payload.optBoolean("is_group", false) -> "__all__"
                            else -> payload.optString("peer_id", "")
                        }
                        val batchId = payload.optString("batch_id", "").takeIf { it.isNotBlank() && it != "null" }
                        val batchTotal = if (batchId != null) payload.optInt("batch_total", 0) else 0
                        if (batchId != null && batchTotal > 1) {
                            val now = System.currentTimeMillis()
                            val shouldNotify = synchronized(notifyLock) {
                                notifiedBatchPending.entries.removeIf { now - it.value > 600_000L }
                                notifiedBatchAutoDone.entries.removeIf { now - it.value > 600_000L }
                                batchCompletedIds.entries.removeIf { !notifiedBatchPending.containsKey(it.key) && now - (notifiedBatchAutoDone[it.key] ?: now) > 600_000L }
                                if (status == "pending") {
                                    if (notifiedBatchPending.containsKey(batchId)) false
                                    else {
                                        notifiedBatchPending[batchId] = now
                                        true
                                    }
                                } else {
                                    val set = batchCompletedIds.getOrPut(batchId) { mutableSetOf() }
                                    set.add(payload.optString("id", ""))
                                    if (set.size >= batchTotal && !notifiedBatchAutoDone.containsKey(batchId)) {
                                        notifiedBatchAutoDone[batchId] = now
                                        true
                                    } else {
                                        false
                                    }
                                }
                            }
                            if (shouldNotify) {
                                val title = if (status == "pending") {
                                    "${payload.optString("from_name", "设备")} 发来 $batchTotal 个项目"
                                } else {
                                    "已自动接收 $batchTotal 个项目"
                                }
                                val body = if (status == "pending") {
                                    "点击查看详情或一键接收"
                                } else {
                                    "${payload.optString("from_name", "设备")} 发来的文件已保存到接收目录"
                                }
                                NotificationHelper.showMessageNotification(this, title, body, roomId)
                            }
                            return
                        }
                        val noun = if (payload.optBoolean("is_dir", false)) "文件夹" else "文件"
                        val title = if (status == "pending") {
                            "${payload.optString("from_name", "设备")} 发来$noun"
                        } else {
                            "已自动接收$noun"
                        }
                        val body = payload.optString("file_name", "")
                        NotificationHelper.showMessageNotification(this, title, body, roomId)
                    }
                }
            }
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopSelf()
            return START_NOT_STICKY
        }
        return START_STICKY
    }

    override fun onBind(intent: Intent?): IBinder = binder

    override fun onDestroy() {
        instance = null
        try { engine.stop() } catch (_: Exception) {}
        releaseLocks()
        super.onDestroy()
    }
}
