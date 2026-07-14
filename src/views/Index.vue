<template>
  <div class="index-page">
    <!-- 顶部栏 -->
    <header class="top-bar">
      <div class="top-left">
        <div class="app-logo">
          <svg viewBox="0 0 32 32" width="28" height="28">
            <rect x="3" y="3" width="26" height="26" rx="5" fill="none" stroke="var(--primary)" stroke-width="2"/>
            <path d="M11 16l4 4 6-8" fill="none" stroke="var(--primary)" stroke-width="2.5" stroke-linecap="round"/>
          </svg>
        </div>
        <h2 class="app-title">WRN</h2>
      </div>
      <div class="top-center">
        <div class="search-box">
          <svg viewBox="0 0 24 24" width="16" height="16">
            <circle cx="10" cy="10" r="6" fill="none" stroke="currentColor" stroke-width="1.5"/>
            <line x1="14.5" y1="14.5" x2="20" y2="20" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
          </svg>
          <input v-model="searchQuery" type="text" placeholder="搜索连接..." @input="filterConnections">
        </div>
      </div>
      <div class="top-right">
        <div class="user-badge">
          <span class="user-avatar">{{ (userStore.currentUser?.username || '?')[0].toUpperCase() }}</span>
          <span class="user-name">{{ userStore.currentUser?.username }}</span>
        </div>
        <button class="btn-icon" @click="handleLogout" title="退出登录">
          <svg viewBox="0 0 24 24" width="18" height="18">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
            <polyline points="16 17 21 12 16 7" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
            <line x1="21" y1="12" x2="9" y2="12" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
          </svg>
        </button>
      </div>
    </header>

    <div class="main-layout">
      <!-- 侧边栏 - 分组 -->
      <aside class="sidebar">
        <div class="sidebar-header">
          <h3>分组</h3>
          <button class="btn-icon-sm" @click="showGroupDialog = true" title="添加分组">
            <svg viewBox="0 0 24 24" width="16" height="16">
              <line x1="12" y1="5" x2="12" y2="19" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
              <line x1="5" y1="12" x2="19" y2="12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
            </svg>
          </button>
        </div>
        <div class="group-list">
          <div class="group-item all-item" :class="{active: activeGroup === ''}" @click="activeGroup = ''">
            <svg viewBox="0 0 24 24" width="16" height="16">
              <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
            </svg>
            <span>全部连接</span>
            <span class="group-count">{{ filteredByGroup.length }}</span>
          </div>
          <div v-for="g in groups" :key="g" class="group-item" :class="{active: activeGroup === g}" @click="activeGroup = g">
            <svg viewBox="0 0 24 24" width="16" height="16">
              <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
            </svg>
            <span>{{ g || '未分组' }}</span>
            <span class="group-count">{{ connections.filter(c => c.group === g).length }}</span>
          </div>
        </div>
      </aside>

      <!-- 主内容 -->
      <main class="content">
        <div class="content-header">
          <h3>{{ activeGroup || '全部连接' }}</h3>
          <button class="btn-primary" @click="openAddDialog">
            <svg viewBox="0 0 24 24" width="16" height="16">
              <line x1="12" y1="5" x2="12" y2="19" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
              <line x1="5" y1="12" x2="19" y2="12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
            </svg>
            添加连接
          </button>
        </div>

        <!-- 空状态 -->
        <div v-if="filteredConnections.length === 0" class="empty-state">
          <svg viewBox="0 0 64 64" width="64" height="64">
            <rect x="8" y="8" width="48" height="48" rx="8" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="1.5"/>
            <path d="M24 28l8 8 8-8" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="2" stroke-linecap="round"/>
          </svg>
          <p>{{ searchQuery ? '未找到匹配的连接' : '暂无连接，点击上方按钮添加' }}</p>
        </div>

        <!-- 连接卡片网格 -->
        <div v-else class="conn-grid">
          <div v-for="conn in filteredConnections" :key="conn.id" class="conn-card" @click="showDetail(conn)">
            <div class="card-top">
              <div class="protocol-badge" :class="conn.protocol.toLowerCase()">{{ conn.protocol }}</div>
              <button class="card-menu-btn" @click.stop @click="openEditDialog(conn)">
                <svg viewBox="0 0 24 24" width="16" height="16">
                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
                  <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
                </svg>
              </button>
            </div>
            <h4 class="conn-name">{{ conn.name }}</h4>
            <p class="conn-host">{{ conn.host }}:{{ conn.port }}</p>
            <p v-if="conn.note" class="conn-note">{{ conn.note }}</p>
          </div>
        </div>
      </main>
    </div>

    <!-- 添加/编辑连接对话框 -->
    <Teleport to="body">
      <div v-if="showForm" class="dialog-overlay" @click.self="closeForm">
        <div class="dialog">
          <div class="dialog-header">
            <h3>{{ editingConn ? '编辑连接' : '添加连接' }}</h3>
            <button class="btn-close" @click="closeForm">
              <svg viewBox="0 0 24 24" width="20" height="20">
                <line x1="18" y1="6" x2="6" y2="18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
                <line x1="6" y1="6" x2="18" y2="18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
              </svg>
            </button>
          </div>
          <form @submit.prevent="saveConnection" class="dialog-form">
            <div class="form-row">
              <label>名称</label>
              <input v-model="form.name" type="text" placeholder="连接名称" required class="form-input" />
            </div>
            <div class="form-row">
              <label>协议</label>
              <select v-model="form.protocol" class="form-input" @change="onProtocolChange">
                <option value="SSH">SSH</option>
                <option value="RDP">RDP</option>
                <option value="VNC">VNC</option>
                <option value="Telnet">Telnet</option>
              </select>
            </div>
            <div class="form-row">
              <label>主机</label>
              <input v-model="form.host" type="text" placeholder="IP 地址或域名" required class="form-input" />
            </div>
            <div class="form-row">
              <label>端口</label>
              <input v-model.number="form.port" type="number" placeholder="端口号" required class="form-input" />
            </div>
            <div class="form-row">
              <label>用户名</label>
              <input v-model="form.username" type="text" placeholder="用户名" class="form-input" />
            </div>
            <div class="form-row">
              <label>密码</label>
              <input v-model="form.password" type="text" placeholder="密码或密钥" class="form-input" />
            </div>
            <div class="form-row">
              <label>分组</label>
              <div class="group-input-wrap">
                <input v-model="form.group" type="text" placeholder="分组名称" list="group-list" class="form-input" />
                <datalist id="group-list">
                  <option v-for="g in groups" :key="g" :value="g" />
                </datalist>
              </div>
            </div>
            <div class="form-row">
              <label>备注</label>
              <textarea v-model="form.note" placeholder="备注信息" class="form-input form-textarea" rows="2"></textarea>
            </div>
            <div class="form-actions">
              <button type="button" class="btn-cancel" @click="closeForm">取消</button>
              <button type="submit" class="btn-primary" :disabled="saving">
                {{ saving ? '保存中...' : (editingConn ? '更新' : '添加') }}
              </button>
            </div>
          </form>
        </div>
      </div>
    </Teleport>

    <!-- 连接详情对话框 -->
    <Teleport to="body">
      <div v-if="detailConn" class="dialog-overlay" @click.self="detailConn = null">
        <div class="dialog detail-dialog">
          <div class="dialog-header">
            <h3>{{ detailConn.name }}</h3>
            <button class="btn-close" @click="detailConn = null">
              <svg viewBox="0 0 24 24" width="20" height="20">
                <line x1="18" y1="6" x2="6" y2="18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
                <line x1="6" y1="6" x2="18" y2="18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
              </svg>
            </button>
          </div>
          <div class="detail-body">
            <div class="detail-field">
              <label>协议</label>
              <span class="protocol-badge" :class="detailConn.protocol.toLowerCase()">{{ detailConn.protocol }}</span>
            </div>
            <div class="detail-field">
              <label>主机</label>
              <span>{{ detailConn.host }}</span>
            </div>
            <div class="detail-field">
              <label>端口</label>
              <span>{{ detailConn.port }}</span>
            </div>
            <div class="detail-field">
              <label>用户名</label>
              <span>{{ detailConn.username || '-' }}</span>
            </div>
            <div class="detail-field">
              <label>分组</label>
              <span>{{ detailConn.group || '未分组' }}</span>
            </div>
            <div class="detail-field" v-if="detailConn.note">
              <label>备注</label>
              <span>{{ detailConn.note }}</span>
            </div>
            <div class="detail-field">
              <label>创建时间</label>
              <span>{{ detailConn.createdAt }}</span>
            </div>
          </div>
          <div class="detail-actions">
            <button class="btn-cancel" @click="confirmDelete(detailConn)">
              <svg viewBox="0 0 24 24" width="16" height="16">
                <polyline points="3 6 5 6 21 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" fill="none" stroke="currentColor" stroke-width="2"/>
              </svg>
              删除
            </button>
            <button class="btn-primary" @click="openEditFromDetail">编辑</button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useUserStore } from '../stores/user'

