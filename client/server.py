import sys
import os
import json
import time
from pathlib import Path

import socket
import concurrent.futures
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse
from starlette.middleware.sessions import SessionMiddleware
from pydantic import BaseModel
# 确保能找到 client/p2p/ 包\nimport sys, os\n_srv_dir = os.path.dirname(os.path.abspath(__file__))\nif _srv_dir not in sys.path: sys.path.insert(0, _srv_dir)\nfrom p2p.manager import p2p_manager

# ==================== 路径配置 ====================

CONFIG_FILE = Path.cwd() / '.wrnrc'

if getattr(sys, 'frozen', False):
    BASE_DIR = Path(sys._MEIPASS)
else:
    BASE_DIR = Path(__file__).parent
DIST_DIR = BASE_DIR / 'dist'

DATA_DIR = Path(os.environ.get('APPDATA', Path.home())) / 'WRN'
DATA_DIR.mkdir(parents=True, exist_ok=True)
CONNS_FILE = DATA_DIR / 'connections.json'
DEVICES_FILE = DATA_DIR / 'devices.json'

# ==================== 数据模型 ====================

class LoginReq(BaseModel):
    username: str
    password: str

class ConnCreate(BaseModel):
    name: str
    host: str
    port: int = 22
    username: str = ''
    password: str = ''
    protocol: str = 'SSH'
    group: str = ''
    note: str = ''

class P2PStartReq(BaseModel):
    server_host: str
    server_port: int = 8110
    peer_id: str = ""

class P2PConnectReq(BaseModel):
    peer_id: str

class P2PInputReq(BaseModel):
    type: str
    x: int = 0
    y: int = 0
    button: str = ""
    key: str = ""

class P2PMsgReq(BaseModel):
    text: str
    relay: bool = False


class Connection(BaseModel):
    id: int
    name: str
    host: str
    port: int
    username: str
    password: str
    protocol: str
    group: str
    note: str
    createdAt: str

# ==================== 数据持久化 ====================

def load_config() -> dict:
    if CONFIG_FILE.exists():
        try:
            return json.loads(CONFIG_FILE.read_text(encoding='utf-8'))
        except:
            pass
    return {}

def save_config(data: dict):
    CONFIG_FILE.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding='utf-8')

def clear_config():
    if CONFIG_FILE.exists():
        CONFIG_FILE.unlink()

def load_connections() -> list:
    if CONNS_FILE.exists():
        try:
            return json.loads(CONNS_FILE.read_text(encoding='utf-8'))
        except:
            pass
    return []

def save_connections(conns: list):
    CONNS_FILE.write_text(json.dumps(conns, ensure_ascii=False, indent=2), encoding='utf-8')


def load_devices():
    if DEVICES_FILE.exists():
        try: return json.loads(DEVICES_FILE.read_text(encoding='utf-8'))
        except: pass
    return []

def save_devices(devices):
    DEVICES_FILE.write_text(json.dumps(devices, ensure_ascii=False, indent=2), encoding='utf-8')

def register_device(username):
    devices = load_devices()
    hostname = os.environ.get("COMPUTERNAME", socket.gethostname())
    ip_addr = "127.0.0.1"
    try: ip_addr = socket.gethostbyname(hostname)
    except: pass
    device_id = f"{username}_{hostname}"
    now = time.strftime('%Y-%m-%d %H:%M:%S')
    p2p_id = f"{username}_{hostname}"
    for d in devices:
        if d["id"] == device_id:
            d["online"] = True
            d["last_seen"] = now
            d["ip"] = ip_addr
            save_devices(devices)
            return d
    device = {"id":device_id,"username":username,"device_name":hostname,"hostname":hostname,"ip":ip_addr,"port":18723,"p2p_peer_id":p2p_id,"online":True,"first_seen":now,"last_seen":now}
    devices.append(device)
    save_devices(devices)
    return device

def cleanup_stale_devices():
    devices = load_devices()
    changed = False
    now_ts = time.time()
    for d in devices:
        try: last_ts = time.mktime(time.strptime(d.get("last_seen",""), '%Y-%m-%d %H:%M:%S'))
        except: last_ts = 0
        if d.get("online") and (now_ts - last_ts) > 120:
            d["online"] = False
            changed = True
    if changed: save_devices(devices)

def get_devices_for_user(username):
    devices = load_devices()
    user_devices = [d for d in devices if d["username"] == username]
    user_devices.sort(key=lambda d: (0 if d.get("online") else 1, d.get("last_seen","") or ""))
    return user_devices

