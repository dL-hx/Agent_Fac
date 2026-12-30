#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

bash "$ROOT_DIR/rebuild_backend_env.sh"

if ! command -v npm >/dev/null 2>&1; then
  echo "未找到 npm。请安装 Node.js 18+ 后重试。" >&2
  exit 1
fi

if [[ ! -f "$ROOT_DIR/frontend/package-lock.json" ]]; then
  echo "缺少 frontend/package-lock.json，无法执行 npm ci。" >&2
  exit 1
fi

npm --prefix "$ROOT_DIR/frontend" ci

echo "前后端依赖已重建。"