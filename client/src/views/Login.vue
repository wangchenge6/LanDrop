<template>
  <div class="login-page">
    <button class="login-close" @click="exitApp" title="关闭程序">
      <svg viewBox="0 0 24 24" width="16" height="16">
        <line x1="6" y1="6" x2="18" y2="18" stroke="currentColor" stroke-width="1.5"/>
        <line x1="6" y1="18" x2="18" y2="6" stroke="currentColor" stroke-width="1.5"/>
      </svg>
    </button>
    <div class="login-bg">
      <div class="orb orb-1"></div>
      <div class="orb orb-2"></div>
    </div>
    <div class="login-card">
      <div class="login-header">
        <div class="wrn-logo">
          <svg viewBox="0 0 48 48" width="48" height="48">
            <rect x="6" y="6" width="36" height="36" rx="8" fill="none" stroke="var(--primary)" stroke-width="2.5"/>
            <path d="M18 24l6 6 8-12" fill="none" stroke="var(--primary)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </div>
        <h1>WRN</h1>
        <p class="subtitle">远程连接管理器</p>
      </div>
      <form @submit.prevent="handleLogin" class="login-form">
        <div class="input-group" :class="{ focused: focusField === 'username' }">
          <svg class="input-icon" viewBox="0 0 24 24" width="18" height="18">
            <circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" stroke-width="1.5"/>
            <path d="M4 22c0-4.418 3.582-8 8-8s8 3.582 8 8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
          </svg>
          <input v-model="username" type="text" placeholder="用户名" @focus="focusField = 'username'" @blur="focusField = ''" autocomplete="username" />
        </div>
        <div class="input-group" :class="{ focused: focusField === 'password' }">
          <svg class="input-icon" viewBox="0 0 24 24" width="18" height="18">
            <rect x="4" y="10" width="16" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.5"/>
            <path d="M8 10V6a4 4 0 0 1 8 0v4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
          </svg>
          <input v-model="password" :type="showPwd ? 'text' : 'password'" placeholder="密码" @focus="focusField = 'password'" @blur="focusField = ''" autocomplete="current-password" />
          <button type="button" class="toggle-pwd" @click="showPwd = !showPwd">
            <svg viewBox="0 0 24 24" width="16" height="16">
              <g v-if="!showPwd">
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" fill="none" stroke="currentColor" stroke-width="1.5"/>
                <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.5"/>
              </g>
              <g v-else>
                <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
                <line x1="1" y1="1" x2="23" y2="23" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
              </g>
            </svg>
          </button>
        </div>
        <p v-if="errorMsg" class="error-msg">{{ errorMsg }}</p>
        <button type="submit" class="login-btn" :disabled="loading">
          <span v-if="loading" class="spinner"></span>
          <span v-else>登 录</span>
        </button>
      </form>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useUserStore } from '../stores/user'

const router = useRouter()
const userStore = useUserStore()

const username = ref('')
const password = ref('')
const showPwd = ref(false)
const focusField = ref('')
const loading = ref(false)
const errorMsg = ref('')

async function handleLogin() {
  if (loading.value) return
  errorMsg.value = ''
  loading.value = true
  const result = await userStore.login(username.value, password.value)
  if (result.success) {
    loading.value = false
    router.push('/index')
  } else {
    loading.value = false
    errorMsg.value = result.message
  }
}

function exitApp() {
  if (window.pywebview?.api) {
    window.pywebview.api.exit_app()
  }
}
</script>

<style scoped>
.login-close {
  position: absolute;
  top: 12px;
  right: 12px;
  z-index: 10;
  width: 32px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 255, 255, 0.08);
  border: none;
  border-radius: 6px;
  color: rgba(255, 255, 255, 0.6);
  cursor: pointer;
  transition: background 0.2s, color 0.2s;
}
.login-close:hover {
  background: #ff4d4f;
  color: #fff;
}
.login-page {
  width: 100%; height: 100%;
  display: flex; align-items: center; justify-content: center;
  background: #0d1117; position: relative; overflow: hidden;
}
.login-bg { position: absolute; inset: 0; pointer-events: none; }
.orb { position: absolute; border-radius: 50%; filter: blur(80px); opacity: 0.4; }
.orb-1 { width: 300px; height: 300px; background: #4f8cf7; top: -80px; right: -60px; }
.orb-2 { width: 250px; height: 250px; background: #7c5cfc; bottom: -60px; left: -60px; }
.login-card {
  position: relative; width: 380px; padding: 40px 36px;
  background: var(--bg-dark); border: 1px solid var(--border-color);
  border-radius: var(--radius); box-shadow: var(--shadow);
}
.login-header { text-align: center; margin-bottom: 32px; }
.wrn-logo { margin-bottom: 16px; }
.login-header h1 { font-size: 28px; font-weight: 700; background: linear-gradient(135deg, #4f8cf7, #7c5cfc); -webkit-background-clip: text; -webkit-text-fill-color: transparent; letter-spacing: 4px; }
.subtitle { color: var(--text-secondary); font-size: 14px; margin-top: 6px; }
.login-form { display: flex; flex-direction: column; gap: 16px; }
.input-group {
  display: flex; align-items: center; gap: 10px; padding: 12px 14px;
  background: var(--bg-input); border: 1px solid var(--border-color);
  border-radius: 10px; transition: border-color 0.25s, box-shadow 0.25s;
}
.input-group.focused { border-color: var(--primary); box-shadow: 0 0 0 3px rgba(79, 140, 247, 0.15); }
.input-icon { color: var(--text-secondary); flex-shrink: 0; }
.input-group.focused .input-icon { color: var(--primary); }
.input-group input { flex: 1; background: none; border: none; outline: none; color: var(--text-primary); font-size: 14px; }
.input-group input::placeholder { color: var(--text-secondary); }
.toggle-pwd { background: none; border: none; color: var(--text-secondary); cursor: pointer; padding: 2px; display: flex; }
.toggle-pwd:hover { color: var(--text-primary); }
.error-msg { color: #f4726b; font-size: 13px; text-align: center; }
.login-btn {
  height: 44px; border: none; border-radius: 10px;
  background: linear-gradient(135deg, var(--primary), #7c5cfc);
  color: #fff; font-size: 16px; font-weight: 500;
  cursor: pointer; display: flex; align-items: center; justify-content: center;
  letter-spacing: 4px; transition: opacity 0.2s;
}
.login-btn:hover { opacity: 0.9; }
.login-btn:disabled { opacity: 0.6; cursor: not-allowed; }
.spinner {
  width: 20px; height: 20px;
  border: 2px solid rgba(255,255,255,0.3); border-top-color: #fff;
  border-radius: 50%; animation: spin 0.7s linear infinite;
}
@keyframes spin { to { transform: rotate(360deg); } }
</style>
