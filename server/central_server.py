# Central Server - WRN 中央认证与设备管理服务器
# 双击运行，HTTP 端口 8110，P2P 信令 UDP 端口 8110
# 账号文件: users.txt (格式: 用户名:密码 每行)
# 设备文件: devices.txt (JSON 格式)
# pylint: disable=unused-import

import json
import os
import sys
import time
import threading
from http.server import HTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs

HOST = "0.0.0.0"
HTTP_PORT = 8110
P2P_UDP_PORT = 8110

# 打包后 exe 同级目录；开发时脚本目录
if getattr(sys, 'frozen', False):
    BASE_DIR = os.path.dirname(sys.executable)
else:
    BASE_DIR = os.path.dirname(os.path.abspath(__file__))
USERS_FILE = os.path.join(BASE_DIR, "users.txt")
DEVICES_FILE = os.path.join(BASE_DIR, "devices.txt")


# ── 数据层 ──────────────────────────────────────────

def init_files():
    """初始化 txt 文件（主程序同级目录）"""
    if not os.path.exists(USERS_FILE):
        with open(USERS_FILE, "w", encoding="utf-8") as f:
            f.write("# 格式: 用户名:密码 每行一个用户\n")
            f.write("admin:admin123\n")
            f.write("test:test123\n")
            f.write("user:pass123\n")
        print(f"[*] 已创建 {USERS_FILE}")
    if not os.path.exists(DEVICES_FILE):
        with open(DEVICES_FILE, "w", encoding="utf-8") as f:
            f.write("[]")
        print(f"[*] 已创建 {DEVICES_FILE}")


