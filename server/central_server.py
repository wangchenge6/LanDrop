"""WRN Central Server — FastAPI implementation
HTTP API port 8110, P2P signaling UDP port 8110
"""

import json, os, sys, time, threading, logging
from pathlib import Path
from http.server import HTTPServer, BaseHTTPRequestHandler

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import uvicorn

HOST = "0.0.0.0"
HTTP_PORT = 8110
P2P_UDP_PORT = 8110

if getattr(sys, "frozen", False):
    BASE_DIR = Path(sys.executable).parent
else:
    BASE_DIR = Path(__file__).parent
USERS_FILE = BASE_DIR / "users.txt"
DEVICES_FILE = BASE_DIR / "devices.txt"

log = logging.getLogger("central_server")

# ── Pydantic 模型 ──────────────────────────────────

class LoginReq(BaseModel):
    username: str
    password: str
    device_name: str = ""
    device_ip: str = ""

class RegisterReq(BaseModel):
    username: str
    password: str

class DeviceHeartbeatReq(BaseModel):
    username: str
    device_name: str = ""
    device_ip: str = ""

# ── 数据层 ──────────────────────────────────────────

def init_files():
    if not USERS_FILE.exists():
        USERS_FILE.write_text(
            "# \u683c\u5f0f: \u7528\u6237\u540d:\u5bc6\u7801 \u6bcf\u884c\u4e00\u4e2a\u7528\u6237\n"
            "111:111\n222:222\n",
            encoding="utf-8"
        )
        print(f"[*] \u5df2\u521b\u5efa {USERS_FILE}")
    if not DEVICES_FILE.exists():
        DEVICES_FILE.write_text("[]", encoding="utf-8")
        print(f"[*] \u5df2\u521b\u5efa {DEVICES_FILE}")

def load_users():
    users = {}
    if USERS_FILE.exists():
        for line in USERS_FILE.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or ":" not in line:
                continue
            user, pwd = line.split(":", 1)
            users[user.strip()] = pwd.strip()
    return users

def load_devices():
    if DEVICES_FILE.exists():
        try:
            return json.loads(DEVICES_FILE.read_text(encoding="utf-8"))
        except Exception:
            pass
    return []

def save_devices(devices):
    DEVICES_FILE.write_text(json.dumps(devices, ensure_ascii=False, indent=2), encoding="utf-8")

def get_user_devices(username, exclude_device_id=None):
    devices = load_devices()
    result = [d for d in devices if d.get("username") == username]
    if exclude_device_id:
        result = [d for d in result if d.get("id") != exclude_device_id]
    result.sort(key=lambda d: (0 if d.get("online") else 1, d.get("last_seen", "") or ""))
    return result

def register_device(username, device_name, device_ip, device_port=18723):
    devices = load_devices()
    hostname = device_name or "unknown_client"
    device_id = f"{username}_{hostname}"
    p2p_id = f"{username}_{hostname}"
    now = time.strftime("%Y-%m-%d %H:%M:%S")
    for d in devices:
        if d.get("id") == device_id:
            d["online"] = True
            d["last_seen"] = now
            d["ip"] = device_ip
            d["port"] = device_port
            save_devices(devices)
            return d
    # 清理本账号下旧的错误设备
    server_hostname = os.environ.get("COMPUTERNAME", "")
    if server_hostname:
        for old_d in list(devices):
            if old_d.get("username") == username and old_d.get("hostname") == server_hostname and old_d.get("id") != device_id:
                devices.remove(old_d)
                log.info("Removed stale device: %s" % old_d.get("id"))
    
    device = {
        "id": device_id, "username": username,
        "device_name": hostname, "hostname": hostname,
        "ip": device_ip, "port": device_port or 18723,
        "p2p_peer_id": p2p_id, "online": True,
        "first_seen": now, "last_seen": now,
    }
    devices.append(device)
    save_devices(devices)
    return device

def cleanup_stale():
    devices = load_devices()
    changed = False
    now_ts = time.time()
    for d in devices:
        try:
            last_ts = time.mktime(time.strptime(d.get("last_seen", ""), "%Y-%m-%d %H:%M:%S"))
        except Exception:
            last_ts = 0
        if d.get("online") and (now_ts - last_ts) > 120:
            d["online"] = False
            changed = True
    if changed:
        save_devices(devices)

