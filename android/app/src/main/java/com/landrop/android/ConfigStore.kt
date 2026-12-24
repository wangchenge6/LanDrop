package com.landrop.android

import android.content.Context
import android.os.Build
import org.json.JSONArray
import java.util.UUID

class ConfigStore(context: Context) {
    private val prefs = context.getSharedPreferences("landrop_config", Context.MODE_PRIVATE)

    val deviceId: String
        get() {
            var id = prefs.getString("device_id", null)
            if (id.isNullOrBlank()) {
                id = UUID.randomUUID().toString()
                prefs.edit().putString("device_id", id).apply()
            }
            return id
        }

    var deviceName: String
        get() {
            val saved = prefs.getString("device_name", null)
            if (!saved.isNullOrBlank()) return saved
            val model = (Build.MODEL ?: "").trim()
            val generated = try {
                if (model.isNotEmpty() && !model.equals("unknown", ignoreCase = true)) {
                    PathSanitizer.sanitizeDeviceName(model)
                } else {
                    "Android-LanDrop"
                }
            } catch (_: Exception) {
                "Android-LanDrop"
            }
            prefs.edit().putString("device_name", generated).apply()
            return generated
        }
        set(value) {
            prefs.edit().putString("device_name", value).apply()
        }

    var autoAccept: Boolean
        get() = prefs.getBoolean("auto_accept", false)
        set(value) {
            prefs.edit().putBoolean("auto_accept", value).apply()
        }

    var notifyEnabled: Boolean
        get() = prefs.getBoolean("notify_enabled", true)
        set(value) {
            prefs.edit().putBoolean("notify_enabled", value).apply()
        }

    var selectedNic: String?
        get() = prefs.getString("selected_nic", null)?.trim()?.takeIf { it.isNotEmpty() }
        set(value) {
            val norm = value?.trim()?.takeIf { it.isNotEmpty() }
            if (norm == null) prefs.edit().remove("selected_nic").apply()
            else prefs.edit().putString("selected_nic", norm).apply()
        }

    fun loadGroups(): List<GroupInfo> {
        val raw = prefs.getString("groups_json", null) ?: return emptyList()
        return try {
            val arr = JSONArray(raw)
            val list = mutableListOf<GroupInfo>()
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val g = GroupInfo.fromJson(obj)
                if (g.id.isNotBlank()) list.add(g)
            }
            list
        } catch (_: Exception) {
            emptyList()
        }
    }

    fun saveGroups(groups: List<GroupInfo>) {
        val arr = JSONArray()
        for (g in groups) arr.put(g.toJson())
        prefs.edit().putString("groups_json", arr.toString()).apply()
    }
}
