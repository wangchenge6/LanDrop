import os
import sys
import threading
import uvicorn
import webview

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from server import app

PORT = 18723

def start_server():
    uvicorn.run(app, host='127.0.0.1', port=PORT, log_level='warning')

if __name__ == '__main__':
    t = threading.Thread(target=start_server, daemon=True)
    t.start()
    webview.create_window('WRN', f'http://127.0.0.1:{PORT}', width=960, height=660, resizable=True, text_select=False)
    webview.start()
