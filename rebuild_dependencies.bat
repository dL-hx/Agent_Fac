@echo off
setlocal EnableExtensions
set "ROOT_DIR=%~dp0"
cd /d "%ROOT_DIR%"

set "NO_PAUSE=1"
call "%ROOT_DIR%rebuild_backend_env.bat"
if errorlevel 1 exit /b %ERRORLEVEL%

where npm.cmd >nul 2>&1
if errorlevel 1 (
  echo [ERROR] npm was not found. Install Node.js 18+ and retry.
  pause
  exit /b 1
)

if not exist "%ROOT_DIR%frontend\package-lock.json" (
  echo [ERROR] frontend\package-lock.json was not found.
  pause
  exit /b 1
)

call npm.cmd --prefix "%ROOT_DIR%frontend" ci
if errorlevel 1 (
  echo [ERROR] Frontend dependency installation failed.
  pause
  exit /b 1
)

echo Frontend and backend dependencies rebuilt successfully.
pause
exit /b 0
