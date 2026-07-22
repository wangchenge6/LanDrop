import os, sys, threading, subprocess, time, urllib.request, socket
import uvicorn, webview

try:
    import pystray
    from PIL import Image
    HAS_TRAY = True
except ImportError:
    HAS_TRAY = False

BASE_DIR = os.path.dirname(os.path.abspath(__file__)) if "__file__" in dir() else os.getcwd()
sys.path.insert(0, BASE_DIR)
sys.path.insert(0, os.path.join(BASE_DIR, '..'))
from server import app

PORT = 18723
DEV = '--dev' in sys.argv

vite_proc = None
tray_icon = None


class Api:
    def __init__(self):
        self._window = None

    def hide_window(self):
        if self._window:
            self._window.hide()
            if HAS_TRAY and tray_icon:
                tray_icon.visible = True

    def minimize_window(self):
        if self._window:
            self._window.minimize()

    def show_window(self):
        if self._window:
            self._window.show()
            self._window.restore()


def start_vite():
    global vite_proc
    if not DEV:
        return None
    # 检查 Vite 是否已在运行
    try:
        urllib.request.urlopen('http://localhost:5173', timeout=1)
        print('[dev] 检测到 Vite 已在运行')
        return 'http://localhost:5173'
    except:
        pass
    vite_cmd = os.path.join(BASE_DIR, 'node_modules', '.bin', 'vite.cmd')
    if not os.path.exists(vite_cmd):
        # 可能是从 root 运行的，node_modules 在上级目录
        parent = os.path.dirname(BASE_DIR)
        vite_cmd = os.path.join(parent, 'node_modules', '.bin', 'vite.cmd')
    if not os.path.exists(vite_cmd):
        print('[!] Vite 未找到，请先 npm install')
        return None
    print('[*] 启动 Vite dev server (热重载)...')
    vite_proc = subprocess.Popen(
        [vite_cmd, '--port', '5173'],
        cwd=BASE_DIR,
        stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
        text=True, encoding='utf-8', errors='replace',
        creationflags=subprocess.CREATE_NO_WINDOW
    )
    t = threading.Thread(target=lambda: [print(f'  Vite: {l.rstrip()}') for l in vite_proc.stdout], daemon=True)
    t.start()
    for _ in range(15):
        time.sleep(1)
        try:
            urllib.request.urlopen('http://localhost:5173', timeout=1)
            url = 'http://localhost:5173'
            print(f'[ok] Vite 已就绪: {url}')
            return url
        except:
            continue
    print('[!] Vite 启动超时')
    return None


def start_uvicorn():
    if DEV:
        subprocess.Popen(
            [sys.executable, '-m', 'uvicorn', 'server:app', '--host', '127.0.0.1', '--port', str(PORT), '--reload', '--log-level', 'info'],
            cwd=BASE_DIR,
            creationflags=subprocess.CREATE_NO_WINDOW
        )
    else:
        t = threading.Thread(target=lambda: uvicorn.run(app, host='127.0.0.1', port=PORT, log_level='warning'), daemon=True)
        t.start()


def start_tray(window):
    if not HAS_TRAY:
        return
    global tray_icon
    img = Image.new('RGBA', (16, 16), (79, 140, 247, 255))
    def on_show():
        window.show()
        window.restore()
        if tray_icon:
            tray_icon.visible = False
    def on_quit():
        if tray_icon:
            tray_icon.stop()
        window.destroy()
    menu = pystray.Menu(
        pystray.MenuItem('显示', on_show, default=True),
        pystray.MenuItem('退出', on_quit)
    )
    tray_icon = pystray.Icon('WRN', img, 'WRN', menu)
    tray_icon.visible = False
    tray_icon.run()


if __name__ == '__main__':
    # 启动后端（dev 模式带 reload）
    start_uvicorn()
    time.sleep(1)
    # 启动 Vite（dev 模式）
    frontend_url = start_vite()
    if not frontend_url:
        frontend_url = f'http://127.0.0.1:{PORT}'
    print(f'[*] 前端地址: {frontend_url}')
    if DEV:
        print('    热重载: Vue 文件改后自动刷新，Python 文件改后自动重启')
    # 打开窗口
    api = Api()
    window = webview.create_window('WRN', frontend_url, width=960, height=660, resizable=True, text_select=False, frameless=True, js_api=api)
    api._window = window
    if HAS_TRAY:
        threading.Thread(target=start_tray, args=(window,), daemon=True).start()
        window.events.closed += lambda: tray_icon.stop() if tray_icon else None
        window.events.shown += lambda: setattr(tray_icon, 'visible', False) if tray_icon else None
    webview.start()
    if vite_proc:
        vite_proc.terminate()
