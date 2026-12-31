#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

BACKEND_PORT="${BACKEND_PORT:-8000}"
FRONTEND_PORT="${FRONTEND_PORT:-5173}"

usage() {
  cat <<'EOF'
用法: ./stop_all.sh [all|backend|frontend]

通过 BACKEND_PORT 和 FRONTEND_PORT 查找监听进程，默认端口分别为 8000 和 5173。
EOF
}

list_listening_pids() {
  local port="$1"

  if command -v lsof >/dev/null 2>&1; then
    lsof -nP -t -iTCP:"$port" -sTCP:LISTEN 2>/dev/null || true
    return 0
  fi

  if command -v fuser >/dev/null 2>&1; then
    fuser -n tcp "$port" 2>/dev/null \
      | sed -E "s#^${port}/tcp:[[:space:]]*##" \
      | tr -s '[:space:]' '\n' \
      | sed -nE '/^[0-9]+$/p' \
      || true
    return 0
  fi

  if command -v ss >/dev/null 2>&1; then
    ss -ltnp 2>/dev/null \
      | awk -v port="$port" '$4 ~ (":" port "$") { print }' \
      | grep -oE 'pid=[0-9]+' \
      | cut -d= -f2 \
      || true
    return 0
  fi

  if command -v netstat >/dev/null 2>&1; then
    {
      if is_windows_shell; then
        netstat -ano -p tcp 2>/dev/null
      else
        netstat -lntp 2>/dev/null
      fi
    } \
      | awk -v port="$port" '{ found = 0; for (i = 1; i <= NF; i++) if ($i ~ (":" port "$")) found = 1; if (found && $0 ~ /LISTEN/) print $NF }' \
      | sed -nE 's#^([0-9]+)(/.*)?$#\1#p' \
      || true
    return 0
  fi

  echo "错误：需要 lsof、fuser、ss 或 netstat 才能按端口查找进程。" >&2
  return 1
}

is_windows_shell() {
  case "${MSYSTEM:-}:${OSTYPE:-}" in
    MINGW*|MSYS*|CYGWIN*|*:msys*|*:cygwin*) return 0 ;;
    *) return 1 ;;
  esac
}

terminate_pid() {
  local pid="$1"
  if is_windows_shell && command -v taskkill.exe >/dev/null 2>&1; then
    MSYS_NO_PATHCONV=1 taskkill.exe /PID "$pid" /T >/dev/null 2>&1 || true
  else
    kill -TERM "$pid" 2>/dev/null || true
  fi
}

force_terminate_pid() {
  local pid="$1"
  if is_windows_shell && command -v taskkill.exe >/dev/null 2>&1; then
    MSYS_NO_PATHCONV=1 taskkill.exe /F /PID "$pid" /T >/dev/null 2>&1 || true
  else
    kill -KILL "$pid" 2>/dev/null || true
  fi
}

pid_is_alive() {
  local pid="$1"
  if is_windows_shell && command -v tasklist.exe >/dev/null 2>&1; then
    MSYS_NO_PATHCONV=1 tasklist.exe /FI "PID eq $pid" /NH 2>/dev/null \
      | grep -Eq "[[:space:]]${pid}[[:space:]]" \
      && return 0
    return 1
  fi
  kill -0 "$pid" 2>/dev/null
}

stop_service() {
  local name="$1"
  local port="$2"
  local pid
  local -a pids=()
  local -a remaining=()

  while IFS= read -r pid; do
    [[ "$pid" =~ ^[0-9]+$ ]] || continue
    [[ "$pid" == "$$" ]] && continue
    pids+=("$pid")
  done < <(list_listening_pids "$port" | sort -n -u)

  if ((${#pids[@]} == 0)); then
    printf '%s 未运行（端口 %s）\n' "$name" "$port"
    return 0
  fi

  printf '正在停止 %s（端口 %s，PID %s）...\n' "$name" "$port" "${pids[*]}"
  for pid in "${pids[@]}"; do
    terminate_pid "$pid"
  done

  for _ in {1..20}; do
    remaining=()
    for pid in "${pids[@]}"; do
      pid_is_alive "$pid" && remaining+=("$pid")
    done
    if ((${#remaining[@]} == 0)); then
      printf '%s 已停止。\n' "$name"
      return 0
    fi
    sleep 0.5
  done

  for pid in "${remaining[@]}"; do
    printf '进程 %s 未响应，发送强制终止信号。\n' "$pid" >&2
    force_terminate_pid "$pid"
  done
  printf '%s 已停止。\n' "$name"
}

if ! command -v lsof >/dev/null 2>&1 \
  && ! command -v fuser >/dev/null 2>&1 \
  && ! command -v ss >/dev/null 2>&1 \
  && ! command -v netstat >/dev/null 2>&1; then
  echo "错误：需要 lsof、fuser、ss 或 netstat 才能按端口查找进程。" >&2
  exit 1
fi

target="${1:-all}"
case "$target" in
  all)
    stop_service "后端" "$BACKEND_PORT"
    stop_service "前端" "$FRONTEND_PORT"
    ;;
  backend)
    stop_service "后端" "$BACKEND_PORT"
    ;;
  frontend)
    stop_service "前端" "$FRONTEND_PORT"
    ;;
  -h|--help)
    usage
    ;;
  *)
    usage >&2
    exit 2
    ;;
esac
