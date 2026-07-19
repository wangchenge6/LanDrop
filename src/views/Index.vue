<template>
  <div class="index-page">
    <!-- 顶部客户端控制栏 -->
    <header class="top-bar">
      <div class="top-left">
        <div class="app-logo">
          <svg viewBox="0 0 32 32" width="22" height="22">
            <path d="M16 2L2 16l14 14 14-14z" fill="#007aff"/>
            <path d="M16 6L6 16l10 10 10-10z" fill="#fff" opacity="0.3"/>
          </svg>
        </div>
        <h2 class="app-title">WRN远程</h2>
      </div>
      
      <div class="top-right">
        <button class="btn-nav-icon" title="刷新" @click="refreshPage"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67" fill="none" stroke="currentColor" stroke-width="1.5"/></svg></button>
        <span class="window-divider"></span>
        <button class="btn-win-ctrl" title="最小化" @click="minimizeWindow">
          <svg viewBox="0 0 24 24" width="14" height="14"><line x1="5" y1="12" x2="19" y2="12" stroke="currentColor" stroke-width="1.5"/></svg>
        </button>
        <button class="btn-win-ctrl btn-close-app" title="关闭" @click="closeWindow">
          <svg viewBox="0 0 24 24" width="14" height="14">
            <line x1="6" y1="6" x2="18" y2="18" stroke="currentColor" stroke-width="1.5"/>
            <line x1="6" y1="18" x2="18" y2="6" stroke="currentColor" stroke-width="1.5"/>
          </svg>
        </button>
      </div>
    </header>

    <div class="main-layout">
      <!-- 侧边栏：菜单 + 设备列表 -->
      <aside class="sidebar">
        <!-- 搜索框 -->
        <div class="sidebar-search">
          <div class="search-box">
            <input v-model="searchQuery" type="text" placeholder="搜索设备/连接..." @input="filterConnections">
          </div>
        </div>

        <div class="menu-scroll-area">
          <!-- 我的设备 -->
          <div class="menu-section">
            <div class="section-title" @click="myDevicesExpanded = !myDevicesExpanded">
              <svg viewBox="0 0 24 24" width="16" height="16" class="title-icon"><rect x="2" y="3" width="20" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="1.5"/><line x1="8" y1="21" x2="16" y2="21" stroke="currentColor" stroke-width="1.5"/><line x1="12" y1="17" x2="12" y2="21" stroke="currentColor" stroke-width="1.5"/></svg>
              <span>我的设备</span>
              <svg viewBox="0 0 24 24" width="12" height="12" class="arrow-icon" :class="{rotated: myDevicesExpanded}"><polyline points="6 9 12 15 18 9" fill="none" stroke="currentColor" stroke-width="2"/></svg>
            </div>
            
            <div class="device-list" v-show="myDevicesExpanded">
              <div 
                v-for="conn in sortedConnections" 
                :key="conn.id" 
                class="device-item" 
                :class="{active: activeConnId === conn.id}" 
                @click="selectConnection(conn)"
              >
                <div class="device-icon" :class="'conn-status-' + conn._status">
                  <svg viewBox="0 0 24 24" width="14" height="14"><rect x="3" y="3" width="7" height="7" fill="currentColor"/><rect x="14" y="3" width="7" height="7" fill="currentColor"/><rect x="14" y="14" width="7" height="7" fill="currentColor"/><rect x="3" y="14" width="7" height="7" fill="currentColor"/></svg>
                </div>
                <span class="device-name">{{ conn.name }}</span>
                <span class="conn-status-dot" :class="conn._status"></span>
              </div>
              <div class="device-item" :class="{active: showingAllConnections}" @click="showAllConnections">
                <div class="device-icon all-icon"></div>
                <span class="device-name">全部连接 ({{ connections.length }})</span>
              </div>
            </div>
          </div>

          <!-- 远程协助 -->
          <div class="menu-section">
            <div class="section-title" @click="remoteAssistExpanded = !remoteAssistExpanded">
              <svg viewBox="0 0 24 24" width="16" height="16" class="title-icon"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="9" cy="7" r="4" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M23 21v-2a4 4 0 0 0-3-3.87" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M16 3.13a4 4 0 0 1 0 7.75" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>
              <span>远程协助</span>
              <svg viewBox="0 0 24 24" width="12" height="12" class="arrow-icon" :class="{rotated: remoteAssistExpanded}"><polyline points="6 9 12 15 18 9" fill="none" stroke="currentColor" stroke-width="2"/></svg>
            </div>
            <div class="device-list" v-show="remoteAssistExpanded">
              <div class="device-item"><div class="device-icon helper-icon"></div><span class="device-name">开始协助</span></div>
              <div class="device-item"><div class="device-icon star-icon"></div><span class="device-name">收藏设备</span></div>
            </div>
          </div>

        </div>
 
        <!-- 底部设置按钮 -->
        <div class="sidebar-footer">
          <button class="btn-settings" @click="showGroupDialog = true">
            <svg viewBox="0 0 24 24" width="16" height="16"><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>
            <span>设置</span>
          </button>
        </div>
      </aside>

      <!-- 主内容区：看板样式 -->
      <main class="content">
        <div v-if="currentConn" class="dashboard-card">
          <!-- 设备顶部基本信息 -->
          <div class="dashboard-header">
            <span class="status-badge">离线</span>
            <h3 class="device-title-text">{{ currentConn.name }}</h3>
            
            <div class="header-actions">
              <button class="btn-text-action" @click="openEditDialog(currentConn)">编辑信息</button>
              <button class="btn-text-action danger" @click="confirmDelete(currentConn)">删除</button>
            </div>
          </div>

          <!-- 桌面大图预览区 -->
          <div class="preview-container">
            <div class="mock-screen" :class="currentConn.protocol.toLowerCase()">
              <div class="protocol-overlay-badge">{{ currentConn.protocol }}</div>
              <div class="host-info-text">{{ currentConn.host }}:{{ currentConn.port }}</div>
            </div>
            <!-- 预览区底部的控制条 -->
            <div class="preview-toolbar">
              <button class="toolbar-item" @click="showDetail(currentConn)">
                <svg viewBox="0 0 24 24" width="16" height="16"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" fill="none" stroke="currentColor" stroke-width="1.5"/><polyline points="14 2 14 8 20 8" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>
                <span>文件传输 (参数详情)</span>
              </button>
              <span class="toolbar-divider"></span>
              <button class="toolbar-item" @click="showDetail(currentConn)">
                <svg viewBox="0 0 24 24" width="16" height="16"><circle cx="12" cy="12" r="1" fill="currentColor"/><circle cx="19" cy="12" r="1" fill="currentColor"/><circle cx="5" cy="12" r="1" fill="currentColor"/></svg>
                <span>更多</span>
              </button>
            </div>
          </div>

          <!-- 快速启动区域 -->
          <div class="quick-start-section">
            <h4 class="section-subtitle">快速启动</h4>
            <div class="quick-grid">
              <!-- 备注展示卡片 -->
              <div v-if="currentConn.note" class="app-mock-card">
                <div class="app-icon-box note-icon">📝</div>
                <div class="app-card-info">
                  <div class="app-name">设备备注</div>
                  <div class="app-desc">{{ currentConn.note }}</div>
                </div>
              </div>
              
              <!-- 添加新连接按钮卡片 -->
              <div class="dashed-add-card" @click="openAddDialog">
                <div class="add-circle-icon">+</div>
                <span>添加</span>
              </div>
            </div>
          </div>
        </div>

        <!-- 空数据兜底状态 -->
        <div v-else class="empty-dashboard">
          <div class="dashed-add-card large" @click="openAddDialog">
            <div class="add-circle-icon">+</div>
            <span>暂无选中的设备，点击创建新连接</span>
          </div>
        </div>
      </main>
    </div>

    <!-- 原有对话框保持 Teleport 逻辑，仅做浅色 UI 样式升级 -->
    <Teleport to="body">
      <div v-if="showForm" class="dialog-overlay" @click.self="closeForm">
        <div class="dialog">
          <div class="dialog-header-form">
            <h3>{{ editingConn ? '编辑连接' : '添加连接' }}</h3>
            <button class="btn-close" @click="closeForm">✕</button>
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
            <div class="form-row-group">
              <div class="form-row flex-1">
                <label>主机</label>
                <input v-model="form.host" type="text" placeholder="IP 或域名" required class="form-input" />
              </div>
              <div class="form-row width-100">
                <label>端口</label>
                <input v-model.number="form.port" type="number" required class="form-input" />
              </div>
            </div>
            <div class="form-row">
              <label>用户名</label>
              <input v-model="form.username" type="text" placeholder="用户名" class="form-input" />
            </div>
            <div class="form-row">
              <label>密码</label>
              <input v-model="form.password" type="password" placeholder="密码" class="form-input" />
            </div>
            <div class="form-row">
              <label>备注</label>
              <textarea v-model="form.note" placeholder="备注信息" class="form-input form-textarea" rows="2"></textarea>
            </div>
            <div class="form-actions">
              <button type="button" class="btn-cancel" @click="closeForm">取消</button>
              <button type="submit" class="btn-primary-action" :disabled="saving">
                {{ saving ? '保存中...' : '确定' }}
              </button>
            </div>
          </form>
        </div>
      </div>
    </Teleport>

    <!-- 详情弹窗 -->
    <Teleport to="body">
      <div v-if="detailConn" class="dialog-overlay" @click.self="detailConn = null">
        <div class="dialog detail-dialog">
          <div class="dialog-header-form">
            <h3>{{ detailConn.name }} 参数配置</h3>
            <button class="btn-close" @click="detailConn = null">✕</button>
          </div>
          <div class="detail-body">
            <div class="detail-field"><label>协议</label><span>{{ detailConn.protocol }}</span></div>
            <div class="detail-field"><label>主机地址</label><span>{{ detailConn.host }}</span></div>
            <div class="detail-field"><label>连接端口</label><span>{{ detailConn.port }}</span></div>
            <div class="detail-field"><label>用户名</label><span>{{ detailConn.username || '-' }}</span></div>
            <div class="detail-field" v-if="detailConn.note"><label>备注</label><span>{{ detailConn.note }}</span></div>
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

