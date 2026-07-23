import sys, os, json, time
from pathlib import Path
import socket, concurrent.futures
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse
from pydantic import BaseModel

# 确保能找到 p2p/ 包
_srv_dir = os.path.dirname(os.path.abspath(__file__))
if _srv_dir not in sys.path: sys.path.insert(0, _srv_dir)
from p2p.manager import p2p_manager

# ==================== 路径配置 ====================
if getattr(sys, "frozen", False):
    BASE_DIR = Path(sys._MEIPASS)
else:
    BASE_DIR = Path(__file__).parent
DIST_DIR = BASE_DIR / "dist"
DATA_DIR = Path(os.environ.get("APPDATA", Path.home())) / "WRN"
DATA_DIR.mkdir(parents=True, exist_ok=True)
CONNS_FILE = DATA_DIR / "connections.json"

# ==================== 数据模型 ====================

class ConnCreate(BaseModel):
    name: str
    host: str
    port: int = 22
    username: str = ""
    password: str = ""
    protocol: str = "SSH"
    group: str = ""
    note: str = ""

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

# ==================== 连接持久化 ====================

def load_connections():
    if CONNS_FILE.exists():
        try:
            return json.loads(CONNS_FILE.read_text(encoding="utf-8"))
        except Exception:
            pass
    return []

def save_connections(conns):
    CONNS_FILE.write_text(json.dumps(conns, ensure_ascii=False, indent=2), encoding="utf-8")

# ==================== FastAPI 应用 ====================
app = FastAPI(title="WRN", docs_url=None, redoc_url=None)

# ==================== 连接管理 API ====================

def _ping(host: str, port: int) -> bool:
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        s.settimeout(1.5)
        r = s.connect_ex((host, port))
        s.close()
        return r == 0
    except:
        return False

@app.get("/api/connections/ping-all")
def api_ping_all():
    conns = load_connections()
    results = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as pool:
        fut = {pool.submit(_ping, c["host"], c["port"]): c["id"] for c in conns}
        for f in concurrent.futures.as_completed(fut):
            results[fut[f]] = "online" if f.result() else "offline"
    return results

@app.get("/api/connections")
def get_connections():
    return load_connections()

@app.post("/api/connections")
def add_connection(body: ConnCreate):
    conns = load_connections()
    new_id = int(time.time() * 1000)
    conn = {
        "id": new_id, "name": body.name, "host": body.host,
        "port": body.port, "username": body.username, "password": body.password,
        "protocol": body.protocol, "group": body.group, "note": body.note,
        "createdAt": time.strftime("%Y-%m-%d %H:%M:%S"),
    }
    conns.insert(0, conn)
    save_connections(conns)
    return conn

@app.put("/api/connections/{conn_id}")
def update_connection(conn_id: int, body: ConnCreate):
    conns = load_connections()
    for c in conns:
        if c["id"] == conn_id:
            c.update({
                "name": body.name, "host": body.host, "port": body.port,
                "username": body.username, "password": body.password,
                "protocol": body.protocol, "group": body.group, "note": body.note,
            })
            save_connections(conns)
            return c
    raise HTTPException(404, "\u8fde\u63a5\u672a\u627e\u5230")

@app.delete("/api/connections/{conn_id}")
def delete_connection(conn_id: int):
    conns = load_connections()
    conns = [c for c in conns if c["id"] != conn_id]
    save_connections(conns)
    return {"success": True}

# ==================== 系统信息 ====================

@app.get("/api/system/info")
def api_system_info():
    hostname = os.environ.get("COMPUTERNAME", socket.gethostname())
    ip_addr = "127.0.0.1"
    try:
        ip_addr = socket.gethostbyname(hostname)
    except:
        pass
    return {"hostname": hostname, "ip": ip_addr}

# ==================== P2P API ====================

@app.post("/api/p2p/start")
def api_p2p_start(body: P2PStartReq):
    return p2p_manager.start(body.server_host, body.server_port, body.peer_id or None)

@app.post("/api/p2p/stop")
def api_p2p_stop():
    return p2p_manager.stop()

@app.get("/api/p2p/status")
def api_p2p_status():
    return p2p_manager.status

@app.get("/api/p2p/peers")
def api_p2p_peers():
    return {"peers": p2p_manager.get_peers()}

@app.post("/api/p2p/connect")
def api_p2p_connect(body: P2PConnectReq):
    return p2p_manager.connect(body.peer_id)

@app.post("/api/p2p/disconnect")
def api_p2p_disconnect():
    return p2p_manager.disconnect()

@app.post("/api/p2p/screen/request")
def api_p2p_screen_request(body: dict):
    return p2p_manager.request_screen(start=body.get("start", True))

@app.get("/api/p2p/screen/latest")
def api_p2p_screen_latest():
    frame = p2p_manager.get_latest_frame()
    if frame:
        return frame
    return {"frame": None}

@app.post("/api/p2p/input")
def api_p2p_input(body: P2PInputReq):
    return p2p_manager.send_input(body.type, body.x, body.y, body.button, body.key)

@app.get("/api/p2p/inbox")
def api_p2p_inbox():
    return {"messages": p2p_manager.get_inbox()}

@app.post("/api/p2p/message")
def api_p2p_message(body: P2PMsgReq):
    return p2p_manager.send_message(body.text, body.relay)

# ==================== 静态文件服务 ====================

@app.get("/{path:path}")
def serve_static(path: str = ""):
    if not path:
        path = "index.html"
    file = DIST_DIR / path
    if file.is_file():
        return FileResponse(str(file))
    index = DIST_DIR / "index.html"
    if index.is_file():
        return FileResponse(str(index))
    raise HTTPException(404)
