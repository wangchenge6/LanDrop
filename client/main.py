import os, sys, threading, subprocess, time, urllib.request, socket
import uvicorn, webview

try:
    import pystray
    from PIL import Image, ImageDraw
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

# 窗口状态: "normal" / "minimized" / "hidden"
_window_state = "normal"


class Api:
    def __init__(self):
        self._window = None

    def hide_window(self):
        global _window_state
        if self._window:
            self._window.minimize()
            _window_state = "minimized"
            if HAS_TRAY and tray_icon:
                tray_icon.visible = True

    def minimize_window(self):
        global _window_state
        if self._window:
            self._window.minimize()
            _window_state = "minimized"
            if HAS_TRAY and tray_icon:
                tray_icon.visible = True

    def exit_app(self):
        global tray_icon
        if tray_icon:
            tray_icon.stop()
        if self._window:
            self._window.destroy()
        os._exit(0)

    def show_window(self):
        global _window_state
        if self._window:
            self._window.show()
            self._window.restore()
            _window_state = "normal"
            if HAS_TRAY and tray_icon:
                pass


def start_vite():
    global vite_proc
    if not DEV:
        return None
    try:
        urllib.request.urlopen('http://localhost:5173', timeout=1)
        print('[dev] 检测到 Vite 已在运行')
        return 'http://localhost:5173'
    except:
        pass
    vite_cmd = os.path.join(BASE_DIR, 'node_modules', '.bin', 'vite.cmd')
    if not os.path.exists(vite_cmd):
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

    # Create icon: blue circle with white W
    icon_size = 64
    img = Image.new("RGBA", (icon_size, icon_size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    draw.ellipse([2, 2, icon_size - 2, icon_size - 2], fill=(79, 140, 247, 255))
    draw.text((icon_size // 2 - 8, icon_size // 2 - 9), "W", fill=(255, 255, 255, 255))
    img = img.resize((16, 16), Image.LANCZOS)

    def on_show(icon, item):
        global _window_state
        window.show()
        window.restore()
        _window_state = "normal"
        icon.visible = False

    def on_quit(icon, item):
        global tray_icon
        if tray_icon:
            tray_icon.stop()
        window.destroy()
        os._exit(0)

    menu = pystray.Menu(
        pystray.MenuItem("显示窗口", on_show, default=True),
        pystray.Menu.SEPARATOR,
        pystray.MenuItem("退出", on_quit),
    )
    tray_icon = pystray.Icon("WRN", img, "WRN 远程", menu)
    tray_icon.run()
if __name__ == '__main__':
    start_uvicorn()
    time.sleep(1)
    frontend_url = start_vite()
    if not frontend_url:
        frontend_url = f'http://127.0.0.1:{PORT}'
    print(f'[*] 前端地址: {frontend_url}')
    if DEV:
        print('    热重载: Vue 文件改后自动刷新，Python 文件改后自动重启')
    api = Api()
    window = webview.create_window('WRN', frontend_url, width=960, height=660, resizable=True, text_select=False, frameless=True, js_api=api)
    api._window = window
    if HAS_TRAY:
        threading.Thread(target=start_tray, args=(window,), daemon=True).start()

        def _on_shown():
            global _window_state
            _window_state = "normal"

        def _on_minimized():
            global _window_state
            _window_state = "minimized"
            if HAS_TRAY and tray_icon:
                tray_icon.visible = True

        def _on_restored():
            global _window_state
            _window_state = "normal"
            if HAS_TRAY and tray_icon:
                tray_icon.visible = False

        def _on_closed():
            if tray_icon:
                tray_icon.stop()

        window.events.closed += _on_closed
        window.events.shown += _on_shown
        window.events.minimized += _on_minimized
        window.events.restored += _on_restored
    webview.start(debug=DEV)
    if vite_proc:
        vite_proc.terminate()







