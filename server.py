import sys
import os
import json
import time
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse
from starlette.middleware.sessions import SessionMiddleware
from pydantic import BaseModel

# ==================== 路径配置 ====================

if getattr(sys, 'frozen', False):
    BASE_DIR = Path(sys._MEIPASS)
else:
    BASE_DIR = Path(__file__).parent
DIST_DIR = BASE_DIR / 'dist'

DATA_DIR = Path(os.environ.get('APPDATA', Path.home())) / 'WRN'
DATA_DIR.mkdir(parents=True, exist_ok=True)
CONNS_FILE = DATA_DIR / 'connections.json'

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

def load_connections() -> list:
    if CONNS_FILE.exists():
        try:
            return json.loads(CONNS_FILE.read_text(encoding='utf-8'))
        except:
            pass
    return []

def save_connections(conns: list):
    CONNS_FILE.write_text(json.dumps(conns, ensure_ascii=False, indent=2), encoding='utf-8')

# ==================== FastAPI 应用 ====================

app = FastAPI(title='WRN', docs_url=None, redoc_url=None)
app.add_middleware(SessionMiddleware, secret_key='wrn-secret-key-2026')

# ==================== Auth API ====================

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
