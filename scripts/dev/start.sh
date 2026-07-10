#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"

export CONNPASS_API_KEY="${CONNPASS_API_KEY:-}"

RUN_DIR="$ROOT_DIR/tmp/run"
LOG_DIR="$ROOT_DIR/tmp/logs"
mkdir -p "$RUN_DIR" "$LOG_DIR"

is_running() {
  local pid="$1"
  [[ -n "${pid:-}" ]] && kill -0 "$pid" 2>/dev/null
}

is_port_in_use() {
  local port="$1"
  if command -v ss >/dev/null 2>&1; then
    ss -ltn 2>/dev/null | grep -qE "[:.]${port}\b"
  elif command -v lsof >/dev/null 2>&1; then
    lsof -iTCP:"$port" -sTCP:LISTEN -P -n 2>/dev/null | grep -q .
  else
    return 1
  fi
}

nextjs_is_locked() {
  local dir="$1"
  local lock_file="$dir/.next/dev/lock"
  [[ -f "$lock_file" ]] || return 1
  local locked_pid
  if command -v jq >/dev/null 2>&1; then
    locked_pid="$(jq -r '.pid // empty' "$lock_file" 2>/dev/null || true)"
  else
    locked_pid="$(grep -oE '"pid"[[:space:]]*:[[:space:]]*[0-9]+' "$lock_file" 2>/dev/null | grep -oE '[0-9]+' || true)"
  fi
  [[ -n "$locked_pid" ]] && is_running "$locked_pid"
}

start_service() {
  local name="$1"; shift
  local dir="$1"; shift
  local port="$1"; shift

  local pid_file="$RUN_DIR/$name.pid"
  local log_file="$LOG_DIR/$name.log"

  if [[ -f "$pid_file" ]] && is_running "$(cat "$pid_file")"; then
    echo "[$name] 既に起動中 (PID $(cat "$pid_file"))"
    return 0
  fi

  if is_port_in_use "$port"; then
    echo "[$name] ポート $port 使用中のため起動中止" >&2
    echo "  | 別リポジトリや古いプロセスが同じポートを使っている可能性があります" >&2
    echo "  | 必要なら bash scripts/dev/stop.sh 実行後、競合プロセスを停止してから再実行してください" >&2
    return 1
  fi

  if nextjs_is_locked "$dir"; then
    echo "[$name] Next.js lock 検知のためスキップ"
    return 0
  fi

  echo "[$name] 起動中... (port $port)"
  : >"$log_file"
  (
    cd "$dir"
    case "$name" in
      insight|connect|planner|web)
        CHOKIDAR_USEPOLLING=1 \
        CHOKIDAR_INTERVAL="${CHOKIDAR_INTERVAL:-1000}" \
        WATCHPACK_POLLING=true \
        WATCHPACK_POLLING_INTERVAL="${WATCHPACK_POLLING_INTERVAL:-1000}" \
        PORT="$port" \
        setsid "$@" >>"$log_file" 2>&1 &
        ;;
      *)
        PORT="$port" setsid "$@" >>"$log_file" 2>&1 &
        ;;
    esac
    echo $! >"$pid_file"
  )

  local ok=0
  for _ in $(seq 1 20); do
    sleep 0.5
    if ! is_running "$(cat "$pid_file" 2>/dev/null)"; then
      break
    fi
    if grep -qiE "EADDRINUSE|already running|exited with code [1-9]|FATAL|TurbopackInternalError|OS file watch limit reached" "$log_file" 2>/dev/null; then
      break
    fi
    if is_port_in_use "$port"; then
      ok=1
      break
    fi
  done

  if [[ "$ok" -eq 1 ]]; then
    echo "[$name] 起動完了 (PID $(cat "$pid_file"))"
    return 0
  fi

  local pid
  pid="$(cat "$pid_file" 2>/dev/null || true)"
  if is_running "$pid"; then
    kill -TERM "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || true
    sleep 1
    kill -KILL "-$pid" 2>/dev/null || kill -KILL "$pid" 2>/dev/null || true
  fi
  rm -f "$pid_file"
  echo "[$name] 起動失敗" >&2
  tail -5 "$log_file" 2>/dev/null | sed 's/^/  | /' >&2
  return 1
}

failed=0
start_service "insight" "$ROOT_DIR/apps/insight" 4222 npm run dev || failed=$((failed + 1))
start_service "connect" "$ROOT_DIR/apps/connect" 4333 npm run dev || failed=$((failed + 1))
start_service "planner" "$ROOT_DIR/apps/planner" 4111 npm run dev || failed=$((failed + 1))
start_service "web" "$ROOT_DIR/apps/web" 3000 npm run dev -- --webpack --hostname 127.0.0.1 --port 3000 || failed=$((failed + 1))

echo ""
echo "insight : http://localhost:4222"
echo "connect : http://localhost:4333"
echo "planner : http://localhost:4111"
echo "web     : http://localhost:3000"
echo "logs    : tmp/logs/"

if [[ "$failed" -gt 0 ]]; then
  exit 1
fi
