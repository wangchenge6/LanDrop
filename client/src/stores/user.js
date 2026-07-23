import { defineStore } from 'pinia'
import { ref, computed } from 'vue'


export const useUserStore = defineStore('user', () => {
  const currentUser = ref(null)
  const currentDeviceId = ref('')
  const currentDeviceName = ref('')
  const isLoggedIn = computed(() => currentUser.value !== null)

  async function login(username, password) {
    // 获取本机设备信息
    let deviceName = '', deviceIp = ''
    try {
      const info = await (await fetch('/api/system/info')).json()
      deviceName = info.hostname || ''
      deviceIp = info.ip || ''
    } catch (e) { /* ignore */ }
    // 使用上次成功保存的设备名（防止本地 API 临时不可用时注册为 unknown）
    if (!deviceName) {
      deviceName = localStorage.getItem('wrn_device_name') || ''
    }
    if (!deviceName && typeof navigator !== 'undefined') {
      deviceName = navigator.platform || 'unknown'
    }

    try {
      const res = await fetch((import.meta.env.VITE_CENTRAL_API || 'http://118.178.242.223:8110') + '/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password, device_name: deviceName, device_ip: deviceIp })
      })
      const data = await res.json()
      if (data.success) {
        currentUser.value = data.user
        localStorage.setItem('wrn_user', JSON.stringify(data.user))
        if (data.device && data.device.id) {
          currentDeviceId.value = data.device.id
          localStorage.setItem('wrn_device_id', data.device.id)
          if (data.device.device_name) {
            currentDeviceName.value = data.device.device_name
            localStorage.setItem('wrn_device_name', data.device.device_name)
          }
        }
      }
      return data
    } catch (e) {
      return { success: false, message: '网络错误: ' + e.message }
    }
  }

  async function logout() {
    currentUser.value = null
    currentDeviceId.value = ''
    currentDeviceName.value = ''
    localStorage.removeItem('wrn_user')
    localStorage.removeItem('wrn_device_id')
    localStorage.removeItem('wrn_device_name')
  }

  const saved = localStorage.getItem('wrn_user')
  if (saved) {
    currentUser.value = JSON.parse(saved)
  }
  currentDeviceId.value = localStorage.getItem('wrn_device_id') || ''
  currentDeviceName.value = localStorage.getItem('wrn_device_name') || ''

  return { currentUser, currentDeviceId, currentDeviceName, isLoggedIn, login, logout }
})

