"""WRN 桌面客户端入口 - 委托到 client/main.py"""
import sys, os, runpy
client_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "client")
sys.path.insert(0, client_dir)
os.chdir(client_dir)
runpy.run_path(os.path.join(client_dir, "main.py"), run_name="__main__")
