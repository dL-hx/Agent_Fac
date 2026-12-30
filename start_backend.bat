@echo off
setlocal EnableExtensions
set "ROOT_DIR=%~dp0"
cd /d "%ROOT_DIR%"

if not defined BACKEND_HOST set "BACKEND_HOST=127.0.0.1"
if not defined BACKEND_PORT set "BACKEND_PORT=8000"

if exist "%ROOT_DIR%backend\.venv\Scripts\python.exe" (
  echo Nightshift backend: http://%BACKEND_HOST%:%BACKEND_PORT%
  "%ROOT_DIR%backend\.venv\Scripts\python.exe" -m uvicorn backend.main:app --reload --host %BACKEND_HOST% --port %BACKEND_PORT%
  goto :stopped
)
if exist "%ROOT_DIR%.venv\Scripts\python.exe" (
  echo Nightshift backend: http://%BACKEND_HOST%:%BACKEND_PORT%
  "%ROOT_DIR%.venv\Scripts\python.exe" -m uvicorn backend.main:app --reload --host %BACKEND_HOST% --port %BACKEND_PORT%
  goto :stopped
)

where py >nul 2>&1
if not errorlevel 1 (
  echo Nightshift backend: http://%BACKEND_HOST%:%BACKEND_PORT%
  py -3 -m uvicorn backend.main:app --reload --host %BACKEND_HOST% --port %BACKEND_PORT%
  goto :stopped
)
where python >nul 2>&1
if not errorlevel 1 (
  echo Nightshift backend: http://%BACKEND_HOST%:%BACKEND_PORT%
  python -m uvicorn backend.main:app --reload --host %BACKEND_HOST% --port %BACKEND_PORT%
  goto :stopped
)

echo [ERROR] Python 3 was not found. Run rebuild_backend_env.bat or install Python 3.11+.
pause
exit /b 1

:stopped
set "EXIT_CODE=%ERRORLEVEL%"
echo.
echo Backend stopped with exit code %EXIT_CODE%.
pause
exit /b %EXIT_CODE%