const searchQuery = ref('')
const connections = ref([])
const loading = ref(true)
const activeGroup = ref('')

// 新增：当前激活选中的连接 ID
const activeConnId = ref(null)

const filteredConnections = computed(() => {
  let list = connections.value
  const q = searchQuery.value.toLowerCase().trim()
  if (q) {
    list = list.filter(c =>
      c.name.toLowerCase().includes(q) ||
      c.host.toLowerCase().includes(q) ||
      c.protocol.toLowerCase().includes(q)
    )
  }
  return list
})

// 动态追踪当前选中的设备连接对象
const currentConn = computed(() => {
  if (activeConnId.value) {
    return connections.value.find(c => c.id === activeConnId.value) || filteredConnections.value[0]
  }
  return filteredConnections.value[0] || null
})

function selectConnection(conn) {
  activeConnId.value = conn.id
}

// 表单逻辑保持
const showForm = ref(false)
const editingConn = ref(null)
const saving = ref(false)
const protocolPorts = { SSH: 22, RDP: 3389, VNC: 5900, Telnet: 23 }

const form = ref({
  name: '', host: '', port: 22, username: '', password: '', protocol: 'SSH', group: '', note: ''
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
    const url = editingConn.value ? `/api/connections/${editingConn.value.id}` : '/api/connections'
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
      activeConnId.value = data.id
    }
    closeForm()
  } catch (e) {
    console.error('保存失败', e)
  } finally {
    saving.value = false
  }
}

