#!/usr/bin/env bash
# event-day-plan Skill のチャット経由動作確認（test-detect-conflict-chat.sh と対称）。
#
# 使い方:
#   ./scripts/test-event-day-plan-chat.sh
#   PROMPT="来週の大阪のイベントを天気と地図で" API_URL=http://localhost:3000/api/chat ./scripts/test-event-day-plan-chat.sh
#
# 前提: apps/web が起動済みで、OPENWEATHER_API_KEY がサーバ環境変数に設定済みであること。
# 未設定の場合は event-day-plan 経路がスキップされ Planner 通常応答へフォールバックする。

set -euo pipefail

API_URL="${API_URL:-http://localhost:3000/api/chat}"
PROMPT="${PROMPT:-来月の東京のイベントを天気と一緒に地図で見せて}"

if ! command -v jq >/dev/null 2>&1; then
  echo "ERROR: jq が必要です。" >&2
  exit 2
fi

jq -n --arg content "$PROMPT" \
  '{messages:[{role:"user",content:$content}]}' \
| curl -N -s "$API_URL" \
    -H 'Content-Type: application/json' \
    --data-binary @-
