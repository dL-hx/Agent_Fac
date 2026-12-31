@echo off
setlocal EnableExtensions
set "ROOT_DIR=%~dp0"
cd /d "%ROOT_DIR%"

if not defined BACKEND_HOST set "BACKEND_HOST=127.0.0.1"
if not defined BACKEND_PORT set "BACKEND_PORT=8000"
rem Disable the reloader by default so startup does not scan the virtual environment.
rem Set BACKEND_RELOAD=1 when developing and needing automatic code reloads.
if not defined BACKEND_RELOAD set "BACKEND_RELOAD=0"

set "PYTHON_CMD="
if exist "%ROOT_DIR%backend\.venv\Scripts\python.exe" set PYTHON_CMD="%ROOT_DIR%backend\.venv\Scripts\python.exe"
if not defined PYTHON_CMD if exist "%ROOT_DIR%.venv\Scripts\python.exe" set PYTHON_CMD="%ROOT_DIR%.venv\Scripts\python.exe"

if not defined PYTHON_CMD (
  where py >nul 2>&1
  if not errorlevel 1 set PYTHON_CMD=py -3
)
if not defined PYTHON_CMD (
  where python >nul 2>&1
  if not errorlevel 1 set PYTHON_CMD=python
)
if not defined PYTHON_CMD (
  echo [ERROR] Python 3 was not found. Run rebuild_backend_env.bat or install Python 3.11+.
  pause
  exit /b 1
)

echo Nightshift backend: http://%BACKEND_HOST%:%BACKEND_PORT%
if /i "%BACKEND_RELOAD%"=="0" goto :run_without_reload
if /i "%BACKEND_RELOAD%"=="false" goto :run_without_reload
echo Reload watch: %ROOT_DIR%backend
%PYTHON_CMD% -m uvicorn backend.main:app --reload --reload-dir "%ROOT_DIR%backend" --reload-exclude "backend/.venv" --reload-exclude ".venv" --host %BACKEND_HOST% --port %BACKEND_PORT%
goto :stopped

:run_without_reload
%PYTHON_CMD% -m uvicorn backend.main:app --host %BACKEND_HOST% --port %BACKEND_PORT%

:stopped
set "EXIT_CODE=%ERRORLEVEL%"
echo.
echo Backend stopped with exit code %EXIT_CODE%.
pause
exit /b %EXIT_CODE%
