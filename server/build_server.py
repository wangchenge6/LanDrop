# WRN 中央服务器打包脚本
# 用法:
#   python build_server.py              # 打包为一目录
#   python build_server.py --onefile    # 打包为单 exe
#
# 输出到 output/ 目录
# 部署时只需 exe + users.txt 两个文件

import os
import sys
import shutil
import subprocess
import argparse

APP_NAME = "WRN_Server"
ENTRY_POINT = "central_server.py"
BASE_DIR_SCRIPT = os.path.dirname(os.path.abspath(__file__))
OUTPUT_DIR = os.path.join(BASE_DIR_SCRIPT, '..', 'output')


def build(onefile=False):
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    base_dir = os.path.dirname(os.path.abspath(__file__))
    os.chdir(base_dir)

    # 清理
    # 清理旧的打包文件
    for d in ["build", OUTPUT_DIR]:
        p = os.path.join(base_dir, d)
        if os.path.isdir(p):
            shutil.rmtree(p)
            print(f"  已清理: {d}/")

    sep = ";" if sys.platform == "win32" else ":"
    cmd = [
        sys.executable, "-m", "PyInstaller",
        "--noconfirm",
        "--console",                     # 黑窗口，可看到日志
        "--name", APP_NAME,
        f"--add-data=p2p{sep}p2p",
        f"--add-data=users.txt{sep}.",
        "--hidden-import=p2p",
        "--hidden-import=p2p.config",
        "--hidden-import=p2p.protocol",
        "--hidden-import=p2p.server",
        "--collect-all=p2p",
        f"--distpath={OUTPUT_DIR}",
        "--workpath=build",
    ]

    # 排除桌面端独有的依赖，减少体积
    exclude = [
        "PyQt5", "PySide2", "PySide6",
        "matplotlib", "numpy", "pandas",
        "PIL", "Pillow",
        "pyautogui", "pywebview",
        "uvicorn", "fastapi", "starlette", "pydantic",
        "itsdangerous", "pystray",
    ]
    for mod in exclude:
        cmd.append(f"--exclude-module={mod}")

    if onefile:
        cmd.append("--onefile")
    else:
        cmd.append("--onedir")

    cmd.append(ENTRY_POINT)

    print("=" * 50)
    print("  WRN 中央服务器打包")
    print(f"  模式: {'单文件 (--onefile)' if onefile else '目录 (--onedir)'}")
    print(f"  入口: {ENTRY_POINT}")
    print(f"  HTTP: TCP 8110 (登录认证 + 设备管理)")
    print(f"  信令: UDP 8110 (P2P NAT 穿透)")
    print(f"  数据: users.txt（账号密码）")
    print(f"  大小: 纯标准库 ≈ 10MB")
    print("=" * 50)
    print()

    try:
        subprocess.run(cmd, check=True)
        print()
        print("=> 打包完成！")
        if onefile:
            out = os.path.join(base_dir, OUTPUT_DIR, f"{APP_NAME}.exe")
            size_mb = os.path.getsize(out) / 1024 / 1024
            print(f"   输出: {out}")
            print(f"   大小: {size_mb:.1f} MB")
        else:
            out_dir = os.path.join(base_dir, OUTPUT_DIR, APP_NAME)
            print(f"   输出: {out_dir}")
            total = sum(
                os.path.getsize(os.path.join(dp, f))
                for dp, _, fn in os.walk(out_dir)
                for f in fn
            )
            print(f"   大小: {total / 1024 / 1024:.1f} MB")
        print()
        print("部署说明:")
        print("  1. 将 output/ 整个目录或单 exe 传到服务器")
        print("  2. 同目录放 users.txt（已自动包含）")
        print("  3. 编辑 users.txt 添加你的账号:密码")
        print("  4. 双击 WRN_Server.exe 运行")
        print("  5. 防火墙放行 TCP 8110 和 UDP 8110")
        print("  6. 桌面端登录时填服务器 IP + 端口 8110")
    except subprocess.CalledProcessError as e:
        print(f"[!] 打包失败: {e}")
        sys.exit(1)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="打包 WRN 中央服务器")
    parser.add_argument("--onefile", action="store_true",
                        help="打包为单个 exe")
    args = parser.parse_args()
    build(onefile=args.onefile)
