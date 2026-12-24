package com.landrop.android

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat

object NotificationHelper {
    const val CHANNEL_SERVICE = "landrop_service"
    const val CHANNEL_MESSAGES = "landrop_messages"
    const val SERVICE_NOTIF_ID = 1001
    const val EXTRA_ROOM_ID = "room_id"

    fun ensureChannels(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        val svcChannel = NotificationChannel(
            CHANNEL_SERVICE,
            "LanDrop 后台服务",
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = "保持局域网设备发现与文件传输服务在线"
            setShowBadge(false)
        }
        val msgChannel = NotificationChannel(
            CHANNEL_MESSAGES,
            "LanDrop 消息与文件通知",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "收到局域网新消息、文件或文件夹时提醒"
            enableVibration(true)
        }
        nm.createNotificationChannel(svcChannel)
        nm.createNotificationChannel(msgChannel)
    }

    fun buildServiceNotification(context: Context, subtitle: String): Notification {
        ensureChannels(context)
        val openIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val openPi = PendingIntent.getActivity(
            context, 0, openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val stopIntent = Intent(context, LanDropService::class.java).apply {
            action = LanDropService.ACTION_STOP
        }
        val stopPi = PendingIntent.getService(
            context, 1, stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        return NotificationCompat.Builder(context, CHANNEL_SERVICE)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("LanDrop 正在运行")
            .setContentText(subtitle)
            .setContentIntent(openPi)
            .setOngoing(true)
            .setSilent(true)
            .addAction(0, "退出", stopPi)
            .build()
    }

    fun showMessageNotification(context: Context, title: String, body: String, roomId: String) {
        ensureChannels(context)
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(EXTRA_ROOM_ID, roomId)
        }
        val notifId = (roomId.hashCode() and 0x7FFF_FFFF) + 2000
        val pi = PendingIntent.getActivity(
            context, notifId, intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val n = NotificationCompat.Builder(context, CHANNEL_MESSAGES)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title.take(64))
            .setContentText(body.take(160))
            .setStyle(NotificationCompat.BigTextStyle().bigText(body.take(400)))
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setContentIntent(pi)
            .build()
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        try {
            nm.notify(notifId, n)
        } catch (_: SecurityException) {
        }
    }
}