const router = useRouter()
const userStore = useUserStore()

// 搜索
const searchQuery = ref('')

// 连接数据
const connections = ref([])
const loading = ref(true)

// 分组
const activeGroup = ref('')

const groups = computed(() => {
  const gs = [...new Set(connections.value.map(c => c.group).filter(Boolean))]
  return gs.sort()
})

const filteredByGroup = computed(() => {
  if (!activeGroup.value) return connections.value
  return connections.value.filter(c => c.group === activeGroup.value)
})

const filteredConnections = computed(() => {
  const q = searchQuery.value.toLowerCase().trim()
  if (!q) return filteredByGroup.value
  return filteredByGroup.value.filter(c =>
    c.name.toLowerCase().includes(q) ||
    c.host.toLowerCase().includes(q) ||
    c.protocol.toLowerCase().includes(q)
  )
})

// 表单
const showForm = ref(false)
const editingConn = ref(null)
const saving = ref(false)

const protocolPorts = { SSH: 22, RDP: 3389, VNC: 5900, Telnet: 23 }

const form = ref({
  name: '', host: '', port: 22, username: '', password: '',
  protocol: 'SSH', group: '', note: ''
})

function resetForm() {
  form.value = { name: '', host: '', port: 22, username: '', password: '', protocol: 'SSH', group: '', note: '' }
}