# ==================== FastAPI 应用 ====================

app = FastAPI(title='WRN', docs_url=None, redoc_url=None)
app.add_middleware(SessionMiddleware, secret_key='wrn-secret-key-2026')

# ==================== Auth API ====================

class ConfigSave(BaseModel):
    username: str
    password: str

@app.post('/api/config/save')
def api_config_save(body: ConfigSave):
    save_config({
        'username': body.username.strip(),
        'password': body.password,
        'loginTime': time.strftime('%Y-%m-%d %H:%M:%S')
    })
    return {'success': True}

@app.get('/api/config/load')
def api_config_load():
    cfg = load_config()
    if not cfg.get('username') or not cfg.get('password'):
        return {'success': False, 'data': None}
    return {'success': True, 'data': cfg}

@app.delete('/api/config/clear')
def api_config_clear():
    clear_config()
    return {'success': True}

@app.post('/api/login')
def api_login(request: Request, body: LoginReq):
    username = body.username.strip()
    password = body.password
    if not username or not password:
        raise HTTPException(400, '用户名和密码不能为空')
    if len(password) < 3:
        raise HTTPException(400, '密码长度不能少于3位')
    login_time = time.strftime('%Y-%m-%d %H:%M:%S')
    request.session['username'] = username
    request.session['loginTime'] = login_time
    return {'success': True, 'user': {'username': username, 'loginTime': login_time}}

@app.get('/api/me')
def api_me(request: Request):
    if 'username' not in request.session:
        raise HTTPException(401)
    return {'success': True, 'user': {
        'username': request.session['username'],
        'loginTime': request.session.get('loginTime', '')
    }}

@app.post('/api/logout')
def api_logout(request: Request):
    request.session.clear()
    return {'success': True}

# ==================== Connections API ====================

def _ping(host: str, port: int) -> bool:
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        s.settimeout(1.5)
        r = s.connect_ex((host, port))
        s.close()
        return r == 0
    except:
        return False

@app.get('/api/connections/ping-all')
def api_ping_all():
    conns = load_connections()
    results = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as pool:
        fut = {pool.submit(_ping, c['host'], c['port']): c['id'] for c in conns}
        for f in concurrent.futures.as_completed(fut):
            results[fut[f]] = 'online' if f.result() else 'offline'
    return results

@app.get('/api/connections')
def get_connections():
    return load_connections()

@app.post('/api/connections')
def add_connection(body: ConnCreate):
    conns = load_connections()
    new_id = int(time.time() * 1000)
    conn = {
        'id': new_id,
        'name': body.name,
        'host': body.host,
        'port': body.port,
        'username': body.username,
        'password': body.password,
        'protocol': body.protocol,
        'group': body.group,
        'note': body.note,
        'createdAt': time.strftime('%Y-%m-%d %H:%M:%S')
    }
    conns.insert(0, conn)
    save_connections(conns)
    return conn

@app.put('/api/connections/{conn_id}')
def update_connection(conn_id: int, body: ConnCreate):
    conns = load_connections()
    for c in conns:
        if c['id'] == conn_id:
            c.update({
                'name': body.name,
                'host': body.host,
                'port': body.port,
                'username': body.username,
                'password': body.password,
                'protocol': body.protocol,
                'group': body.group,
                'note': body.note,
            })
            save_connections(conns)
            return c
    raise HTTPException(404, '连接未找到')

@app.delete('/api/connections/{conn_id}')
def delete_connection(conn_id: int):
    conns = load_connections()
    conns = [c for c in conns if c['id'] != conn_id]
    save_connections(conns)
    return {'success': True}


# ==================== 设备管理 API ====================



@app.get('/api/system/info')
def api_system_info():
    hostname = os.environ.get("COMPUTERNAME", socket.gethostname())
    ip_addr = "127.0.0.1"
    try: ip_addr = socket.gethostbyname(hostname)
    except: pass
    return {"hostname": hostname, "ip": ip_addr}

@app.on_event("startup")
def startup():
    """Start P2P signaling server in background."""
    def _run():
        try:
            from p2p.server import SignalingServer
            from p2p.config import Config as P2PConfig
            cfg = P2PConfig()
            cfg.SERVER_PORT = 8110
            srv = SignalingServer(config=cfg)
            srv.start()
        except Exception as exc:
            import logging
            logging.getLogger(__name__).warning("Signaling server not started: %s", exc)
    import threading
    t = threading.Thread(target=_run, daemon=True)
    t.start()

# ==================== 设备管理 API（代理到中央服务器）====================

