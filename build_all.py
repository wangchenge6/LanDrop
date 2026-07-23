"""WRN 一键打包 — 构建前端 + 服务端 + 客户端，输出到 output/"""

import os, sys, shutil, subprocess, time

ROOT = os.path.dirname(os.path.abspath(__file__))
CLIENT_DIR = os.path.join(ROOT, "client")
SERVER_DIR = os.path.join(ROOT, "server")
OUTPUT_DIR = os.path.join(ROOT, "output")
CLIENT_DIST = os.path.join(CLIENT_DIR, "dist")


def step(msg):
    print(f"\n{'='*50}")
    print(f"  {msg}")
    print(f"{'='*50}")


def run(cmd, cwd=None, desc=""):
    print(f"  > {cmd if isinstance(cmd, str) else ' '.join(cmd)}")
    t0 = time.time()
    r = subprocess.run(' '.join(cmd) if not isinstance(cmd, str) else cmd, cwd=cwd, shell=True)
    if r.returncode != 0:
        print(f"\n[!] 失败: {desc or cmd}")
        sys.exit(r.returncode)
    print(f"  ✓ 耗时 {time.time()-t0:.1f}s")


def main():
    print("=" * 50)
    print("  WRN 一键打包")
    print(f"  输出: {OUTPUT_DIR}")
    print("=" * 50)

    # 1. 清理 output/
    step("1/5 清理 output/ 目录")
    if os.path.isdir(OUTPUT_DIR):
        shutil.rmtree(OUTPUT_DIR)
        print("  已删除 output/")
    os.makedirs(OUTPUT_DIR, exist_ok=True)

    # 2. 构建 Vue 前端
    step("2/5 构建 Vue 前端")
    if not os.path.isdir(os.path.join(CLIENT_DIR, "node_modules")):
        run("npm install", cwd=CLIENT_DIR, desc="npm install")
    run("npm run build", cwd=CLIENT_DIR, desc="npm run build")

    if not os.path.isdir(CLIENT_DIST):
        print(f"[!] 构建失败: {CLIENT_DIST} 不存在")
        sys.exit(1)
    print(f"  前端已构建: {CLIENT_DIST}")

    # 3. 打包服务端
    step("3/5 打包服务端 (WRN_Server)")
    run(f"{sys.executable} build_server.py --onefile", cwd=SERVER_DIR, desc="服务端打包")

    # 4. 打包客户端
    step("4/5 打包客户端 (WRN)")
    run(f"{sys.executable} build.py --onefile", cwd=CLIENT_DIR, desc="客户端打包")

    # 5. 统计结果
    step("5/5 打包完成")
    total = 0
    for item in os.listdir(OUTPUT_DIR):
        item_path = os.path.join(OUTPUT_DIR, item)
        if os.path.isdir(item_path):
            size = sum(os.path.getsize(os.path.join(dp, f))
                      for dp, _, fn in os.walk(item_path) for f in fn)
            print(f"  ▒ {item}/  ({size/1024/1024:.1f} MB)")
        else:
            size = os.path.getsize(item_path)
            print(f"  ▒ {item}  ({size/1024/1024:.1f} MB)")
        total += size
    print(f"  总大小: {total/1024/1024:.1f} MB")
    print(f"  输出目录: {OUTPUT_DIR}")
    print(f"{'='*50}")


if __name__ == "__main__":
    main()
