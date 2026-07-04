#!/usr/bin/env bash
set -uo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"

RUN_DIR="$ROOT_DIR/tmp/run"

PROJECT_DIRS=(
  "$ROOT_DIR/apps/insight"
  "$ROOT_DIR/apps/connect"
  "$ROOT_DIR/apps/planner"
  "$ROOT_DIR/apps/web"
)
SERVICES=("insight" "connect" "planner" "web")

is_running() {
  local pid="$1"
  [[ -n "${pid:-}" ]] && kill -0 "$pid" 2>/dev/null
}

terminate_pid() {
  local pid="$1"
  if ! is_running "$pid"; then
    return 0
  fi
  kill -TERM "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || true
  for _ in $(seq 1 30); do
    is_running "$pid" || return 0
    sleep 0.1
  done
  kill -KILL "-$pid" 2>/dev/null || kill -KILL "$pid" 2>/dev/null || true
  sleep 0.5
}

collect_tree_descendants() {
  local root="$1"
  local result=""
  local queue=("$root")
  while [[ ${#queue[@]} -gt 0 ]]; do
    local cur="${queue[0]}"
    queue=("${queue[@]:1}")
    local children
    children="$(pgrep -P "$cur" 2>/dev/null || true)"
    for c in $children; do
      result="$result $c"
      queue+=("$c")
    done
  done
  echo "$result"
}

stop_pidfile_managed() {
  for name in "${SERVICES[@]}"; do
    local pid_file="$RUN_DIR/$name.pid"
    [[ -f "$pid_file" ]] || continue
    local pid
    pid="$(cat "$pid_file")"
    echo "[$name] 停止中..."
    terminate_pid "$pid"
    rm -f "$pid_file"
  done
}

stop_orphan_processes() {
  local all_pids=""
  for dir in "${PROJECT_DIRS[@]}"; do
    local pids
    pids="$(pgrep -f "$dir" 2>/dev/null | grep -v -x "$$" || true)"
    [[ -n "$pids" ]] && all_pids="$all_pids $pids"
  done

  local unique_pids
  unique_pids="$(printf '%s\n' $all_pids | sed '/^$/d' | sort -u)"
  [[ -n "$unique_pids" ]] || return 0

  for pid in $unique_pids; do
    if is_running "$pid"; then
      local descendants
      descendants="$(collect_tree_descendants "$pid")"
      for dpid in $(printf '%s\n' $descendants | sed '/^$/d' | sort -rn); do
        terminate_pid "$dpid"
      done
      terminate_pid "$pid"
    fi
  done
}

cleanup_next_locks() {
  local lock_file="$ROOT_DIR/apps/web/.next/dev/lock"
  [[ -f "$lock_file" ]] || return 0
  local locked_pid
  if command -v jq >/dev/null 2>&1; then
    locked_pid="$(jq -r '.pid // empty' "$lock_file" 2>/dev/null || true)"
  else
    locked_pid="$(grep -oE '"pid"[[:space:]]*:[[:space:]]*[0-9]+' "$lock_file" 2>/dev/null | grep -oE '[0-9]+' | tail -1 || true)"
  fi
  if [[ -z "$locked_pid" ]] || ! is_running "$locked_pid"; then
    rm -f "$lock_file"
  fi
}

echo "=== stop ==="
stop_pidfile_managed
stop_orphan_processes
cleanup_next_locks
echo "done"
