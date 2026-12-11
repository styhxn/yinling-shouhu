@echo off
chcp 65001 >nul
title 银龄守护 - 本地演示环境
cd /d "%~dp0.."

echo.
echo  ==========================================
echo    银龄守护 · 本地演示一键启动
echo  ==========================================
echo.
echo  本脚本会打开两个服务窗口，请保持它们开启。
echo  启动后浏览器访问：http://localhost:5173
echo  停止演示：关闭那两个服务窗口即可。
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo  [错误] 未找到 Node.js，请先安装 Node 22 以上版本。
  pause
  exit /b 1
)

echo  [1/3] 正在启动后端 API (端口 3100) ...
start "银龄守护-API" cmd /k "cd /d %~dp0..\apps\api && npm run dev"

echo  [2/3] 正在启动前端 (端口 5173) ...
start "银龄守护-Web" cmd /k "cd /d %~dp0..\frontend && npm run dev"

echo  [3/3] 等待服务就绪并打开浏览器 ...
timeout /t 10 /nobreak >nul
start "" "http://localhost:5173"

echo.
echo  ==========================================
echo   已启动。演示入口：
echo     http://localhost:5173                    首页
echo     http://localhost:5173/smart-companion    数字人
echo.
echo   演示账号：首页点「长辈演示」或「家人演示」
echo   停止：关闭标题为"银龄守护-API"和"银龄守护-Web"的两个窗口。
echo  ==========================================
echo.
pause