function onProtocolChange() {
  form.value.port = protocolPorts[form.value.protocol] || 22
}

function openAddDialog() {
  editingConn.value = null
  resetForm()
  showForm.value = true
}

function openEditDialog(conn) {
  editingConn.value = conn
  form.value = { ...conn }
  showForm.value = true
}

function closeForm() {
  showForm.value = false
  editingConn.value = null
}

async function saveConnection() {
  saving.value = true
  try {
    const url = editingConn.value
      ? `/api/connections/${editingConn.value.id}`
      : '/api/connections'
    const method = editingConn.value ? 'PUT' : 'POST'
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form.value)
    })
    const data = await res.json()
    if (editingConn.value) {
      const idx = connections.value.findIndex(c => c.id === editingConn.value.id)
      if (idx !== -1) connections.value[idx] = data
    } else {
      connections.value.unshift(data)
    }
    closeForm()
  } catch (e) {
    console.error('保存失败', e)
  } finally {
    saving.value = false
  }
}

// 详情
const detailConn = ref(null)

function showDetail(conn) {
  detailConn.value = conn
}

function openEditFromDetail() {
  if (detailConn.value) {
    openEditDialog(detailConn.value)
    detailConn.value = null
  }
}

async function confirmDelete(conn) {
  if (!confirm(`确定删除连接"${conn.name}"？`)) return
  try {
    await fetch(`/api/connections/${conn.id}`, { method: 'DELETE' })
    connections.value = connections.value.filter(c => c.id !== conn.id)
    detailConn.value = null
  } catch (e) {
    console.error('删除失败', e)
  }
}

// 分组对话框
const showGroupDialog = ref(false)
const newGroupName = ref('')

