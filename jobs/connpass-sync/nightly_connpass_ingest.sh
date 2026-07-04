#!/usr/bin/env bash
# nightly_connpass_ingest.sh — cron から呼ぶ定期バッチ（毎日実行）。
# connpass v2 API でイベント+参加者数を取得し、Elasticsearch の
# events / participant_history インデックスへ投入する。
#
# 設計: architecture.md §3.2.2 / poc/scripts/seed-es.sh 準拠
#
# データモデル（2フェーズ運用）:
#   1. 初期バックフィル（1回だけ・手動実行）:
#        --past-months 6 --future-months 2
#      過去6ヶ月分の過去イベント（確定した最終参加者数）を events に蓄積。
#      → predict-attendance の回帰データ（同シリーズ過去実績の点群）になる。
#      過去イベントは毎日叩いても値が不変なので、1回で十分。
#
#   2. 定期バッチ（毎日・cron）:
#        --past-months 0 --future-months 2  （= 当月〜未来2ヶ月）
#      申込み中の未来イベントの参加者数を日々取得 → participant_history に
#      日次スナップショットとして蓄積。イベント開催後は connpass API が
#      最終値しか返さないため、申込み期間中の推移は「今取るか永遠に失う」か。
#      この時系列データは将来の「申込みペース予測」の唯一のソース。
#
# cron 行（crontab -e で追記）:
#   30 2 * * * /path/to/repo/jobs/connpass-sync/nightly_connpass_ingest.sh >> /tmp/connpass-ingest.log 2>&1
#
# 初期バックフィル（初回1回だけ手動実行）:
#   PAST_MONTHS=6 bash /path/to/repo/jobs/connpass-sync/nightly_connpass_ingest.sh
#
# 前提環境変数:
#   CONNPASS_API_KEY  : connpass API v2 キー（必須）
#   ES_URL            : Elasticsearch URL（既定 http://localhost:9200、認証なし）
#   PAST_MONTHS       : 過何ヶ月分遡るか（既定 0=定期バッチ動作。初回バックフィルは 6）
#   FUTURE_MONTHS     : 未何ヶ月先まで取るか（既定 2）
#   KEYWORD           : カンマ区切りのキーワード（keyword_or で絞り込み・既定なし=全件）
#                       例: "AI,LLM,機械学習,ディープラーニング,生成AI"
#
# ログは実行ごとに /tmp/connpass-ingest-YYYYMMDD.log へ追記される。
# ※ fetch_connpass.py は標準ライブラリのみで完結し、connpass-skill に依存しない。

set -euo pipefail

# ----------------------------
# 設定
# ----------------------------
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"

ES_URL="${ES_URL:-http://localhost:9200}"
ES_API_KEY="${ES_API_KEY:-}"
FETCH_PY="${SCRIPT_DIR}/fetch_connpass.py"
ENV_FILE="${SCRIPT_DIR}/.env"

# 定期バッチ（既定）= 当月〜未来2ヶ月。初回バックフィルは PAST_MONTHS=6 で上書き。
PAST_MONTHS="${PAST_MONTHS:-0}"
FUTURE_MONTHS="${FUTURE_MONTHS:-2}"
KEYWORD="${KEYWORD:-}"

TODAY="$(date +%Y%m%d)"
LOG_FILE="/tmp/connpass-ingest-${TODAY}.log"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

log() { echo "[$(date '+%F %T%z')] $*" | tee -a "$LOG_FILE" >&2; }

# ----------------------------
# .env 読み込み（cron は ~/.zshrc を読まないため）
#   既に環境変数が設定されていればそれを優先（ローカル手動実行時）。
#   未設定の場合のみ poc/scripts/.env から抽出して export する。
#   CONNPASS_API_KEY など SECRET を含むため、ファイルは .gitignore 対象（非公開）。
# ----------------------------
load_env_file() {  # var_name
  local var_name="$1"
  # 行頭の VAR=... 形式のみ。前後の空白・クォート・末尾コメントを除去。
  # grep は該当なしで exit 1 を返すが set -e で落ちないよう || true で吸収。
  local value
  value="$(grep -E "^[[:space:]]*${var_name}=" "$ENV_FILE" 2>/dev/null \
            | tail -1 \
            | sed -E "s/^[[:space:]]*${var_name}=//; s/^[\"']//; s/[\"'][[:space:]]*$//; s/[[:space:]]*#.*$//" \
            || true)"
  if [[ -z "${!var_name:-}" && -n "$value" ]]; then
    export "$var_name=$value"
  fi
}

if [[ -f "$ENV_FILE" ]]; then
  load_env_file "CONNPASS_API_KEY"
  load_env_file "ES_URL"
  load_env_file "ES_API_KEY"
else
  log "WARN: $ENV_FILE が見つかりません。既存の環境変数を使用します（cron では未設定に注意）。"
fi

# ----------------------------
# 前提チェック
# ----------------------------
if [[ -z "${CONNPASS_API_KEY:-}" ]]; then
  log "ERROR: CONNPASS_API_KEY が未設定です。$ENV_FILE または環境変数で設定してください。"
  exit 2
fi
if [[ ! -f "$FETCH_PY" ]]; then
  log "ERROR: $FETCH_PY が見つかりません。"
  exit 2
