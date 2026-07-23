# WRN 打包脚本 - 使用 PyInstaller 构建桌面可执行文件
# 用法:
#   python build.py            # 打包为目录 (onedir)
#   python build.py --onefile  # 打包为单个 exe

import os
import sys
import shutil
import subprocess
import argparse

APP_NAME = 'WRN'
ENTRY_POINT = 'main.py'
_SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
# dist/ 优先 client/dist/，否则回退到 ../dist/（根目录旧产物）
_DIST_CLIENT = os.path.join(_SCRIPT_DIR, 'dist')
_DIST_ROOT = os.path.join(_SCRIPT_DIR, '..', 'dist')
DIST_SRC = _DIST_CLIENT if os.path.isdir(_DIST_CLIENT) else _DIST_ROOT
OUTPUT_DIR = os.path.join(_SCRIPT_DIR, '..', 'output')


def build(onefile=False):
    base_dir = os.path.dirname(os.path.abspath(__file__))
    os.chdir(base_dir)

    dist_path = os.path.join(base_dir, DIST_SRC)
    if not os.path.isdir(dist_path):
        print('[!] 未找到 dist/ 目录，请先运行 npm run build')
        sys.exit(1)

    # 清理旧的打包文件
    for d in ['build']:
        p = os.path.join(base_dir, d)
        if os.path.isdir(p):
            shutil.rmtree(p)
            print(f'  已清理: {d}/')

    # 构建参数
    sep = ';' if sys.platform == 'win32' else ':'
    cmd = [
        sys.executable, '-m', 'PyInstaller',
        '--noconfirm',
        '--windowed',
        '--exclude-module=PyQt5',
        '--exclude-module=PySide2',
        '--exclude-module=PySide6',
        '--exclude-module=tkinter',
        '--exclude-module=matplotlib',
        '--exclude-module=numpy',
        '--exclude-module=pandas',
        '--exclude-module=PIL',
        '--name', APP_NAME,
        f'--add-data={DIST_SRC}{sep}dist',
        f'--add-data=p2p{sep}p2p',
        '--hidden-import=uvicorn',
        '--hidden-import=uvicorn.logging',
        '--hidden-import=uvicorn.loops.auto',
        '--hidden-import=uvicorn.protocols.http.auto',
        '--hidden-import=uvicorn.protocols.websockets.auto',
        '--hidden-import=fastapi',
        '--hidden-import=starlette',
        '--hidden-import=starlette.middleware.sessions',
        '--hidden-import=pydantic',
        '--hidden-import=pyautogui',
        '--hidden-import=dxcam',
        '--hidden-import=dxcam._config',
        '--hidden-import=p2p',
        '--hidden-import=p2p.config',
        '--hidden-import=p2p.protocol',
        '--hidden-import=p2p.stun',
        '--hidden-import=p2p.server',
        '--hidden-import=p2p.peer',
        '--hidden-import=p2p.manager',
        '--collect-all=webview',
        '--collect-all=uvicorn',
        '--collect-all=fastapi',
        '--collect-all=starlette',
        '--collect-all=pydantic',
        '--collect-all=pyautogui',
        f'--distpath={OUTPUT_DIR}',
        '--workpath=build',
    ]

    if onefile:
        cmd.append('--onefile')
    else:
        cmd.append('--onedir')

    cmd.append(ENTRY_POINT)

    print('=> 开始打包 WRN...')
    print(f'   模式: {"单文件 (--onefile)" if onefile else "目录 (--onedir)"}')
    print()

    try:
        subprocess.run(cmd, check=True)
        print()
        print('=> 打包完成！')
        if onefile:
            out = os.path.join(base_dir, OUTPUT_DIR, f'{APP_NAME}.exe')
            size_mb = os.path.getsize(out) / 1024 / 1024
            print(f'   输出: {out}')
            print(f'   大小: {size_mb:.1f} MB')
        else:
            out_dir = os.path.join(base_dir, OUTPUT_DIR, APP_NAME)
            print(f'   输出: {out_dir}')
            total = sum(os.path.getsize(os.path.join(dp, f))
                       for dp, _, fn in os.walk(out_dir) for f in fn)
            print(f'   大小: {total / 1024 / 1024:.1f} MB')
    except subprocess.CalledProcessError as e:
        print(f'[!] 打包失败: {e}')
        sys.exit(1)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='打包 WRN 桌面应用')
    parser.add_argument('--onefile', action='store_true',
                        help='打包为单个 exe（启动慢一点，但只需分发一个文件）')
    args = parser.parse_args()
    build(onefile=args.onefile)
