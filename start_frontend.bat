@echo off
setlocal EnableExtensions
set "ROOT_DIR=%~dp0"
cd /d "%ROOT_DIR%"

where npm.cmd >nul 2>&1
if errorlevel 1 (
  echo [ERROR] npm was not found. Install Node.js 18+ and retry.
  pause
  exit /b 1
)

if not defined FRONTEND_HOST set "FRONTEND_HOST=127.0.0.1"
if not defined FRONTEND_PORT set "FRONTEND_PORT=5173"
echo Nightshift frontend: http://%FRONTEND_HOST%:%FRONTEND_PORT%
call npm.cmd --prefix "%ROOT_DIR%frontend" run dev -- --host %FRONTEND_HOST% --port %FRONTEND_PORT% --strictPort
set "EXIT_CODE=%ERRORLEVEL%"
echo.
echo Frontend stopped with exit code %EXIT_CODE%.
pause
exit /b %EXIT_CODE%