fi
for cmd in python3 curl jq; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    log "ERROR: 必須コマンド $cmd が見つかりません。"
    exit 2
  fi
done

log "==> start  ES_URL=${ES_URL}  past_months=${PAST_MONTHS} future_months=${FUTURE_MONTHS} keyword='${KEYWORD:-（全件）}'"

CURL_ES_HEADERS=(-H 'Content-Type: application/json')
if [[ -n "${ES_API_KEY}" ]]; then
  CURL_ES_HEADERS+=(-H "Authorization: ApiKey ${ES_API_KEY}")
fi

# ----------------------------
# 1) connpass 取得 → NDJSON
#    定期バッチ(既定): 当月〜未来2ヶ月（未来イベントの申込み推移を日次蓄積）
#    初回バックフィル(PAST_MONTHS=6): 過去6ヶ月分も含め過去実績を events に取り込む
#    KEYWORD: 指定時は keyword_or で絞り込み（例: AI,LLM,機械学習）
# ----------------------------
NDJSON="${TMP_DIR}/bulk.ndjson"
KEYWORD_ARGS=()
[[ -n "$KEYWORD" ]] && KEYWORD_ARGS=(--keyword "$KEYWORD")
python3 "$FETCH_PY" --summary \
  --past-months "$PAST_MONTHS" --future-months "$FUTURE_MONTHS" \
  "${KEYWORD_ARGS[@]}" >"$NDJSON"
# --summary のメッセージは fetch_connpass.py が stderr に出す（tee で LOG_FILE へ）

# NDJSON は1レコード=2行。空 or 奇数行なら異常。
LINE_COUNT="$(wc -l < "$NDJSON")"
if [[ "$LINE_COUNT" -eq 0 ]]; then
  log "WARN: connpass からイベントを取得できませんでした（0件）。投入をスキップします。"
  exit 0
fi
if (( LINE_COUNT % 2 != 0 )); then
  log "ERROR: NDJSON の行数が奇数です(${LINE_COUNT}行)。フォーマット異常の可能性。"
  exit 1
fi
RECORD_COUNT=$(( LINE_COUNT / 2 ))
log "==> fetched  bulk_records=${RECORD_COUNT}"

# ----------------------------
# 2) インデックス未作成なら mapping を作成（初回自動セットアップ）
#    seed-es.sh と同一のスキーマ。captured_at/started_at を date 型にするため必須。
# ----------------------------
ensure_index() {  # name  mapping_json
  local name="$1" mapping="$2"
  if curl -sf "${CURL_ES_HEADERS[@]}" "${ES_URL}/${name}" >/dev/null 2>&1; then
    return 0
  fi
  log "==> create index: ${name}"
  curl -sf -X PUT "${ES_URL}/${name}" \
    "${CURL_ES_HEADERS[@]}" \
    --data-binary "$mapping" >/dev/null
}

ensure_index "events" '{
  "mappings": { "properties": {
    "event_id":    { "type": "integer" },
    "title":       { "type": "text" },
    "owner_group": { "type": "keyword" },
    "is_findy":    { "type": "boolean" },
    "started_at":  { "type": "date" },
    "place":       { "type": "text" },
    "prefecture":  { "type": "keyword" },
    "tags":        { "type": "keyword" },
    "accepted":    { "type": "integer" }
  }}
}'

ensure_index "participant_history" '{
  "mappings": { "properties": {
    "event_id":        { "type": "integer" },
    "captured_at":     { "type": "date" },
    "accepted":        { "type": "integer" },
    "waiting":         { "type": "integer" },
    "limit":           { "type": "integer" },
    "delta_from_last": { "type": "integer" }
  }}
}'

# 既存 index に対する追加入力。初回 create 済みでも mapping を進化させる。
curl -sf -X PUT "${ES_URL}/events/_mapping" \
  "${CURL_ES_HEADERS[@]}" \
  --data-binary '{"properties":{"prefecture":{"type":"keyword"}}}' >/dev/null

# ----------------------------
# 3) bulk 投入
# ----------------------------
RESULT="${TMP_DIR}/bulk_result.json"
HTTP_CODE="$(curl -s -o "$RESULT" -w '%{http_code}' \
  -X POST "${ES_URL}/_bulk" \
  "${CURL_ES_HEADERS[@]}" \
  -H 'Content-Type: application/x-ndjson' \
  --data-binary "@${NDJSON}")"

if [[ "$HTTP_CODE" != "200" ]]; then
  log "ERROR: bulk API が HTTP ${HTTP_CODE} を返しました。"
  cat "$RESULT" >&2
  exit 1
fi

ERRORS="$(jq -r '.errors // false' "$RESULT" 2>/dev/null || echo "parse-error")"
ITEMS="$(jq -r '.items | length' "$RESULT" 2>/dev/null || echo "?")"
FAILED="$(jq -r '[.items[] | select((.index.error // null) != null)] | length' "$RESULT" 2>/dev/null || echo "?")"

if [[ "$ERRORS" == "true" ]]; then
  log "WARN: bulk 投入にエラーあり items=${ITEMS} failed=${FAILED}"
  jq -c '[.items[] | select((.index.error // null) != null) | .index.error] | .[0:5]' "$RESULT" >&2 || true
  exit 1
fi

log "==> done  items=${ITEMS} errors=false"