const detailConn = ref(null)
function showDetail(conn) {
  detailConn.value = conn
}

async function confirmDelete(conn) {
  if (!confirm(`确定删除连接"${conn.name}"？`)) return
  try {
    await fetch(`/api/connections/${conn.id}`, { method: 'DELETE' })
    connections.value = connections.value.filter(c => c.id !== conn.id)
    if (activeConnId.value === conn.id) {
      activeConnId.value = connections.value[0]?.id || null
    }
  } catch (e) {
    console.error('删除失败', e)
  }
}

const myDevicesExpanded = ref(true)
const remoteAssistExpanded = ref(true)
const statusMap = ref({})
const showingAllConnections = ref(false)

const sortedConnections = computed(() => {
  const list = [...filteredConnections.value]
  list.forEach(c => { c._status = statusMap.value[c.id] || 'offline' })
  list.sort((a, b) => {
    const oa = a._status === 'online' ? 0 : 1
    const ob = b._status === 'online' ? 0 : 1
    if (oa !== ob) return oa - ob
    return a.name.localeCompare(b.name)
  })
  return list
})

function showAllConnections() {
  showingAllConnections.value = true
  activeConnId.value = null
}

function refreshPage() { fetchConnections() }
function minimizeWindow() { if (window.pywebview && window.pywebview.api) window.pywebview.api.minimize_window() }
function closeWindow() { if (window.pywebview && window.pywebview.api) window.pywebview.api.hide_window(); else if (window.pywebview) window.pywebview.minimize() }

