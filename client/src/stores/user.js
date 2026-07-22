import { defineStore } from 'pinia'
import { ref, computed } from 'vue'

export const useUserStore = defineStore('user', () => {
  const currentUser = ref(null)
  const isLoggedIn = computed(() => currentUser.value !== null)

  async function fetchUser() {
    try {
      const res = await fetch('/api/me')
      if (res.ok) {
        const data = await res.json()
        if (data.success) {
          currentUser.value = data.user
          localStorage.setItem('wrn_user', JSON.stringify(data.user))
        }
      }
    } catch (e) { /* 未登录 */ }
  }

  async function login(username, password) {
    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      })
      const data = await res.json()
      if (data.success) {
        currentUser.value = data.user
        localStorage.setItem('wrn_user', JSON.stringify(data.user))
      }
      return data
    } catch (e) {
      return { success: false, message: '网络错误: ' + e.message }
    }
  }

  async function logout() {
    try {
      await fetch('/api/logout', { method: 'POST' })
    } catch (e) { /* ignore */ }
    currentUser.value = null
    localStorage.removeItem('wrn_user')
  }

  const saved = localStorage.getItem('wrn_user')
  if (saved) {
    currentUser.value = JSON.parse(saved)
  }

  return { currentUser, isLoggedIn, fetchUser, login, logout }
})