# ── FastAPI 应用 ────────────────────────────────────

app = FastAPI(title="WRN Central Server", docs_url=None, redoc_url=None)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Auth API ────────────────────────────────────────

@app.post("/api/login")
def api_login(body: LoginReq):
    username = body.username.strip()
    password = body.password
    if not username or not password:
        return JSONResponse(400, content={"success": False, "message": "\u7528\u6237\u540d\u548c\u5bc6\u7801\u4e0d\u80fd\u4e3a\u7a7a"})
    users = load_users()
    if username not in users:
        return JSONResponse(401, content={"success": False, "message": "\u7528\u6237\u4e0d\u5b58\u5728"})
    if users[username] != password:
        return JSONResponse(401, content={"success": False, "message": "\u5bc6\u7801\u9519\u8bef"})
    device = register_device(username, body.device_name, body.device_ip)
    return {"success": True, "user": {"username": username}, "device": device}

@app.post("/api/register")
def api_register(body: RegisterReq):
    username = body.username.strip()
    password = body.password.strip()
    if not username or not password:
        return JSONResponse(400, content={"success": False, "message": "\u7528\u6237\u540d\u548c\u5bc6\u7801\u4e0d\u80fd\u4e3a\u7a7a"})
    users = load_users()
    if username in users:
        return JSONResponse(409, content={"success": False, "message": "\u7528\u6237\u540d\u5df2\u5b58\u5728"})
    with open(USERS_FILE, "a", encoding="utf-8") as f:
        f.write(f"{username}:{password}\n")
    return {"success": True, "message": "\u6ce8\u518c\u6210\u529f"}

# ── Device API ──────────────────────────────────────

@app.get("/api/devices")
def api_devices(username: str = "", exclude_device_id: str = ""):
    if not username:
        return JSONResponse(400, content={"error": "username required"})
    devices = get_user_devices(username, exclude_device_id=exclude_device_id or None)
    return {"devices": devices}

@app.post("/api/devices/heartbeat")
def api_devices_heartbeat(body: DeviceHeartbeatReq):
    device = register_device(body.username, body.device_name, body.device_ip)
    return {"success": True, "device": device}

@app.get("/api/health")
def api_health():
    return {"status": "ok", "time": time.strftime("%Y-%m-%d %H:%M:%S")}

# ── P2P 信令 ────────────────────────────────────────

def start_p2p_signaling():
    try:
        sys.path.insert(0, str(BASE_DIR))
        from p2p.server import SignalingServer
        from p2p.config import Config
        cfg = Config()
        cfg.SERVER_PORT = P2P_UDP_PORT
        srv = SignalingServer(config=cfg)
        print(f"[*] P2P \u4fe1\u4ee4\u670d\u52a1\u5668\u542f\u52a8\u5728 UDP \u7aef\u53e3 {P2P_UDP_PORT}")
        logging.getLogger("p2p.server").setLevel(logging.INFO)
        ch = logging.StreamHandler()
        ch.setFormatter(logging.Formatter("[%(asctime)s] UDP %(message)s", datefmt="%Y-%m-%d %H:%M:%S"))
        logging.getLogger("p2p.server").addHandler(ch)
        log.addHandler(ch)
        srv.start()
    except Exception as e:
        print(f"[!] P2P \u4fe1\u4ee4\u670d\u52a1\u5668\u672a\u542f\u52a8: {e}")

def cleanup_loop():
    while True:
        time.sleep(30)
        cleanup_stale()

# ── 启动入口 ────────────────────────────────────────

if __name__ == "__main__":
    init_files()
    print("=" * 50)
    print("  WRN \u4e2d\u592e\u670d\u52a1\u5668 (FastAPI)")
    print(f"  HTTP API: \u7aef\u53e3 {HTTP_PORT}")
    print(f"  P2P \u4fe1\u4ee4: UDP \u7aef\u53e3 {P2P_UDP_PORT}")
    print(f"  \u7528\u6237\u6587\u4ef6: {USERS_FILE}")
    print(f"  \u8bbe\u5907\u6587\u4ef6: {DEVICES_FILE}")
    print("=" * 50)
    threading.Thread(target=start_p2p_signaling, daemon=True).start()
    threading.Thread(target=cleanup_loop, daemon=True).start()
    uvicorn.run(app, host=HOST, port=HTTP_PORT, log_level="info")


