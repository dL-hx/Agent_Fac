@echo off
setlocal EnableExtensions
set "ROOT_DIR=%~dp0"
cd /d "%ROOT_DIR%"

where py >nul 2>&1
if not errorlevel 1 (
  set "PYTHON_CMD=py -3"
) else (
  where python >nul 2>&1
  if errorlevel 1 (
    echo [ERROR] Python 3 was not found. Install Python 3.11+ and retry.
    pause
    exit /b 1
  )
  set "PYTHON_CMD=python"
)

if not defined BACKEND_VENV_DIR set "BACKEND_VENV_DIR=%ROOT_DIR%backend\.venv"

echo Recreating backend virtual environment at %BACKEND_VENV_DIR%
if exist "%BACKEND_VENV_DIR%" rmdir /s /q "%BACKEND_VENV_DIR%"
%PYTHON_CMD% -m venv "%BACKEND_VENV_DIR%"
if errorlevel 1 goto :failed

"%BACKEND_VENV_DIR%Scripts\python.exe" -m pip install --upgrade pip
if errorlevel 1 goto :failed
"%BACKEND_VENV_DIR%Scripts\python.exe" -m pip install -r "%ROOT_DIR%backend\requirements.txt"
if errorlevel 1 goto :failed

if /i "%INSTALL_PLAYWRIGHT_BROWSERS%"=="1" (
  "%BACKEND_VENV_DIR%Scripts\python.exe" -m playwright install chromium
  if errorlevel 1 goto :failed
)

echo Backend environment and dependencies rebuilt successfully.
echo Set INSTALL_PLAYWRIGHT_BROWSERS=1 to install the Playwright Chromium browser.
if not defined NO_PAUSE pause
exit /b 0

:failed
echo [ERROR] Backend environment rebuild failed with exit code %ERRORLEVEL%.
if not defined NO_PAUSE pause
exit /b 1
