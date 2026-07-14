<template>
  <div class="splash-page">
    <div class="splash-bg">
      <div class="gradient-orb orb-1"></div>
      <div class="gradient-orb orb-2"></div>
      <div class="gradient-orb orb-3"></div>
    </div>
    <div class="splash-content">
      <div class="logo-container">
        <svg class="logo-svg" viewBox="0 0 80 80" width="80" height="80">
          <rect x="8" y="8" width="64" height="64" rx="12" fill="none" stroke="url(#lg)" stroke-width="3"/>
          <path d="M28 40 l8 8 l16 -16" fill="none" stroke="url(#lg)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
          <defs>
            <linearGradient id="lg" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#4f8cf7"/>
              <stop offset="100%" stop-color="#7c5cfc"/>
            </linearGradient>
          </defs>
        </svg>
      </div>
      <h1 class="splash-title">WRN</h1>
      <p class="splash-subtitle">远程连接管理器</p>
      <div class="splash-loader">
        <div class="loader-bar"></div>
      </div>
      <p class="splash-hint">正在加载...</p>
    </div>
  </div>
</template>

<script setup>
import { onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useUserStore } from '../stores/user'

const router = useRouter()
const userStore = useUserStore()

onMounted(() => {
  const saved = localStorage.getItem('wrn_user')
  if (saved) {
    userStore.fetchUser().then(() => {
      router.replace('/index')
    }).catch(() => {
      router.replace('/index')
    })
    return
  }
  setTimeout(() => {
    router.push('/login')
  }, 2500)
})
</script>

<style scoped>
.splash-page {
  width: 100%; height: 100%;
  display: flex; align-items: center; justify-content: center;
  background: #0d1117; position: relative; overflow: hidden;
}
.splash-bg { position: absolute; inset: 0; pointer-events: none; }
.gradient-orb { position: absolute; border-radius: 50%; filter: blur(100px); opacity: 0.35; }
.orb-1 { width: 400px; height: 400px; background: #4f8cf7; top: -120px; right: -80px; }
.orb-2 { width: 300px; height: 300px; background: #7c5cfc; bottom: -100px; left: -80px; }
.orb-3 { width: 200px; height: 200px; background: #00d4aa; top: 40%; left: 50%; transform: translate(-50%, -50%); }
.splash-content {
  position: relative; text-align: center;
  animation: fadeUp 0.8s ease-out;
}
@keyframes fadeUp {
  from { opacity: 0; transform: translateY(20px); }
  to { opacity: 1; transform: translateY(0); }
}
.logo-container { margin-bottom: 24px; }
.logo-svg { animation: pulse 2s ease-in-out infinite; }
@keyframes pulse {
  0%, 100% { transform: scale(1); opacity: 1; }
  50% { transform: scale(1.05); opacity: 0.85; }
}
.splash-title {
  font-size: 56px; font-weight: 700;
  background: linear-gradient(135deg, #4f8cf7, #7c5cfc);
  -webkit-background-clip: text; -webkit-text-fill-color: transparent;
  letter-spacing: 8px; margin-bottom: 8px;
}
.splash-subtitle { color: var(--text-secondary); font-size: 16px; letter-spacing: 4px; margin-bottom: 40px; }
.splash-loader { width: 200px; height: 3px; background: rgba(255,255,255,0.08); border-radius: 2px; margin: 0 auto 16px; overflow: hidden; }
.loader-bar { height: 100%; width: 40%; background: linear-gradient(90deg, #4f8cf7, #7c5cfc); border-radius: 2px; animation: loading 1.5s ease-in-out infinite; }
@keyframes loading {
  0% { transform: translateX(-100%); }
  100% { transform: translateX(350%); }
}
.splash-hint { color: var(--text-secondary); font-size: 13px; opacity: 0.5; }
</style>
