<template>
<div class="index-page">
<header class="top-bar">
<div class="top-left">
<div class="app-logo">
<svg viewBox="0 0 32 32" width="22" height="22">
<path d="M16 2L2 16l14 14 14-14z" fill="#007aff"/>
<path d="M16 6L6 16l10 10 10-10z" fill="#fff" opacity="0.3"/>
</svg></div><h2 class="app-title">WRN远程</h2></div>
<div class="top-right">
<button class="btn-nav-icon" title="刷新" @click="refreshAll"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67" fill="none" stroke="currentColor" stroke-width="1.5"/></svg></button>
<span class="window-divider"></span>
<button class="btn-win-ctrl" title="最小化" @click="minimizeWindow"><svg viewBox="0 0 24 24" width="14" height="14"><line x1="5" y1="12" x2="19" y2="12" stroke="currentColor" stroke-width="1.5"/></svg></button>
<button class="btn-win-ctrl btn-close-app" title="关闭" @click="closeWindow"><svg viewBox="0 0 24 24" width="14" height="14"><line x1="6" y1="6" x2="18" y2="18" stroke="currentColor" stroke-width="1.5"/><line x1="6" y1="18" x2="18" y2="6" stroke="currentColor" stroke-width="1.5"/></svg></button>
</div></header>
<div class="main-layout">
<aside class="sidebar">
<div class="sidebar-search"><div class="search-box"><input v-model="searchQuery" type="text" placeholder="搜索设备..."></div></div>
<div class="menu-scroll-area">
<div class="menu-section">
<div class="section-title" @click="myDevicesExpanded = !myDevicesExpanded">
<svg viewBox="0 0 24 24" width="16" height="16" class="title-icon"><rect x="2" y="3" width="20" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="1.5"/><line x1="8" y1="21" x2="16" y2="21" stroke="currentColor" stroke-width="1.5"/><line x1="12" y1="17" x2="12" y2="21" stroke="currentColor" stroke-width="1.5"/></svg>
<span>我的连接</span>
<span class="cnt">({{devices.length}})</span>
<svg viewBox="0 0 24 24" width="12" height="12" class="arrow" :class="{r:myDevicesExpanded}"><polyline points="6 9 12 15 18 9" fill="none" stroke="currentColor" stroke-width="2"/></svg>
</div>
<div class="device-list" v-show="myDevicesExpanded">
<div v-for="d in sortedDevices" :key="d.id" class="device-item" :class="{active:activeDeviceId===d.id}" @click="selectDevice(d)">
<div class="dev-icon"><svg viewBox="0 0 24 24" width="14" height="14"><circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M4 22c0-4.418 3.582-8 8-8s8 3.582 8 8" fill="none" stroke="currentColor" stroke-width="1.5"/></svg></div>
<span class="name">{{d.device_name}}</span>
<span class="dot" :class="d.online?'on':'off'"></span>
<button v-if="d.online && activeDeviceId!==d.id" class="btn-connect" @click.stop="selectDevice(d)">一键连接</button>
<button v-else-if="activeDeviceId===d.id" class="btn-connecting" disabled>已选择</button>
</div>
<div v-if="devices.length===0" class="device-item muted"><span>暂无设备，登录后自动注册</span></div>
</div></div>
<div class="menu-section">
<div class="section-title" @click="userExpanded=!userExpanded">
<svg viewBox="0 0 24 24" width="16" height="16" class="title-icon"><circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M4 22c0-4.418 3.582-8 8-8s8 3.582 8 8" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>
<span>{{userName}}</span><span class="dev-tag" v-if="deviceName"> {{deviceName}}</span>
<svg viewBox="0 0 24 24" width="12" height="12" class="arrow" :class="{r:userExpanded}"><polyline points="6 9 12 15 18 9" fill="none" stroke="currentColor" stroke-width="2"/></svg>
</div>
<div class="device-list" v-show="userExpanded">
<div class="device-item" @click="logout"><span class="name">退出登录</span></div>
</div></div>
</div>
</aside>
<main class="content">
<div v-if="activeDevice && activeDevice.online" class="p2p-card">
<div class="p2p-header">
<button class="btn-back" @click="closeP2PView">← 返回</button>
<h3>{{activeDevice.device_name}}</h3>
<span class="tag on">在线</span>
<span class="addr">{{activeDevice.ip}}:{{activeDevice.port}}</span>
<div class="p2p-actions"><button v-if="connecting" class="btn-disconnect" disabled>连接中...</button><button v-else class="btn-disconnect" @click="disconnectP2P">断开</button></div>
</div>
<div class="p2p-viewer">
<div class="canvas-wrap" ref="canvasWrapper">
<canvas ref="remoteCanvas" @mousemove="onCanvasMouseMove" @mousedown="onCanvasMouseDown" @mouseup="onCanvasMouseUp" @wheel="onCanvasWheel" @contextmenu.prevent></canvas>
<div v-if="connecting" class="overlay"><div class="spin"></div><p>{{connectMsg}}</p></div>
</div>
<div class="p2p-controls">
<label class="ctrl"><input type="checkbox" v-model="inputOn" /> 键盘/鼠标控制</label>
<div class="p2p-msg-box">
<input v-model="msgText" type="text" placeholder="测试消息..." class="msg-input" @keyup.enter="sendP2PMsg" />
<button class="msg-send" @click="sendP2PMsg">发送</button>
</div>
<span class="fps" v-if="fps>0">{{fps}} FPS</span>
<span class="dev-info" v-if="activeDevice">{{activeDevice.hostname}}</span>
<span class="p2p-status" :class="p2pOnline?&quot;on&quot;:&quot;off&quot;">{{p2pOnline?&quot;已打洞&quot;:&quot;未连接&quot;}}</span>
<span class="dev-info" v-if="p2pPublic" title="外层地址">{{p2pPublic}}</span>
</div></div></div>
<div class="p2p-message-log" ref="messageLogRef" v-if="messageLog.length>0">
<div v-for="(msg,i) in messageLog" :key="i" class="msg-item"><span class="msg-time">{{msg.time}}</span><span class="msg-text">{{msg.text}}</span></div>
</div>
<div v-else-if="currentConn" class="conn-card">
<div class="conn-header">
<span class="tag off">离线</span>
<h3>{{currentConn.name}}</h3>
<div class="header-actions"><button class="btn-act" @click="openEditDialog(currentConn)">编辑</button><button class="btn-act danger" @click="confirmDelete(currentConn)">删除</button></div>
</div>
<div class="conn-preview"><div class="mock-screen"><span class="proto">{{currentConn.protocol}}</span><span class="haddr">{{currentConn.host}}:{{currentConn.port}}</span></div></div>
</div>
<div v-else class="empty-state"><div class="empty-icon">
<svg viewBox="0 0 48 48" width="48" height="48"><circle cx="24" cy="24" r="20" fill="none" stroke="currentColor" stroke-width="2"/><path d="M24 16v10M24 30v2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
</div><p v-if="devices.length===0">暂无同账号在线设备</p><p v-else>点击左侧在线设备进行远程桌面连接</p></div>
</main>
</div>
</div>
</template>
<script setup>
import {ref,computed,onMounted,onUnmounted} from "vue"
import {useRouter} from "vue-router"
import {useUserStore} from "../stores/user"
const router=useRouter();const userStore=useUserStore()
const searchQuery=ref("");const devices=ref([])
const activeDeviceId=ref(null);const connecting=ref("")
const connectMsg=ref("");const inputOn=ref(false)
const fps=ref(0);const myDevicesExpanded=ref(true)
const userExpanded=ref(false)
const messageLog=ref([])
const messageLogRef=ref(null)
let frameTimer=null;let deviceTimer=null
let inboxTimer=null
let frameCount=0;let lastFps=Date.now();let lastFid=null
const userName=computed(()=>userStore.currentUser?.username||"用户")
const deviceName=computed(()=>userStore.currentDeviceName||"")
const activeDevice=computed(()=>activeDeviceId.value?devices.value.find(d=>d.id===activeDeviceId.value)||null:null)
const sortedDevices=computed(()=>{const l=[...devices.value];l.sort((a,b)=>{if(a.online!==b.online)return a.online?-1:1;return(b.last_seen||"")>(a.last_seen||"")?1:-1});return l})
async function fetchDevices(){try{const did=userStore.currentDeviceId;const r=await fetch((import.meta.env.VITE_CENTRAL_API||"http://118.178.242.223:8110")+"/api/devices?username="+encodeURIComponent(userName.value)+(did?"&exclude_device_id="+encodeURIComponent(did):""));if(r.ok){const d=await r.json();if(d.devices)devices.value=d.devices.filter(x=>x.device_name&&!x.device_name.startsWith("unknown"))}}catch(e){}}
function selectDevice(d){if(!d.online)return;activeDeviceId.value=d.id;connectP2P(d)}
function closeP2PView(){disconnectP2P();activeDeviceId.value=null}
async function connectP2P(d){if(connecting.value)return;connecting.value=d.id;connectMsg.value="正在连接P2P网络..."
const s=await api("/api/p2p/status");if(!s||!s.running){const myPeerId = userStore.currentDeviceName ? (userName.value + "_" + userStore.currentDeviceName) : "";await api("/api/p2p/start",{method:"POST",body:JSON.stringify({server_host:"118.178.242.223",server_port:8110,peer_id:myPeerId})})}
connectMsg.value="正在打洞连接 "+d.p2p_peer_id+" ...";logToInbox("开始打洞 -> "+d.p2p_peer_id+" ("+d.ip+":"+d.port+")")
const r=await api("/api/p2p/connect",{method:"POST",body:JSON.stringify({peer_id:d.p2p_peer_id})})
if(r&&r.success){connecting.value="";connectMsg.value="";logToInbox("P2P 连接成功: "+d.p2p_peer_id);await api("/api/p2p/screen/request",{method:"POST",body:JSON.stringify({start:true})});startFrame();startInboxPoll();startP2PStatus()}else{connectMsg.value="连接失败";setTimeout(()=>{connecting.value=""},2000)}}
const p2pOnline=ref(false)
const p2pAddr=ref("")
const p2pPublic=ref("")
const msgText=ref("")
let p2pStatusTimer=null

