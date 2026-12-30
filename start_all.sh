#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

BACKEND_PID=""
FRONTEND_PID=""

cleanup() {
  local status=$?
  trap - EXIT INT TERM
  for pid in "$BACKEND_PID" "$FRONTEND_PID"; do
    if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
      kill "$pid" 2>/dev/null || true
    fi
  done
  wait 2>/dev/null || true
  exit "$status"
}
trap cleanup EXIT INT TERM

bash "$ROOT_DIR/start_backend.sh" &
BACKEND_PID=$!
bash "$ROOT_DIR/start_frontend.sh" &
FRONTEND_PID=$!

echo "前后端已启动，按 Ctrl+C 可同时停止。"
echo "后端: http://${BACKEND_HOST:-127.0.0.1}:${BACKEND_PORT:-8000}"
echo "前端: http://${FRONTEND_HOST:-127.0.0.1}:${FRONTEND_PORT:-5173}"

while kill -0 "$BACKEND_PID" 2>/dev/null && kill -0 "$FRONTEND_PID" 2>/dev/null; do
  sleep 1
done