// 加载连接列表
async function fetchConnections() {
  try {
    const res = await fetch('/api/connections')
    connections.value = await res.json()
  } catch (e) {
    console.error('加载连接失败', e)
  } finally {
    loading.value = false
  }
}

onMounted(fetchConnections)

async function handleLogout() {
  await userStore.logout()
  router.push('/login')
}
</script>

<style scoped>
.index-page { width: 100%; height: 100%; display: flex; flex-direction: column; background: #0d1117; }
.top-bar { display: flex; align-items: center; justify-content: space-between; padding: 12px 20px; border-bottom: 1px solid var(--border-color); gap: 16px; }
.top-left { display: flex; align-items: center; gap: 10px; flex-shrink: 0; }
.app-logo { opacity: 0.9; }
.app-title { font-size: 18px; font-weight: 600; color: var(--text-primary); letter-spacing: 2px; }
.top-center { flex: 1; max-width: 400px; }
.search-box { display: flex; align-items: center; gap: 8px; padding: 8px 14px; background: var(--bg-input); border: 1px solid var(--border-color); border-radius: 8px; color: var(--text-secondary); }
.search-box input { flex: 1; background: none; border: none; outline: none; color: var(--text-primary); font-size: 13px; }
.search-box input::placeholder { color: var(--text-secondary); }
.top-right { display: flex; align-items: center; gap: 10px; }
.user-badge { display: flex; align-items: center; gap: 8px; padding: 4px 12px 4px 4px; background: var(--bg-input); border-radius: 20px; border: 1px solid var(--border-color); }
.user-avatar { width: 28px; height: 28px; border-radius: 50%; background: linear-gradient(135deg, var(--primary), #7c5cfc); color: #fff; display: flex; align-items: center; justify-content: center; font-size: 13px; font-weight: 600; }
.user-name { color: var(--text-primary); font-size: 13px; }
.btn-icon { background: none; border: 1px solid var(--border-color); border-radius: 8px; color: var(--text-secondary); padding: 8px; cursor: pointer; display: flex; }
.btn-icon:hover { color: #f4726b; border-color: #f4726b; }
.btn-icon-sm { background: none; border: none; color: var(--text-secondary); padding: 4px; cursor: pointer; display: flex; border-radius: 4px; }
.btn-icon-sm:hover { color: var(--text-primary); background: var(--bg-input); }
.btn-primary { display: flex; align-items: center; gap: 6px; padding: 10px 18px; border: none; border-radius: 8px; background: linear-gradient(135deg, var(--primary), #7c5cfc); color: #fff; font-size: 13px; cursor: pointer; transition: opacity 0.2s; }
.btn-primary:hover { opacity: 0.9; }
.btn-primary:disabled { opacity: 0.5; cursor: not-allowed; }
.btn-cancel { display: flex; align-items: center; gap: 6px; padding: 10px 18px; border: 1px solid var(--border-color); border-radius: 8px; background: transparent; color: var(--text-secondary); font-size: 13px; cursor: pointer; }
.btn-cancel:hover { background: var(--bg-input); }
.main-layout { flex: 1; display: flex; overflow: hidden; }
.sidebar { width: 220px; flex-shrink: 0; border-right: 1px solid var(--border-color); display: flex; flex-direction: column; }
.sidebar-header { display: flex; align-items: center; justify-content: space-between; padding: 16px 18px; }
.sidebar-header h3 { color: var(--text-secondary); font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 1px; }
.group-list { flex: 1; overflow-y: auto; padding: 0 8px; }
.group-item { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 8px; cursor: pointer; color: var(--text-secondary); font-size: 14px; transition: all 0.15s; margin-bottom: 2px; }
.group-item:hover { background: var(--bg-input); color: var(--text-primary); }
.group-item.active { background: rgba(79, 140, 247, 0.12); color: var(--primary); }
.group-count { margin-left: auto; font-size: 12px; opacity: 0.5; }
.content { flex: 1; display: flex; flex-direction: column; overflow: hidden; }
.content-header { display: flex; align-items: center; justify-content: space-between; padding: 16px 24px; }
.content-header h3 { color: var(--text-primary); font-size: 16px; font-weight: 500; }
.empty-state { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 16px; color: var(--text-secondary); font-size: 14px; }
.conn-grid { flex: 1; overflow-y: auto; padding: 0 24px 24px; display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 14px; align-content: start; }
.conn-card { background: var(--bg-card); border: 1px solid var(--border-color); border-radius: 10px; padding: 16px; cursor: pointer; transition: border-color 0.2s, transform 0.15s; }
.conn-card:hover { border-color: rgba(79, 140, 247, 0.3); transform: translateY(-1px); }
.card-top { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
.protocol-badge { font-size: 11px; font-weight: 600; padding: 3px 10px; border-radius: 4px; letter-spacing: 0.5px; }
.protocol-badge.ssh { background: rgba(0, 200, 83, 0.12); color: #00c853; }
.protocol-badge.rdp { background: rgba(41, 121, 255, 0.12); color: #2979ff; }
.protocol-badge.vnc { background: rgba(255, 171, 0, 0.12); color: #ffab00; }
.protocol-badge.telnet { background: rgba(255, 82, 82, 0.12); color: #ff5252; }
.card-menu-btn { background: none; border: none; color: var(--text-secondary); cursor: pointer; padding: 4px; border-radius: 4px; opacity: 0; transition: opacity 0.15s; }
.conn-card:hover .card-menu-btn { opacity: 1; }
.card-menu-btn:hover { background: var(--bg-input); color: var(--text-primary); }
.conn-name { color: var(--text-primary); font-size: 15px; font-weight: 500; margin-bottom: 4px; }
.conn-host { color: var(--text-secondary); font-size: 13px; font-family: 'Cascadia Code', 'Consolas', monospace; }
.conn-note { color: var(--text-secondary); font-size: 12px; margin-top: 6px; opacity: 0.6; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dialog-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.55); display: flex; align-items: center; justify-content: center; z-index: 1000; }
.dialog { background: #161b2e; border: 1px solid var(--border-color); border-radius: 14px; width: 420px; max-height: 85vh; overflow: hidden; display: flex; flex-direction: column; box-shadow: 0 16px 48px rgba(0,0,0,0.5); }
.dialog-header { display: flex; align-items: center; justify-content: space-between; padding: 18px 22px; border-bottom: 1px solid var(--border-color); }
.dialog-header h3 { color: var(--text-primary); font-size: 16px; font-weight: 500; }
.btn-close { background: none; border: none; color: var(--text-secondary); cursor: pointer; padding: 4px; border-radius: 4px; display: flex; }
.btn-close:hover { color: var(--text-primary); background: var(--bg-input); }
.dialog-form { padding: 18px 22px 22px; overflow-y: auto; }
.form-row { display: flex; flex-direction: column; gap: 5px; margin-bottom: 14px; }
.form-row label { color: var(--text-secondary); font-size: 12px; font-weight: 500; }
.form-input { padding: 9px 12px; border: 1px solid var(--border-color); border-radius: 7px; background: rgba(0,0,0,0.25); color: var(--text-primary); font-size: 13px; outline: none; transition: border-color 0.2s; }
.form-input:focus { border-color: var(--primary); }
.form-input::placeholder { color: var(--text-secondary); opacity: 0.5; }
.form-textarea { resize: vertical; min-height: 52px; font-family: inherit; }
.group-input-wrap { position: relative; }
.form-actions { display: flex; gap: 10px; justify-content: flex-end; margin-top: 18px; }
.detail-dialog { width: 380px; }
.detail-body { padding: 18px 22px; overflow-y: auto; }
.detail-field { display: flex; align-items: center; justify-content: space-between; padding: 10px 0; border-bottom: 1px solid rgba(255,255,255,0.04); }
.detail-field label { color: var(--text-secondary); font-size: 12px; font-weight: 500; flex-shrink: 0; }
.detail-field span { color: var(--text-primary); font-size: 13px; text-align: right; word-break: break-all; }
.detail-actions { display: flex; gap: 10px; justify-content: flex-end; padding: 14px 22px; border-top: 1px solid var(--border-color); }
</style>