async function checkP2PStatus(){try{const s=await api("/api/p2p/status");p2pOnline.value=!!(s&&s.connected);p2pAddr.value=s?.local_addr||"";p2pPublic.value=s?.public_addr||""}catch(e){p2pOnline.value=false}}

async function sendP2PMsg(){if(!msgText.value.trim())return;const r=await api("/api/p2p/message",{method:"POST",body:JSON.stringify({text:msgText.value,relay:false})});if(r&&r.success){msgText.value=""}else{msgText.value="发送失败"}}

function startP2PStatus(){stopP2PStatus();checkP2PStatus();p2pStatusTimer=setInterval(checkP2PStatus,3000)}
function stopP2PStatus(){if(p2pStatusTimer){clearInterval(p2pStatusTimer);p2pStatusTimer=null}}

function logToInbox(msg){
    messageLog.value.push({text:msg,time:new Date().toLocaleTimeString()})
}
async function pollInbox(){
    const r=await api("/api/p2p/inbox")
    if(r&&r.messages&&r.messages.length>0){
        for(const m of r.messages){
            messageLog.value.push({text:m,time:new Date().toLocaleTimeString()})
        }
        // Keep max 200 messages
        if(messageLog.value.length>200) messageLog.value=messageLog.value.slice(-200)
        // Auto scroll to bottom
        setTimeout(()=>{
            if(messageLogRef.value) messageLogRef.value.scrollTop=messageLogRef.value.scrollHeight
        },50)
    }
}
function startInboxPoll(){
    stopInboxPoll()
    inboxTimer=setInterval(pollInbox,1500)
}
function stopInboxPoll(){
    if(inboxTimer){clearInterval(inboxTimer);inboxTimer=null}
}
async function disconnectP2P(){stopP2PStatus();stopFrame();stopInboxPoll();await api("/api/p2p/stop",{method:"POST"});connecting.value=""}
function startFrame(){stopFrame();frameCount=0;lastFps=Date.now();lastFid=null;frameTimer=setInterval(pollFrame,200)}
function stopFrame(){if(frameTimer){clearInterval(frameTimer);frameTimer=null}}
async function pollFrame(){if(!activeDeviceId.value)return;const r=await api("/api/p2p/screen/latest");if(r&&r.b64&&r.frame_id!==lastFid){lastFid=r.frame_id;renderFrame(r.b64);frameCount++;const n=Date.now();if(n-lastFps>1000){fps.value=frameCount;frameCount=0;lastFps=n}}}
const remoteCanvas=ref(null);const canvasWrapper=ref(null)
function renderFrame(b64){const c=remoteCanvas.value;if(!c)return;const ctx=c.getContext("2d");if(!ctx)return;const img=new Image();img.onload=()=>{const w=canvasWrapper.value;if(!w)return;const cw=w.clientWidth,ch=w.clientHeight;const s=Math.min(cw/img.width,ch/img.height,1);c.width=Math.floor(img.width*s);c.height=Math.floor(img.height*s);c.style.width=c.width+"px";c.style.height=c.height+"px";ctx.drawImage(img,0,0,c.width,c.height)};img.src="data:image/jpeg;base64,"+b64}
function getPos(e){const c=remoteCanvas.value;if(!c)return{x:0,y:0};const r=c.getBoundingClientRect();return{x:Math.floor((e.clientX-r.left)*(c.width/r.width)),y:Math.floor((e.clientY-r.top)*(c.height/r.height))}}
function onCanvasMouseMove(e){if(!inputOn.value||!activeDeviceId.value)return;const p=getPos(e);api("/api/p2p/input",{method:"POST",body:JSON.stringify({type:"mousemove",x:p.x,y:p.y})})}
function onCanvasMouseDown(e){if(!inputOn.value||!activeDeviceId.value)return;const p=getPos(e);const b={0:"left",2:"right"}[e.button]||"left";api("/api/p2p/input",{method:"POST",body:JSON.stringify({type:"mousedown",x:p.x,y:p.y,button:b})})}
function onCanvasMouseUp(e){if(!inputOn.value||!activeDeviceId.value)return;const p=getPos(e);const b={0:"left",2:"right"}[e.button]||"left";api("/api/p2p/input",{method:"POST",body:JSON.stringify({type:"mouseup",x:p.x,y:p.y,button:b})})}
function onCanvasWheel(e){if(!inputOn.value||!activeDeviceId.value)return;api("/api/p2p/input",{method:"POST",body:JSON.stringify({type:"scroll",x:e.deltaY>0?-1:1})})}
function onKeyDown(e){if(!inputOn.value||!activeDeviceId.value)return;api("/api/p2p/input",{method:"POST",body:JSON.stringify({type:"keydown",key:e.key})})}
function onKeyUp(e){if(!inputOn.value||!activeDeviceId.value)return;api("/api/p2p/input",{method:"POST",body:JSON.stringify({type:"keyup",key:e.key})})}
async function api(path,opt){try{const r=await fetch(path,{headers:{"Content-Type":"application/json"},...opt});return await r.json()}catch(e){return{success:false}}}
function refreshAll(){fetchDevices()}
function minimizeWindow(){if(window.pywebview?.api)window.pywebview.api.minimize_window()}
function closeWindow(){if(window.pywebview?.api)window.pywebview.api.hide_window();else if(window.pywebview)window.pywebview.minimize()}
async function logout(){await userStore.logout();router.push("/login")}
function startPoll(){if(deviceTimer)clearInterval(deviceTimer);fetchDevices();deviceTimer=setInterval(fetchDevices,60000)}
function stopPoll(){if(deviceTimer){clearInterval(deviceTimer);deviceTimer=null}}
onMounted(()=>{startPoll();startInboxPoll();window.addEventListener("keydown",onKeyDown);window.addEventListener("keyup",onKeyUp)})
onUnmounted(()=>{stopPoll();stopFrame();stopInboxPoll();window.removeEventListener("keydown",onKeyDown);window.removeEventListener("keyup",onKeyUp)})
</script>
<style scoped>
*{margin:0;padding:0;box-sizing:border-box}
.index-page{width:100%;height:100%;display:flex;flex-direction:column;background:#f4f5f8;color:#333;font-family:-apple-system,BlinkMacSystemFont,"Microsoft YaHei","PingFang SC",sans-serif}
.top-bar{display:flex;align-items:center;justify-content:space-between;padding:8px 16px;background:#f4f5f8;border-bottom:1px solid #e1e3e6}
.top-left{display:flex;align-items:center;gap:12px}
.app-title{font-size:14px;font-weight:500;color:#111}
.top-right{display:flex;align-items:center;gap:4px}
.btn-nav-icon{background:none;border:none;color:#555;padding:6px;cursor:pointer;border-radius:4px}
.btn-nav-icon:hover{background:#e8eaeF}
.btn-win-ctrl{background:none;border:none;color:#666;width:28px;height:28px;display:flex;align-items:center;justify-content:center;cursor:pointer;border-radius:4px}
.btn-win-ctrl:hover{background:#e8eaeF}
.btn-close-app:hover{background:#ff4d4f!important;color:#fff!important}
.window-divider{width:1px;height:14px;background:#d0d2d6;margin:0 8px}
.main-layout{flex:1;display:flex;overflow:hidden}
.sidebar{width:250px;flex-shrink:0;background:#eaecf0;border-right:1px solid #dcdfe4;display:flex;flex-direction:column}
.sidebar-search{padding:10px 14px}
.search-box{background:#dfe2e7;border-radius:6px;padding:4px 10px}
.search-box input{width:100%;background:none;border:none;outline:none;font-size:12px;color:#333}
.menu-scroll-area{flex:1;overflow-y:auto;padding:5px 0}
.menu-section{margin-bottom:12px}
.section-title{display:flex;align-items:center;padding:6px 14px;font-size:12px;color:#222;font-weight:600;cursor:pointer;gap:6px}
.title-icon{color:#555;flex-shrink:0}
.arrow{margin-left:auto;color:#888;transition:transform .2s}
.arrow.r{transform:rotate(180deg)}
.cnt{font-size:11px;color:#888;font-weight:400}
.device-list{padding:2px 8px}
.device-item{display:flex;align-items:center;gap:8px;padding:8px 12px;border-radius:6px;cursor:pointer;color:#444;font-size:13px;margin-bottom:2px;position:relative}
.device-item:hover{background:#e1e4e9}
.device-item.active{background:#dce3f0;color:#06f;font-weight:500}
.device-item.active::before{content:"";position:absolute;left:0;top:8px;bottom:8px;width:3px;background:#06f;border-radius:0 2px 2px 0}
.device-item .name{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.device-item.muted .name{color:#aaa}
.device-item.muted{cursor:default}
.device-item.muted:hover{background:transparent}
.dev-icon{color:#777;display:flex;align-items:center}
.device-item.active .dev-icon{color:#06f}
.dev-tag{font-size:11px;color:#888;font-weight:400}
.dot{width:8px;height:8px;border-radius:50%;flex-shrink:0}
.dot.on{background:#52c41a;box-shadow:0 0 4px rgba(82,196,26,.6)}
.dot.off{background:#cfd2d6}
.btn-connect{font-size:11px;padding:3px 8px;background:#06f;color:#fff;border:none;border-radius:3px;cursor:pointer}
.btn-connect:hover{background:#0052cc}
.btn-connecting{font-size:11px;padding:3px 8px;background:#e4e6eb;color:#999;border:none;border-radius:3px;cursor:default}
.content{flex:1;padding:16px;overflow-y:auto}
.p2p-card{background:#fff;border-radius:8px;display:flex;flex-direction:column;height:100%;box-shadow:0 1px 3px rgba(0,0,0,.08)}
.p2p-header{display:flex;align-items:center;gap:12px;padding:12px 16px;border-bottom:1px solid #eee;flex-wrap:wrap}
.p2p-header h3{font-size:16px;font-weight:600;flex:1}
.p2p-header .addr{font-size:12px;color:#888;font-family:monospace}
.tag{font-size:11px;font-weight:500;padding:2px 8px;border-radius:4px}
.tag.on{background:#e6f7e6;color:#52c41a}
.tag.off{background:#e4e6eb;color:#65676b}
.btn-back{background:none;border:none;color:#06f;cursor:pointer;font-size:13px;padding:4px 8px}
.btn-back:hover{text-decoration:underline}
.p2p-actions{margin-left:auto}
.btn-disconnect{font-size:12px;padding:4px 12px;background:#fff;border:1px solid #ff4d4f;color:#ff4d4f;border-radius:4px;cursor:pointer}
.btn-disconnect:hover{background:#fff1f0}
.btn-disconnect:disabled{border-color:#ccc;color:#999;background:#f5f5f5;cursor:default}
.p2p-viewer{flex:1;display:flex;flex-direction:column;background:#000;border-radius:0 0 8px 8px;overflow:hidden}
.canvas-wrap{flex:1;display:flex;align-items:center;justify-content:center;background:#111;position:relative;min-height:300px;overflow:hidden}
.canvas-wrap canvas{display:block}
.overlay{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;background:rgba(0,0,0,.7);color:#aaa;gap:12px;font-size:13px}
.spin{width:28px;height:28px;border:3px solid rgba(255,255,255,.15);border-top-color:#06f;border-radius:50%;animation:s .7s linear infinite}
@keyframes s{to{transform:rotate(360deg)}}
.p2p-message-log{height:90px;overflow-y:auto;background:#1a1a2e;color:#ccc;padding:6px 12px;font-size:11px;font-family:monospace;border-top:1px solid #333;line-height:1.6}
.msg-item{opacity:0.95}
.msg-time{color:#666;margin-right:8px;white-space:nowrap}
.msg-text{word-break:break-all}
.p2p-controls{display:flex;align-items:center;gap:10px;padding:6px 12px;background:#f8f9fa;border-top:1px solid #eee;font-size:12px}
.ctrl{display:flex;align-items:center;gap:4px;cursor:pointer;color:#555}
.ctrl input{margin:0}
.fps{margin-left:auto;color:#0a0;font-family:monospace}
.p2p-msg-box{display:flex;align-items:center;gap:4px}
.msg-input{width:100px;padding:3px 6px;border:1px solid #d0d2d6;border-radius:4px;font-size:12px;outline:none}
.msg-input:focus{border-color:#06f}
.msg-send{padding:3px 8px;background:#06f;color:#fff;border:none;border-radius:4px;font-size:11px;cursor:pointer}
.msg-send:hover{background:#0052cc}
.p2p-status{font-size:11px;font-weight:500;padding:2px 6px;border-radius:3px}
.p2p-status.on{background:#e6f7e6;color:#52c41a}
.p2p-status.off{background:#e4e6eb;color:#65676b}
.dev-info{color:#888;font-family:monospace;font-size:11px}
.conn-card{background:#fff;border-radius:8px;padding:24px;box-shadow:0 1px 3px rgba(0,0,0,.08)}
.conn-header{display:flex;align-items:center;gap:12px;margin-bottom:16px}
.conn-header h3{font-size:18px;font-weight:600}
.header-actions{margin-left:auto;display:flex;gap:12px}
.btn-act{background:none;border:none;color:#06f;font-size:13px;cursor:pointer}
.btn-act.danger{color:#ff4d4f}
.btn-act:hover{text-decoration:underline}
.conn-preview{background:#f0f2f5;border-radius:6px;overflow:hidden;border:1px solid #e4e6eb}
.mock-screen{height:200px;background:linear-gradient(135deg,#3a9efd,#1a5ec2);display:flex;align-items:center;justify-content:center;position:relative}
.mock-screen .proto{position:absolute;top:12px;left:12px;background:rgba(0,0,0,.4);color:#fff;padding:2px 8px;border-radius:4px;font-size:11px;font-weight:bold}
.mock-screen .haddr{color:rgba(255,255,255,.8);font-family:monospace;font-size:14px}
.empty-state{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#888;font-size:14px;gap:12px}
.empty-icon{opacity:.3}
</style>


