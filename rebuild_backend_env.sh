#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"
VENV_DIR="${BACKEND_VENV_DIR:-$ROOT_DIR/backend/.venv}"

if [[ "$VENV_DIR" != "$ROOT_DIR/"* ]]; then
  echo "BACKEND_VENV_DIR 必须位于项目目录内: $ROOT_DIR" >&2
  exit 1
fi

select_system_python() {
  if [[ -n "${PYTHON_BIN:-}" ]]; then
    printf '%s\n' "$PYTHON_BIN"
  elif command -v python3 >/dev/null 2>&1; then
    command -v python3
  elif command -v python >/dev/null 2>&1; then
    command -v python
  elif command -v py >/dev/null 2>&1; then
    printf '%s\n' py
  else
    echo "未找到 Python 3。请安装 Python 3.11+。" >&2
    exit 1
  fi
}

PYTHON_CMD="$(select_system_python)"
REQUIREMENTS="$ROOT_DIR/backend/requirements.txt"

if [[ ! -f "$REQUIREMENTS" ]]; then
  echo "缺少依赖文件: $REQUIREMENTS" >&2
  exit 1
fi

if [[ -e "$VENV_DIR" ]]; then
  echo "删除旧的后端虚拟环境: $VENV_DIR"
  rm -rf -- "$VENV_DIR"
fi

"$PYTHON_CMD" -m venv "$VENV_DIR"

if [[ -f "$VENV_DIR/bin/python" ]]; then
  VENV_PYTHON="$VENV_DIR/bin/python"
elif [[ -f "$VENV_DIR/Scripts/python.exe" ]]; then
  VENV_PYTHON="$VENV_DIR/Scripts/python.exe"
else
  echo "虚拟环境创建后未找到 Python 可执行文件。" >&2
  exit 1
fi

"$VENV_PYTHON" -m pip install --upgrade pip
"$VENV_PYTHON" -m pip install -r "$REQUIREMENTS"

if [[ "${INSTALL_PLAYWRIGHT_BROWSERS:-0}" == "1" ]]; then
  "$VENV_PYTHON" -m playwright install chromium
fi

echo "后端环境已重建: $VENV_DIR"
echo "如需安装 Playwright Chromium，请设置 INSTALL_PLAYWRIGHT_BROWSERS=1 后再次运行。"