def load_users():
    """从 users.txt 加载用户列表。每行: 用户名:密码"""
    users = {}
    if os.path.exists(USERS_FILE):
        with open(USERS_FILE, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line or ":" not in line:
                    continue
                user, pwd = line.split(":", 1)
                users[user.strip()] = pwd.strip()
    return users


def load_devices():
    if os.path.exists(DEVICES_FILE):
        try:
            with open(DEVICES_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
        except (json.JSONDecodeError, Exception):
            pass
    return []


def save_devices(devices):
    with open(DEVICES_FILE, "w", encoding="utf-8") as f:
        json.dump(devices, f, ensure_ascii=False, indent=2)


def get_user_devices(username):
    devices = load_devices()
    result = [d for d in devices if d.get("username") == username]
    result.sort(key=lambda d: (0 if d.get("online") else 1, d.get("last_seen", "") or ""))
    return result


def register_device(username, device_name, device_ip, device_port=18723):
    devices = load_devices()
    hostname = device_name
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

    device = {
        "id": device_id,
        "username": username,
        "device_name": hostname,
        "hostname": hostname,
        "ip": device_ip,
        "port": device_port or 18723,
        "p2p_peer_id": p2p_id,
        "online": True,
        "first_seen": now,
        "last_seen": now,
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
        except (ValueError, Exception):
            last_ts = 0
        if d.get("online") and (now_ts - last_ts) > 120:
            d["online"] = False
            changed = True
    if changed:
        save_devices(devices)


# ── HTTP 请求处理器 ─────────────────────────────────

class Handler(BaseHTTPRequestHandler):

    def _send_json(self, data, status=200):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _read_body(self):
        length = int(self.headers.get("Content-Length", 0))
        if length > 0:
            return json.loads(self.rfile.read(length).decode("utf-8"))
        return {}

    def do_OPTIONS(self):
        self._send_json({})

    def do_POST(self):
        path = urlparse(self.path).path
        body = self._read_body()

        if path == "/api/login":
            username = body.get("username", "").strip()
            password = body.get("password", "")
            users = load_users()
            if not username or not password:
                self._send_json({"success": False, "message": "用户名和密码不能为空"}, 400)
                return
            if username not in users:
                self._send_json({"success": False, "message": "用户不存在"}, 401)
            elif users[username] != password:
                self._send_json({"success": False, "message": "密码错误"}, 401)
            else:
                device_name = body.get("device_name", "")
                device_ip = body.get("device_ip", "")
                device = register_device(username, device_name, device_ip)
                self._send_json({
                    "success": True,
                    "user": {"username": username},
                    "device": device,
                })

        elif path == "/api/register":
            username = body.get("username", "").strip()
            password = body.get("password", "").strip()
            if not username or not password:
                self._send_json({"success": False, "message": "用户名和密码不能为空"}, 400)
                return
            users = load_users()
            if username in users:
                self._send_json({"success": False, "message": "用户名已存在"}, 409)
                return
            # 追加到 users.txt
            with open(USERS_FILE, "a", encoding="utf-8") as f:
                f.write(f"{username}:{password}\n")
            self._send_json({"success": True, "message": "注册成功"})

        elif path == "/api/devices/register":
            username = body.get("username", "")
            device_name = body.get("device_name", "")
            device_ip = body.get("device_ip", "")
            device = register_device(username, device_name, device_ip)
            self._send_json({"success": True, "device": device})

        elif path == "/api/devices/heartbeat":
            username = body.get("username", "")
            device_name = body.get("device_name", "")
            device_ip = body.get("device_ip", "")
            device = register_device(username, device_name, device_ip)
            self._send_json({"success": True, "device": device})

        else:
            self._send_json({"error": "not_found"}, 404)

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path
        params = parse_qs(parsed.query)

        if path == "/api/devices":
            username = params.get("username", [None])[0]
            if not username:
                self._send_json({"error": "username required"}, 400)
                return
            devices = get_user_devices(username)
            self._send_json({"devices": devices})

        elif path == "/api/health":
            self._send_json({"status": "ok", "time": time.strftime("%Y-%m-%d %H:%M:%S")})

        else:
            self._send_json({"error": "not_found"}, 404)

    def log_message(self, fmt, *args):
        method = args[0] if len(args) > 0 else "?"
        path = args[1] if len(args) > 1 else "?"
        code = args[2] if len(args) > 2 else "?"
        print(f"[{time.strftime('%Y-%m-%d %H:%M:%S')}] HTTP {method} {path} -> {code}")


# ── P2P 信令服务器线程 ─────────────────────────────

def start_p2p_signaling():
    """在后台启动 P2P UDP 信令服务器。"""
    try:
        import sys as _sys
        _sys.path.insert(0, BASE_DIR)
        from p2p.server import SignalingServer
        from p2p.config import Config
        cfg = Config()
        cfg.SERVER_PORT = P2P_UDP_PORT
        srv = SignalingServer(config=cfg)
        print(f"[*] P2P 信令服务器启动在 UDP 端口 {P2P_UDP_PORT}")
        # 给 p2p logger 添加控制台输出
        import logging
        p2p_log = logging.getLogger("p2p_server")
        p2p_log.setLevel(logging.INFO)
        ch = logging.StreamHandler()
        ch.setFormatter(logging.Formatter("[%(asctime)s] UDP %(message)s", datefmt="%Y-%m-%d %H:%M:%S"))
        p2p_log.addHandler(ch)
        srv.start()
    except Exception as e:
        print(f"[!] P2P 信令服务器未启动: {e}")
        print("    这不会影响 HTTP 服务，但 P2P 连接将不可用")


# ── 清理线程 ────────────────────────────────────────

def cleanup_loop():
    while True:
        time.sleep(30)
        cleanup_stale()


# ── 主入口 ──────────────────────────────────────────

def main():
    init_files()
    print("=" * 50)
    print("  WRN 中央服务器")
    print(f"  HTTP API: 端口 {HTTP_PORT}")
    print(f"  P2P 信令: UDP 端口 {P2P_UDP_PORT}")
    print(f"  用户文件: {USERS_FILE}")
    print(f"  设备文件: {DEVICES_FILE}")
    print("=" * 50)

    # 启动信令
    t = threading.Thread(target=start_p2p_signaling, daemon=True)
    t.start()

    # 启动清理
    threading.Thread(target=cleanup_loop, daemon=True).start()

    # 启动 HTTP
    server = HTTPServer((HOST, HTTP_PORT), Handler)
    print(f"[*] HTTP 服务运行在 http://{HOST}:{HTTP_PORT}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n[*] 服务器关闭")
        server.server_close()


if __name__ == "__main__":
    main()
