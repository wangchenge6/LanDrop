#!/usr/bin/env bash
# 构建 LanDrop 的 Linux 发行包：AppImage + deb
#
# 必须在一个"较旧"的发行版上构建，产物才能向上兼容：
#   推荐 Ubuntu 22.04（glibc 2.35）→ 产物可运行于 Ubuntu 22.04 / 24.04 及更新的发行版
#   在 Ubuntu 24.04 上构建会带上 glibc 2.39 依赖，22.04 用户双击将毫无反应
#
# 依赖（Ubuntu 22.04）：
#   sudo apt install -y build-essential pkg-config libssl-dev libgtk-3-dev \
#        libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev libxdo-dev \
#        file wget curl
#
# 用法：
#   ./build-linux.sh              # 输出到 <repo>/dist
#   OUT_DIR=/tmp/out ./build-linux.sh
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DESKTOP_DIR="$(cd "$HERE/../.." && pwd)"
REPO_DIR="$(cd "$DESKTOP_DIR/.." && pwd)"
OUT_DIR="${OUT_DIR:-$REPO_DIR/dist}"
TOOLS_DIR="${TOOLS_DIR:-$HOME/.cache/lan-drop-packaging}"
WORK_DIR="$TOOLS_DIR/build"
APP_NAME="LanDrop"
PKG_NAME="landrop"
VERSION="$(sed -n 's/^[[:space:]]*"version":[[:space:]]*"\([^"]*\)".*/\1/p' "$DESKTOP_DIR/tauri.conf.json" | head -n1)"
[ -n "$VERSION" ] || { echo "错误：无法从 tauri.conf.json 读取 version" >&2; exit 1; }
ARCH="x86_64"        # 仅用于下载 appimagetool / runtime
OUT_ARCH="amd64"     # 产物文件名与 deb Architecture 统一用 amd64
DEB_ARCH="amd64"

echo "==> LanDrop $VERSION / $OUT_ARCH"
mkdir -p "$OUT_DIR" "$TOOLS_DIR" "$WORK_DIR"

# ---------- 0. 行尾兜底 ----------
# 在 Windows 上 checkout 时 AppRun / desktop 可能带 CRLF，会让 #!/usr/bin/env bash 失效，
# 打包前统一转成 LF（git 里已用 .gitattributes 约束，这里再兜一层）。
if grep -q $'\r' "$HERE/AppRun" 2>/dev/null; then
    echo "==> 修正 AppRun 行尾（CRLF → LF）"
    sed -i 's/\r$//' "$HERE/AppRun"
fi
if grep -q $'\r' "$HERE/lan-drop.desktop" 2>/dev/null; then
    sed -i 's/\r$//' "$HERE/lan-drop.desktop"
fi

# ---------- 1. 编译 ----------
echo "==> 编译 release 二进制"
cargo build --release --locked --manifest-path "$DESKTOP_DIR/Cargo.toml"
BIN="$DESKTOP_DIR/target/release/$APP_NAME"
[ -x "$BIN" ] || { echo "错误：未找到 $BIN" >&2; exit 1; }

# ---------- 2. 组装 AppDir ----------
echo "==> 组装 AppDir"
APPDIR="$WORK_DIR/AppDir"
rm -rf "$APPDIR"
mkdir -p "$APPDIR/usr/bin" \
         "$APPDIR/usr/share/applications" \
         "$APPDIR/usr/share/icons/hicolor/32x32/apps" \
         "$APPDIR/usr/share/icons/hicolor/128x128/apps"
install -m 0755 "$BIN" "$APPDIR/usr/bin/$APP_NAME"
install -m 0755 "$HERE/AppRun" "$APPDIR/AppRun"
install -m 0644 "$HERE/lan-drop.desktop" "$APPDIR/usr/share/applications/lan-drop.desktop"
install -m 0644 "$DESKTOP_DIR/icons/32x32.png"  "$APPDIR/usr/share/icons/hicolor/32x32/apps/lan-drop.png"
install -m 0644 "$DESKTOP_DIR/icons/128x128.png" "$APPDIR/usr/share/icons/hicolor/128x128/apps/lan-drop.png"
ln -sf "usr/share/applications/lan-drop.desktop" "$APPDIR/lan-drop.desktop"
ln -sf "usr/share/icons/hicolor/128x128/apps/lan-drop.png" "$APPDIR/lan-drop.png"
ln -sf "usr/share/icons/hicolor/128x128/apps/lan-drop.png" "$APPDIR/.DirIcon"

# ---------- 3. AppImage ----------
echo "==> 打包 AppImage"
APPIMAGETOOL="$TOOLS_DIR/appimagetool-$ARCH.AppImage"
if [ ! -x "$APPIMAGETOOL" ]; then
    wget -q -O "$APPIMAGETOOL" \
        "https://github.com/AppImage/appimagetool/releases/download/continuous/appimagetool-$ARCH.AppImage"
    chmod +x "$APPIMAGETOOL"
fi
APPIMAGE_OUT="$OUT_DIR/${APP_NAME}-${VERSION}-${OUT_ARCH}.AppImage"
RUNTIME="$TOOLS_DIR/runtime-$ARCH"
# type2 静态 runtime：不依赖系统的 libfuse2，Ubuntu 22.04/24.04 未装 fuse 也能直接双击挂载运行
if [ ! -s "$RUNTIME" ] || [ "$(stat -c%s "$RUNTIME")" -lt 100000 ]; then
    for attempt in 1 2 3 4 5; do
        echo "    下载 AppImage runtime（第 $attempt 次）"
        if curl -sSL --retry 2 -o "$RUNTIME.tmp" \
            "https://github.com/AppImage/type2-runtime/releases/download/continuous/runtime-$ARCH" \
            && [ "$(stat -c%s "$RUNTIME.tmp" 2>/dev/null || echo 0)" -gt 100000 ]; then
            mv "$RUNTIME.tmp" "$RUNTIME"
            break
        fi
        sleep 3
    done
fi
[ -s "$RUNTIME" ] || { echo "错误：无法获取 AppImage runtime" >&2; exit 1; }
rm -f "$APPIMAGE_OUT"
# 没有 libfuse2 的环境也能打包（解压运行模式）
ARCH="$ARCH" APPIMAGE_EXTRACT_AND_RUN=1 \
    "$APPIMAGETOOL" --appimage-extract-and-run --runtime-file "$RUNTIME" "$APPDIR" "$APPIMAGE_OUT"
chmod +x "$APPIMAGE_OUT"

# ---------- 4. deb ----------
echo "==> 打包 deb"
DEBROOT="$WORK_DIR/deb"
rm -rf "$DEBROOT"
mkdir -p "$DEBROOT/DEBIAN" \
         "$DEBROOT/usr/bin" \
         "$DEBROOT/usr/share/applications" \
         "$DEBROOT/usr/share/icons/hicolor/32x32/apps" \
         "$DEBROOT/usr/share/icons/hicolor/128x128/apps"
install -m 0755 "$BIN" "$DEBROOT/usr/bin/$APP_NAME"
install -m 0644 "$HERE/lan-drop.desktop" "$DEBROOT/usr/share/applications/lan-drop.desktop"
install -m 0644 "$DESKTOP_DIR/icons/32x32.png"  "$DEBROOT/usr/share/icons/hicolor/32x32/apps/lan-drop.png"
install -m 0644 "$DESKTOP_DIR/icons/128x128.png" "$DEBROOT/usr/share/icons/hicolor/128x128/apps/lan-drop.png"
INSTALLED_SIZE="$(du -k --apparent-size -s "$DEBROOT/usr" | cut -f1)"

cat > "$DEBROOT/DEBIAN/control" <<EOF
Package: $PKG_NAME
Version: $VERSION
Section: net
Priority: optional
Architecture: $DEB_ARCH
Depends: libc6 (>= 2.34), libgtk-3-0, libwebkit2gtk-4.1-0, libjavascriptcoregtk-4.1-0, libsoup-3.0-0
Recommends: libayatana-appindicator3-1, libnotify4
Installed-Size: $INSTALLED_SIZE
Maintainer: 王晨歌 <1051196001@qq.com>
Homepage: https://github.com/wangchenge6/LanDrop
Description: LanDrop - 局域网聊天与文件快传
 去中心化局域网聊天与任意文件/文件夹快传工具，支持设备自动发现、
 实时聊天、文件与文件夹流式传输、群组、网卡过滤及 CLI 自动化。
EOF

cat > "$DEBROOT/DEBIAN/postinst" <<'EOF'
#!/bin/sh
set -e
[ -x "$(command -v update-desktop-database)" ] && update-desktop-database /usr/share/applications >/dev/null 2>&1 || true
[ -x "$(command -v gtk-update-icon-cache)" ] && gtk-update-icon-cache -q /usr/share/icons/hicolor >/dev/null 2>&1 || true
exit 0
EOF

cat > "$DEBROOT/DEBIAN/postrm" <<'EOF'
#!/bin/sh
set -e
[ -x "$(command -v update-desktop-database)" ] && update-desktop-database /usr/share/applications >/dev/null 2>&1 || true
exit 0
EOF

chmod 0755 "$DEBROOT/DEBIAN/postinst" "$DEBROOT/DEBIAN/postrm"
# 文件名统一带 amd64 后缀（deb 内部 Architecture 字段同为 amd64）
DEB_OUT="$OUT_DIR/${APP_NAME}-${VERSION}-${OUT_ARCH}.deb"
rm -f "$DEB_OUT"
dpkg-deb --root-owner-group -Zxz --build "$DEBROOT" "$DEB_OUT" >/dev/null

echo
echo "==> 完成"
ls -lh "$APPIMAGE_OUT" "$DEB_OUT"
