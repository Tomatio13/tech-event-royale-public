#!/usr/bin/env bash

set -euo pipefail

API_URL="${API_URL:-http://localhost:3000/api/chat}"
#PROMPT="${PROMPT:-2026年7月の東京都のイベントの重なりを20件検出して。Skillは、detect-conflictを使って}"

PROMPT="${PROMPT:-2026年7月の東京都のイベントの重なりを Skill で検出して。skill tool で detect-conflict を読み、mastra_workspace_execute_command で python3 skills/detect-conflict/scripts/detect.py --ym 202607 --prefecture tokyo --max-pairs 20 --json を実行して。}"
if ! command -v jq >/dev/null 2>&1; then
  echo "ERROR: jq が必要です。" >&2
  exit 2
fi

jq -n --arg content "$PROMPT" \
  '{messages:[{role:"user",content:$content}]}' \
| curl -N -s "$API_URL" \
    -H 'Content-Type: application/json' \
    --data-binary @-
