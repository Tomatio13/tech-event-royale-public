#!/usr/bin/env bash
# es-inspect.sh — Elasticsearch の events / participant_history を確認するユーティリティ。
#
# 使い方:
#   bash poc/scripts/es-inspect.sh                 # サマリ（デフォルト）
#   bash poc/scripts/es-inspect.sh indices         # インデックス一覧
#   bash poc/scripts/es-inspect.sh count           # ドキュメント件数
#   bash poc/scripts/es-inspect.sh events [N]      # 最新イベント N 件（既定10）
#   bash poc/scripts/es-inspect.sh findy           # Findy 主催イベント一覧
#   bash poc/scripts/es-inspect.sh history <id>    # 指定イベントの参加者数推移
#   bash poc/scripts/es-inspect.sh top [N]         # 参加者数トップ N（最新スナップショット）
#
# 前提環境変数:
#   ES_URL  : Elasticsearch URL（既定 http://localhost:9200、認証なし）

set -euo pipefail

ES_URL="${ES_URL:-http://localhost:9200}"
EVENTS_IDX="events"
HISTORY_IDX="participant_history"

# ----------------------------
# 前提チェック
# ----------------------------
for cmd in curl jq; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "ERROR: 必須コマンド $cmd が見つかりません。" >&2
    exit 2
  fi
done

# ES が応答するか（help は除く）
require_es() {
  if ! curl -sf "${ES_URL}/_cluster/health" >/dev/null 2>&1; then
    echo "ERROR: ${ES_URL} に接続できません。ES が起動しているか確認してください。" >&2
    exit 1
  fi
}

# ----------------------------
# サブコマンド実装
# ----------------------------
cmd_indices() {
  echo "==> インデックス一覧"
  curl -s "${ES_URL}/_cat/indices?v" \
    | grep -E "${EVENTS_IDX}|${HISTORY_IDX}|component_registry" \
    || echo "(該当インデックスなし。seed-es.sh / nightly_connpass_ingest.sh を実行してください)"
}

cmd_count() {
  echo "==> ドキュメント件数"
  printf "  %-22s " "${EVENTS_IDX}"
  curl -s "${ES_URL}/${EVENTS_IDX}/_count" | jq -r '.count // "N/A"'
  printf "  %-22s " "${HISTORY_IDX}"
  curl -s "${ES_URL}/${HISTORY_IDX}/_count" | jq -r '.count // "N/A"'
}

# events イベントの見出し1行（event_id / 日付 / accepted / title）
fmt_event_row() {
  jq -r '
    . as $e
    | "\($e._source.event_id // "?")\t\($e._source.started_at // "?")\t"
      + "accepted=\($e._source.accepted // 0)\t"
      + "is_findy=\($e._source.is_findy // false)\t"
      + "\($e._source.title // "(no title)")"
  '
}

cmd_events() {
  local n="${1:-10}"
  echo "==> 最新イベント（開催日順）上位 ${n} 件"
  curl -s "${ES_URL}/${EVENTS_IDX}/_search?pretty=false" \
    -H 'Content-Type: application/json' \
    -d "{\"size\":${n},\"sort\":[{\"started_at\":\"desc\"}],\"query\":{\"match_all\":{}}}" \
    | jq -c '.hits.hits[]' \
    | fmt_event_row \
    | column -t -s $'\t' \
    || echo "(データなし)"
}

cmd_findy() {
  echo "==> Findy 主催イベント（is_findy=true）"
  curl -s "${ES_URL}/${EVENTS_IDX}/_search?pretty=false" \
    -H 'Content-Type: application/json' \
    -d '{"size":50,"sort":[{"started_at":"desc"}],"query":{"term":{"is_findy":true}}}' \
    | jq -c '.hits.hits[]' \
    | fmt_event_row \
    | column -t -s $'\t' \
    || echo "(データなし)"
}

cmd_history() {
  local id="${1:-}"
  if [[ -z "$id" ]]; then
    echo "USAGE: $0 history <event_id>" >&2
    exit 2
  fi
  echo "==> イベント ${id} の参加者数推移（captured_at 昇順）"
  curl -s "${ES_URL}/${HISTORY_IDX}/_search?pretty=false" \
    -H 'Content-Type: application/json' \
    -d "{\"size\":200,\"sort\":[{\"captured_at\":\"asc\"}],\"query\":{\"term\":{\"event_id\":${id}}}}" \
    | jq -r '.hits.hits[]._source
        | "\(.captured_at)\taccepted=\(.accepted)\twaiting=\(.waiting)\tlimit=\(.limit)"' \
    | column -t -s $'\t' \
    || echo "(データなし)"

  # 最新スナップショットのタイトルも併記
  local title
  title="$(curl -s "${ES_URL}/${EVENTS_IDX}/_doc/${id}" \
    | jq -r '.source.title // "(タイトル不明)"' 2>/dev/null || echo "(タイトル不明)")"
  echo "  タイトル: ${title}"
}

cmd_top() {
  local n="${1:-10}"
  echo "==> 参加者数トップ ${n}（events.accepted 降順）"
  curl -s "${ES_URL}/${EVENTS_IDX}/_search?pretty=false" \
    -H 'Content-Type: application/json' \
    -d "{\"size\":${n},\"sort\":[{\"accepted\":\"desc\"}],\"query\":{\"match_all\":{}}}" \
    | jq -c '.hits.hits[]' \
    | fmt_event_row \
    | column -t -s $'\t' \
    || echo "(データなし)"
}

cmd_summary() {
  echo "========================================"
  echo " ES: ${ES_URL}"
  echo "========================================"
  cmd_indices
  echo
  cmd_count
  echo
  cmd_events 5
}

# ----------------------------
# ディスパッチ
# ----------------------------
sub="${1:-summary}"
case "$sub" in
  summary|-h|--help|help)
    # help/summary 以外は先に ES 到達性を確認
    [[ "$sub" == "help" || "$sub" == "-h" || "$sub" == "--help" ]] || require_es
    if [[ "$sub" == "help" || "$sub" == "-h" || "$sub" == "--help" ]]; then
      cat <<'USAGE'
es-inspect.sh — ES の events / participant_history を確認する

使い方:
  es-inspect.sh                 # サマリ（デフォルト）
  es-inspect.sh indices         # インデックス一覧
  es-inspect.sh count           # ドキュメント件数
  es-inspect.sh events [N]      # 最新イベント N 件（既定10）
  es-inspect.sh findy           # Findy 主催イベント一覧
  es-inspect.sh history <id>    # 指定イベントの参加者数推移
  es-inspect.sh top [N]         # 参加者数トップ N

環境変数:
  ES_URL  Elasticsearch URL（既定 http://localhost:9200）
USAGE
      exit 0
    fi
    cmd_summary
    ;;
  indices)  shift; require_es; cmd_indices ;;
  count)    shift; require_es; cmd_count ;;
  events)   shift; require_es; cmd_events "${1:-}" ;;
  findy)    shift; require_es; cmd_findy ;;
  history)  shift; require_es; cmd_history "${1:-}" ;;
  top)      shift; require_es; cmd_top "${1:-}" ;;
  *)
    echo "ERROR: 不明なサブコマンド '${sub}'。'$0 help' を参照。" >&2
    exit 2
    ;;
esac
