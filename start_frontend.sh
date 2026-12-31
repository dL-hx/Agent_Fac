#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

if ! command -v npm >/dev/null 2>&1; then
  echo "未找到 npm。请安装 Node.js 18+ 后重试。" >&2
  exit 1
fi

HOST="${FRONTEND_HOST:-127.0.0.1}"
PORT="${FRONTEND_PORT:-5173}"

echo "Nightshift frontend: http://${HOST}:${PORT}"
exec npm --prefix "$ROOT_DIR/frontend" run dev -- --host "$HOST" --port "$PORT" --strictPort