@app.get('/api/devices')
def api_devices(request: Request):
    if 'username' not in request.session:
        raise HTTPException(401)
    username = request.session['username']
    try:
        # 同时发送心跳
        hostname = os.environ.get("COMPUTERNAME", socket.gethostname())
        ip_addr = "127.0.0.1"
        try: ip_addr = socket.gethostbyname(hostname)
        except: pass
        hb_payload = json.dumps({"username":username,"device_name":hostname,"device_ip":ip_addr}).encode("utf-8")
        try:
            hb_req = http_req.Request(CENTRAL_SERVER+"/api/devices/heartbeat", data=hb_payload, headers={"Content-Type":"application/json"}, method="POST")
            http_req.urlopen(hb_req, timeout=3)
        except: pass
        # 获取设备列表
        resp = json.loads(http_req.urlopen(f"{CENTRAL_SERVER}/api/devices?username={urllib.parse.quote(username)}", timeout=5).read().decode("utf-8"))
        return {"devices": resp.get("devices", [])}
    except Exception as e:
        return {"devices": [], "error": str(e)}

@app.post('/api/devices/heartbeat')
def api_devices_heartbeat(request: Request):
    if 'username' not in request.session:
        raise HTTPException(401)
    username = request.session['username']
    hostname = os.environ.get("COMPUTERNAME", socket.gethostname())
    ip_addr = "127.0.0.1"
    try: ip_addr = socket.gethostbyname(hostname)
    except: pass
    payload = json.dumps({"username":username,"device_name":hostname,"device_ip":ip_addr}).encode("utf-8")
    try:
        req = http_req.Request(CENTRAL_SERVER+"/api/devices/heartbeat", data=payload, headers={"Content-Type":"application/json"}, method="POST")
        resp = json.loads(http_req.urlopen(req, timeout=5).read().decode("utf-8"))
        return resp
    except Exception as e:
        return {"success": False, "error": str(e)}

# ==================== P2P API ====================

@app.post('/api/p2p/start')
def api_p2p_start(body: P2PStartReq):
    result = p2p_manager.start(body.server_host, body.server_port, body.peer_id or None)
    return result

@app.post('/api/p2p/stop')
def api_p2p_stop():
    return p2p_manager.stop()

@app.get('/api/p2p/status')
def api_p2p_status():
    return p2p_manager.status

@app.get('/api/p2p/peers')
def api_p2p_peers():
    peers = p2p_manager.get_peers()
    return {"peers": peers}

@app.post('/api/p2p/connect')
def api_p2p_connect(body: P2PConnectReq):
    return p2p_manager.connect(body.peer_id)

@app.post('/api/p2p/disconnect')
def api_p2p_disconnect():
    return p2p_manager.disconnect()

@app.post('/api/p2p/screen/request')
def api_p2p_screen_request(body: dict):
    return p2p_manager.request_screen(start=body.get("start", True))

@app.get('/api/p2p/screen/latest')
def api_p2p_screen_latest():
    frame = p2p_manager.get_latest_frame()
    if frame:
        return frame
    return {"frame": None}

@app.post('/api/p2p/input')
def api_p2p_input(body: P2PInputReq):
    return p2p_manager.send_input(body.type, body.x, body.y, body.button, body.key)

@app.post('/api/p2p/message')
def api_p2p_message(body: P2PMsgReq):
    return p2p_manager.send_message(body.text, body.relay)


# ==================== 注册 API（代理到中央服务器）====================

@app.post('/api/register')
def api_register(request: Request, body: dict):
    username = body.get("username", "").strip()
    password = body.get("password", "").strip()
    if not username or not password:
        raise HTTPException(400, "用户名和密码不能为空")
    import urllib.request as _req
    import urllib.parse
    payload = json.dumps({"username": username, "password": password}).encode("utf-8")
    try:
        req = _req.Request(CENTRAL_SERVER + "/api/register", data=payload,
                          headers={"Content-Type": "application/json"}, method="POST")
        resp = json.loads(_req.urlopen(req, timeout=5).read().decode("utf-8"))
        return resp
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(503, f"无法连接到中央服务器: {e}")

# ==================== 静态文件服务 ====================

@app.get('/{path:path}')
def serve_static(path: str = ''):
    if not path:
        path = 'index.html'
    file = DIST_DIR / path
    if file.is_file():
        return FileResponse(str(file))
    # SPA fallback
    index = DIST_DIR / 'index.html'
    if index.is_file():
        return FileResponse(str(index))
    raise HTTPException(404)