const showGroupDialog = ref(false)

async function fetchConnections() {
  try {
    const [res, pingRes] = await Promise.all([
      fetch('/api/connections'),
      fetch('/api/connections/ping-all').then(r => r.json()).catch(() => ({}))
    ])
    connections.value = await res.json()
    statusMap.value = pingRes
    connections.value.forEach(c => { c._status = pingRes[c.id] || 'offline' })
    if (connections.value.length > 0 && !activeConnId.value) {
      activeConnId.value = connections.value[0].id
    }
  } catch (e) {
    console.error('加载连接失败', e)
  } finally {
    loading.value = false
  }
}

onMounted(fetchConnections)


</script>

<style scoped>
/* 全局浅色主色调 */
.index-page { 
  width: 100%; 
  height: 100%; 
  display: flex; 
  flex-direction: column; 
  background: #f4f5f8; 
  color: #333333;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
}

/* 顶部栏样式还原 */
.top-bar { 
  display: flex; 
  align-items: center; 
  justify-content: space-between; 
  padding: 8px 16px; 
  background: #f4f5f8;
  border-bottom: 1px solid #e1e3e6;
  user-select: none;
}
.top-left { display: flex; align-items: center; gap: 12px; }
.app-title { font-size: 14px; font-weight: 500; color: #111; }

.top-right { display: flex; align-items: center; gap: 4px; }
.btn-nav-icon { background: none; border: none; color: #555; padding: 6px; cursor: pointer; display: flex; border-radius: 4px; position: relative; }
.btn-nav-icon:hover { background: #e8eaeF; }
.badge-wrapper { position: relative; }

.window-divider { width: 1px; height: 14px; background: #d0d2d6; margin: 0 8px; }
.btn-win-ctrl { background: none; border: none; color: #666; width: 28px; height: 28px; display: flex; align-items: center; justify-content: center; cursor: pointer; }
.btn-win-ctrl:hover { background: #e8eaeF; }
.btn-close-app:hover { background: #ff4d4f !important; color: white !important; }

/* 侧边栏与列表布局 */
.main-layout { flex: 1; display: flex; overflow: hidden; }
.sidebar { width: 250px; flex-shrink: 0; background: #eaecf0; border-right: 1px solid #dcdfe4; display: flex; flex-direction: column; }
.sidebar-search { padding: 10px 14px; }
.search-box { background: #dfe2e7; border-radius: 6px; padding: 4px 10px; }
.search-box input { width: 100%; background: none; border: none; outline: none; font-size: 12px; color: #333; }

.menu-scroll-area { flex: 1; overflow-y: auto; padding: 5px 0; }
.menu-section { margin-bottom: 12px; }
.section-title { display: flex; align-items: center; padding: 6px 14px; font-size: 12px; color: #222; font-weight: 600; cursor: pointer; }
.title-icon { margin-right: 8px; color: #555; }
.arrow-icon { margin-left: auto; color: #888; }

.device-list { padding: 2px 8px; }
.device-item { 
  display: flex; 
  align-items: center; 
  gap: 10px; 
  padding: 8px 12px; 
  border-radius: 6px; 
  cursor: pointer; 
  color: #444; 
  font-size: 13px; 
  margin-bottom: 2px;
  position: relative;
}
.device-item:hover { background: #e1e4e9; }
.device-item.active { 
  background: #e1e6f0; 
  color: #0066ff; 
  font-weight: 500;
}
/* 还原选中项左侧蓝条 */
.device-item.active::before {
  content: '';
  position: absolute;
  left: 0;
  top: 8px;
  bottom: 8px;
  width: 3px;
  background: #0066ff;
  border-radius: 0 2px 2px 0;
}
.device-icon { color: #777; display: flex; align-items: center; }
.device-item.active .device-icon { color: #0066ff; }

/* 固定的 mock 图标样式 */
.all-icon::before { content: "💻"; font-size: 13px; }
.market-icon::before { content: "👜"; font-size: 13px; }
.helper-icon::before { content: "🤝"; font-size: 13px; }
.star-icon::before { content: "⭐"; font-size: 13px; }

.sidebar-footer { padding: 10px; border-top: 1px solid #dcdfe4; }
.btn-settings { width: 100%; display: flex; align-items: center; gap: 8px; background: none; border: none; padding: 8px 12px; color: #333; font-size: 13px; cursor: pointer; border-radius: 6px; }
.btn-settings:hover { background: #e1e4e9; }

/* 右侧大白看板容器 */
.content { flex: 1; padding: 16px; overflow-y: auto; display: flex; flex-direction: column; }
.dashboard-card { background: #ffffff; border-radius: 8px; flex: 1; display: flex; flex-direction: column; padding: 24px; box-shadow: 0 1px 3px rgba(0,0,0,0.05); }

.dashboard-header { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; }
.status-badge { background: #e4e6eb; color: #65676b; font-size: 11px; font-weight: 500; padding: 2px 8px; border-radius: 4px; }
.device-title-text { font-size: 20px; font-weight: 600; color: #1c1e21; }
.header-actions { margin-left: auto; display: flex; gap: 12px; }
.btn-text-action { background: none; border: none; color: #0066ff; font-size: 13px; cursor: pointer; }
.btn-text-action.danger { color: #ff4d4f; }
.btn-text-action:hover { text-decoration: underline; }

/* 预览图区域适配 Windows 经典底图效果 */
.preview-container { 
  background: #f0f2f5; 
  border-radius: 6px; 
  overflow: hidden; 
  border: 1px solid #e4e6eb;
  margin-bottom: 24px;
}
.mock-screen { 
  height: 320px; 
  background: linear-gradient(135deg, #3a9efd 0%, #1a5ec2 100%); 
  position: relative; 
  display: flex; 
  align-items: center; 
  justify-content: center;
}
/* 模拟系统桌面壁纸的抽象线条效果 */
.mock-screen::after {
  content: "❖";
  font-size: 120px;
  color: rgba(255, 255, 255, 0.15);
  position: absolute;
  right: 15%;
}
.protocol-overlay-badge { position: absolute; top: 12px; left: 12px; background: rgba(0,0,0,0.4); color: white; padding: 2px 8px; border-radius: 4px; font-size: 11px; font-weight: bold; }
.host-info-text { color: rgba(255,255,255,0.8); font-family: monospace; font-size: 14px; }

/* 预览条下方工具栏 */
.preview-toolbar { display: flex; background: #ffffff; border-top: 1px solid #e4e6eb; }
.toolbar-item { flex: 1; display: flex; align-items: center; justify-content: center; gap: 8px; height: 48px; border: none; background: none; color: #444; font-size: 13px; cursor: pointer; }
.toolbar-item:hover { background: #f8f9fa; color: #0066ff; }
.toolbar-divider { width: 1px; background: #e4e6eb; margin: 12px 0; }

/* 快速启动栏 */
.section-subtitle { font-size: 13px; color: #65676b; margin-bottom: 12px; font-weight: 500; }
.quick-grid { display: flex; gap: 16px; flex-wrap: wrap; }

.app-mock-card { width: 180px; padding: 12px; border: 1px solid #e4e6eb; border-radius: 6px; display: flex; align-items: center; gap: 12px; background: #fafdff; }
.app-icon-box { width: 36px; height: 36px; background: #e6f0ff; border-radius: 6px; display: flex; align-items: center; justify-content: center; font-size: 18px; }
.app-card-info { overflow: hidden; }
.app-name { font-size: 13px; font-weight: 500; color: #222; }
.app-desc { font-size: 11px; color: #777; white-space: nowrap; text-overflow: ellipsis; overflow: hidden; }

/* 还原虚线框样式 */
.dashed-add-card { 
  width: 120px; 
  height: 62px; 
  border: 1px dashed #ccd0d5; 
  border-radius: 6px; 
  display: flex; 
  flex-direction: column; 
  align-items: center; 
  justify-content: center; 
  gap: 4px;
  cursor: pointer; 
  color: #65676b;
  font-size: 12px;
  background: #fafbfc;
}
.dashed-add-card:hover { border-color: #0066ff; color: #0066ff; background: #f5f9ff; }
.add-circle-icon { width: 20px; height: 20px; border-radius: 50%; background: #f0f2f5; display: flex; align-items: center; justify-content: center; font-size: 14px; font-weight: bold; color: #65676b; }
.dashed-add-card:hover .add-circle-icon { background: #e6f0ff; color: #0066ff; }

/* 兜底 */
.empty-dashboard { flex: 1; display: flex; align-items: center; justify-content: center; background: white; border-radius: 8px; }
.dashed-add-card.large { width: 300px; height: 150px; }

/* 浅色模态弹窗 */
.dialog-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.4); display: flex; align-items: center; justify-content: center; z-index: 1000; }
.dialog { background: #ffffff; border-radius: 8px; width: 400px; box-shadow: 0 4px 16px rgba(0,0,0,0.15); display: flex; flex-direction: column; color: #333; border: 1px solid #ccc; }
.dialog-header-form { display: flex; align-items: center; justify-content: space-between; padding: 16px 20px; border-bottom: 1px solid #eee; }
.dialog-header-form h3 { font-size: 15px; font-weight: 600; }
.btn-close { background: none; border: none; font-size: 16px; cursor: pointer; color: #999; }
.dialog-form { padding: 16px 20px; }
.form-row { display: flex; flex-direction: column; gap: 4px; margin-bottom: 12px; }
.form-row-group { display: flex; gap: 10px; }
.flex-1 { flex: 1; }
.width-100 { width: 100px; }
.form-row label { font-size: 12px; color: #666; font-weight: 500; }
.form-input { padding: 8px 10px; border: 1px solid #ccc; border-radius: 4px; background: #fff; color: #333; font-size: 13px; outline: none; }
.form-input:focus { border-color: #0066ff; }
.form-textarea { resize: none; }
.form-actions { display: flex; gap: 8px; justify-content: flex-end; margin-top: 20px; }
.btn-cancel { padding: 6px 14px; border: 1px solid #ccc; background: #fff; border-radius: 4px; cursor: pointer; font-size: 12px; }
.btn-primary-action { padding: 6px 14px; border: none; background: #0066ff; color: white; border-radius: 4px; cursor: pointer; font-size: 12px; }

.detail-body { padding: 16px 20px; }
.detail-field { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #eee; font-size: 13px; }
.detail-field label { color: #666; }
.detail-field span { font-weight: 500; }

.arrow-icon { transition: transform 0.2s ease; }
.arrow-icon.rotated { transform: rotate(180deg); }
</style>
