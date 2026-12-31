#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

select_backend_python() {
  local candidate
  if [[ -n "${BACKEND_PYTHON:-}" ]]; then
    printf '%s\n' "$BACKEND_PYTHON"
    return 0
  fi

  for candidate in \
    "$ROOT_DIR/backend/.venv/bin/python" \
    "$ROOT_DIR/backend/.venv/Scripts/python.exe" \
    "$ROOT_DIR/.venv/bin/python" \
    "$ROOT_DIR/.venv/Scripts/python.exe"; do
    if [[ -f "$candidate" ]]; then
      printf '%s\n' "$candidate"
      return 0
    fi
  done

  if command -v python3 >/dev/null 2>&1; then
    command -v python3
  elif command -v python >/dev/null 2>&1; then
    command -v python
  else
    echo "未找到 Python。请先运行 ./rebuild_backend_env.sh，或安装 Python 3.11+。" >&2
    exit 1
  fi
}

PYTHON_BIN="$(select_backend_python)"
HOST="${BACKEND_HOST:-127.0.0.1}"
PORT="${BACKEND_PORT:-8000}"
RELOAD_ARGS=()
case "${BACKEND_RELOAD:-0}" in
  0|[fF][aA][lL][sS][eE]) ;;
  *)
    # Watch backend source only. The old default scanned the project root,
    # including backend/.venv and its many site-packages files.
    RELOAD_ARGS=(--reload --reload-dir "$ROOT_DIR/backend" --reload-exclude "backend/.venv" --reload-exclude ".venv")
    ;;
esac

echo "Nightshift backend: http://${HOST}:${PORT}"
echo "Python: ${PYTHON_BIN}"
if ((${#RELOAD_ARGS[@]})); then
  echo "Reload watch: ${ROOT_DIR}/backend"
fi
exec "$PYTHON_BIN" -m uvicorn backend.main:app "${RELOAD_ARGS[@]}" --host "$HOST" --port "$PORT"
