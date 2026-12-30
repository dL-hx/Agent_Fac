@echo off
setlocal EnableExtensions
set "ROOT_DIR=%~dp0"
cd /d "%ROOT_DIR%"

if not defined BACKEND_HOST set "BACKEND_HOST=127.0.0.1"
if not defined BACKEND_PORT set "BACKEND_PORT=8000"
if not defined FRONTEND_HOST set "FRONTEND_HOST=127.0.0.1"
if not defined FRONTEND_PORT set "FRONTEND_PORT=5173"

echo Starting backend and frontend in separate windows...
start "Nightshift Backend" "%ComSpec%" /k call "%ROOT_DIR%start_backend.bat"
start "Nightshift Frontend" "%ComSpec%" /k call "%ROOT_DIR%start_frontend.bat"
echo Backend: http://%BACKEND_HOST%:%BACKEND_PORT%
echo Frontend: http://%FRONTEND_HOST%:%FRONTEND_PORT%
exit /b 0
