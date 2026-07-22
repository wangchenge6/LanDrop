# Repository Guidelines

## Project Structure

```
├── src/                    # Vue 3 前端源码
│   ├── views/              # 页面组件 (Splash, Login, Index)
│   ├── stores/             # Pinia 状态管理 (user)
│   ├── router/             # Vue Router (hash 模式)
│   ├── assets/             # 全局样式
│   ├── App.vue             # 根组件
│   └── main.js             # 前端入口
├── p2p/                    # P2P NAT 穿透 + 远程桌面
│   ├── __init__.py
│   ├── config.py          # 全局配置
│   ├── protocol.py        # UDP 协议定义
│   ├── stun.py            # NAT 类型探测
│   ├── server.py          # 信令服务器
│   ├── peer.py            # P2P 客户端核心
│   └── manager.py         # FastAPI 集成
├── server.py               # FastAPI 后端 (端口 18723) + P2P API
├── main.py                 # 桌面入口 (pywebview + uvicorn)
├── build.py                # PyInstaller 打包脚本
├── package.json            # Node 依赖
├── requirements.txt        # Python 依赖
└── vite.config.js          # Vite 构建配置 (/api 代理到后端)
```

## Development

### 一键热重载（推荐）

```powershell
python main.py --dev
```

自动启动 uvicorn（reload）+ Vite dev server，修改 .vue 或 .py 文件自动生效。

### 分步启动

终端 1 — 后端：
```powershell
python -m uvicorn server:app --host 127.0.0.1 --port 18723 --reload
```

终端 2 — 前端：
```powershell
npm run dev
```

浏览器打开 Vite 输出的地址（默认 localhost:5173）。

### 生产构建

```powershell
npm run build       # 前端构建到 dist/
python build.py     # 打包为桌面 exe
```

## Coding Style

- Python: snake_case，PEP 8，FastAPI + pydantic。
- Vue 3: `<script setup>` Composition API，camelCase 方法，kebab-case CSS 类名。
- 缩进 2 空格，字符串用单引号。
- 暂无 linter，提交前保持代码整洁。

## Testing

当前项目没有测试。添加 API 或组件逻辑时建议同步补充。

## Commit & Pull Request

- 提交信息用中文简要描述变更，如 `修复登录缓存`。
- PR 说明改动原因、涉及文件，UI 变更附截图。

## Desktop Window Behavior

| 操作 | 效果 |
|---|---|
| 最小化 — | 缩到任务栏 |
| 关闭 ✕ | 隐藏到系统托盘（右键可恢复/退出） |
| 刷新 ↻ | 刷新设备列表 |

## Agent Notes

- 前后端通过 /api 通信，Vite dev server 代理到 127.0.0.1:18723。
- 数据持久化在 %APPDATA%/WRN/connections.json。
- 登录态缓存于启动目录下的 .wrnrc。
- 构建时排除 node_modules/、dist/、.venv/、build/、output/。

## P2P 网络集成

- P2P 包 (`p2p/`) 提供 UDP 打洞、NAT 穿透、远程桌面功能。
- 需要运行信令服务器（有公网 IP 的机器）：
  ```
  python -c "from p2p.server import SignalingServer; SignalingServer().start()"
  ```
- 前端在 Index 页面侧边栏点击 "P2P远程桌面" 进入。
- 输入信令服务器地址点击 "加入P2P网络" → 显示在线节点 → 点击 "一键连接" 建立 P2P 通道 → "查看对方桌面" 进行远程控制。
- P2P API 端点位于 /api/p2p/*，内部使用 P2PManager 单例管理 P2PClient 生命周期。
- 远程桌面通过后端轮询推送到前端 Canvas 渲染，鼠标键盘事件通过 API 转发。
- 被控端需要安装 pyautogui（用于模拟输入）。
