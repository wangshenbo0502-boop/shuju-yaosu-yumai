@echo off
chcp 65001 >nul
title 渝脉 CQ-v7.0
cd /d "%~dp0frontend"
echo 渝脉 · 重庆文旅消费需求预测与旅游资源智能配置  CQ-v7.0
echo.
where node.exe >nul 2>&1
if errorlevel 1 (
  echo 请安装 Node.js 22 或更高版本。
  goto error
)
if not exist "dist\index.html" (
  echo 首次生成演示文件，请稍候…
  call npm.cmd run build
  if errorlevel 1 goto error
)
if /i "%~1"=="--assistant" (
  node.exe scripts\serve.mjs --open --assistant
) else (
  node.exe scripts\serve.mjs --open
)
if errorlevel 1 goto error
exit /b 0
:error
echo 演示尚未启动，请参阅 frontend\README.md。
pause
exit /b 1
