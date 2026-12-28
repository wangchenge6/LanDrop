# 构建 LanDrop 的 Windows 发行包（单文件 exe）
#
# 产物命名：<repo>/dist/LanDrop-<version>-x64.exe
#   - version 取自 desktop/tauri.conf.json
#   - 架构后缀固定 x64（Windows 上 Rust 三元组为 x86_64-pc-windows-msvc）
#
# 用法：
#   powershell -ExecutionPolicy Bypass -File desktop\packaging\windows\build-windows.ps1
#   powershell -ExecutionPolicy Bypass -File ... -OutDir D:\tmp\out
param(
    [string]$OutDir = "",
    [switch]$SkipBuild
)

$ErrorActionPreference = "Stop"

$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$DesktopDir = (Resolve-Path (Join-Path $Here "..\..")).Path
$RepoDir = (Resolve-Path (Join-Path $DesktopDir "..")).Path
if ([string]::IsNullOrWhiteSpace($OutDir)) { $OutDir = Join-Path $RepoDir "dist" }
$AppName = "LanDrop"
$Arch = "x64"

# 1. 读取版本号
$confPath = Join-Path $DesktopDir "tauri.conf.json"
$conf = Get-Content -LiteralPath $confPath -Raw | ConvertFrom-Json
$Version = $conf.version
if ([string]::IsNullOrWhiteSpace($Version)) { throw "无法从 tauri.conf.json 读取 version" }
Write-Host "==> LanDrop $Version / $Arch"

# 2. 编译
if (-not $SkipBuild) {
    Write-Host "==> 编译 release 二进制"
    Push-Location $DesktopDir
    try {
        & cargo build --release --locked
        if ($LASTEXITCODE -ne 0) { throw "cargo build 失败（exit $LASTEXITCODE）" }
    } finally {
        Pop-Location
    }
}

$bin = Join-Path $DesktopDir "target\release\$AppName.exe"
if (-not (Test-Path -LiteralPath $bin)) { throw "未找到编译产物：$bin" }

# 3. 输出到 dist，文件名带版本与架构后缀
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$out = Join-Path $OutDir "$AppName-$Version-$Arch.exe"
if (Test-Path -LiteralPath $out) { Remove-Item -LiteralPath $out -Force }
Copy-Item -LiteralPath $bin -Destination $out -Force

$size = [math]::Round((Get-Item -LiteralPath $out).Length / 1MB, 1)
Write-Host ""
Write-Host "==> 完成"
Write-Host ("    {0}  ({1} MB)" -f $out, $size)