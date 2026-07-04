#!/usr/bin/env bash
# seed-es.sh — ローカル PoC 用 ES サンプルデータ投入
# architecture.md §3.2.2 のインデックス設計に準拠（KNN/Vec は PoC では省略）
#
# 使い方:
#   bash poc/scripts/seed-es.sh            # 投入
#   bash poc/scripts/seed-es.sh --reset    # インデックス削除してから投入
#
# 前提: ES が http://localhost:9200 で起動中・認証なし

set -euo pipefail

ES="${ES_URL:-http://localhost:9200}"

# ----------------------------
# オプション処理
# ----------------------------
RESET=0
[[ "${1:-}" == "--reset" ]] && RESET=1

# ----------------------------
# ヘルパー
# ----------------------------
es() { # method path file
  local method="$1" path="$2" file="$3"
  curl -s -X "$method" "${ES}${path}" \
    -H 'Content-Type: application/json' \
    --data-binary "@${file}" | jq -c . 2>/dev/null || true
}

echo "==> ES: ${ES}  RESET=${RESET}"

# ----------------------------
# リセット
# ----------------------------
if [[ "$RESET" -eq 1 ]]; then
  echo "==> インデックス削除"
  curl -s -X DELETE "${ES}/events,participant_history,component_registry" | jq -c . 2>/dev/null || true
  echo
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# ============================================================
# 1) events（イベントマスタ）
# ============================================================
echo "==> [1/3] events インデックス作成"
cat > "$TMP/events_mapping.json" <<'JSON'
{
  "mappings": {
    "properties": {
      "event_id":    { "type": "integer" },
      "title":       { "type": "text", "analyzer": "kuromoji" },
      "owner_group": { "type": "keyword" },
      "is_findy":    { "type": "boolean" },
      "started_at":  { "type": "date" },
      "place":       { "type": "text" },
      "prefecture":  { "type": "keyword" },
      "tags":        { "type": "keyword" },
      "accepted":    { "type": "integer" }
    }
  },
  "settings": {
    "analysis": {
      "analyzer": {
        "kuromoji": { "type": "custom", "tokenizer": "kuromoji_tokenizer" }
      }
    }
  }
}
JSON
# kuromoji プラグイン未導入でも mapping 作成は成功するように、
# 作成失敗時はプレーンな設定で再試行
if ! curl -sf -X PUT "${ES}/events" -H 'Content-Type: application/json' \
       --data-binary "@$TMP/events_mapping.json" >/dev/null 2>&1; then
  echo "    (kuromoji 未導入の可能性。プレーン設定で再試行)"
  cat > "$TMP/events_plain.json" <<'JSON'
{
  "mappings": {
    "properties": {
      "event_id":    { "type": "integer" },
      "title":       { "type": "text" },
      "owner_group": { "type": "keyword" },
      "is_findy":    { "type": "boolean" },
      "started_at":  { "type": "date" },
      "place":       { "type": "text" },
      "prefecture":  { "type": "keyword" },
      "tags":        { "type": "keyword" },
      "accepted":    { "type": "integer" }
    }
  }
}
JSON
  curl -s -X PUT "${ES}/events" -H 'Content-Type: application/json' \
    --data-binary "@$TMP/events_plain.json" | jq -c . 2>/dev/null || true
fi
echo

# bulk 投入
echo "==> [1/3] events サンプルデータ bulk 投入"
cat > "$TMP/events_bulk.ndjson" <<'NDJSON'
{"index":{"_index":"events","_id":"1"}}
{"event_id":1,"title":"デベロッパーズサミット 2026 Summer","owner_group":"shoeisha","is_findy":false,"started_at":"2026-07-16T10:00:00+09:00","place":"JPタワー Hall","prefecture":"tokyo","tags":["AI","クラウド","DevOps"],"accepted":850}
{"index":{"_index":"events","_id":"2"}}
{"event_id":2,"title":"CEDEC 2026","owner_group":"cesa","is_findy":false,"started_at":"2026-07-22T10:00:00+09:00","place":"パシフィコ横浜","prefecture":"kanagawa","tags":["ゲーム","CG","AI"],"accepted":3200}
{"index":{"_index":"events","_id":"3"}}
{"event_id":3,"title":"Findy Tech Night #42","owner_group":"findy","is_findy":true,"started_at":"2026-07-30T19:00:00+09:00","place":"オンライン","prefecture":"online","tags":["AI","採用","エンジニア"],"accepted":180}
{"index":{"_index":"events","_id":"4"}}
{"event_id":4,"title":"DevOps × AI Agent Hackathon","owner_group":"findy","is_findy":true,"started_at":"2026-08-19T13:00:00+09:00","place":"六本木","prefecture":"tokyo","tags":["DevOps","AI","Agent"],"accepted":120}
{"index":{"_index":"events","_id":"5"}}
{"event_id":5,"title":"LLM 基盤勉強会","owner_group":"techblog","is_findy":false,"started_at":"2026-08-05T19:30:00+09:00","place":"渋谷","prefecture":"tokyo","tags":["AI","LLM","インフラ"],"accepted":95}
NDJSON
curl -s -X POST "${ES}/_bulk?refresh" \
  -H 'Content-Type: application/x-ndjson' \
  --data-binary "@$TMP/events_bulk.ndjson" | jq -c '{errors, items: (.items|length)}' 2>/dev/null || true
echo

# ============================================================
# 2) participant_history（時系列）
# ============================================================
echo "==> [2/3] participant_history インデックス作成"
cat > "$TMP/ph_mapping.json" <<'JSON'
{
  "mappings": {
    "properties": {
      "event_id":          { "type": "integer" },
      "captured_at":       { "type": "date" },
      "accepted":          { "type": "integer" },
      "waiting":           { "type": "integer" },
      "limit":             { "type": "integer" },
      "delta_from_last":   { "type": "integer" }
    }
  }
}
JSON
es PUT /participant_history "$TMP/ph_mapping.json"
echo

echo "==> [2/3] participant_history サンプル（イベント1の推移）"
cat > "$TMP/ph_bulk.ndjson" <<'NDJSON'
{"index":{"_index":"participant_history"}}
{"event_id":1,"captured_at":"2026-06-17T14:30:00+09:00","accepted":835,"waiting":10,"limit":1000,"delta_from_last":0}
{"index":{"_index":"participant_history"}}
{"event_id":1,"captured_at":"2026-06-20T14:30:00+09:00","accepted":842,"waiting":11,"limit":1000,"delta_from_last":7}
{"index":{"_index":"participant_history"}}
{"event_id":1,"captured_at":"2026-07-01T14:30:00+09:00","accepted":850,"waiting":12,"limit":1000,"delta_from_last":8}
{"index":{"_index":"participant_history"}}
{"event_id":2,"captured_at":"2026-06-17T14:30:00+09:00","accepted":2800,"waiting":50,"limit":3500,"delta_from_last":0}
{"index":{"_index":"participant_history"}}
{"event_id":2,"captured_at":"2026-07-01T14:30:00+09:00","accepted":3200,"waiting":80,"limit":3500,"delta_from_last":400}
NDJSON
curl -s -X POST "${ES}/_bulk?refresh" \
  -H 'Content-Type: application/x-ndjson' \
  --data-binary "@$TMP/ph_bulk.ndjson" | jq -c '{errors, items: (.items|length)}' 2>/dev/null || true
echo

# ============================================================
# 3) component_registry（Generative UI 用）
# ============================================================
echo "==> [3/3] component_registry インデックス作成"
cat > "$TMP/cr_mapping.json" <<'JSON'
{
  "mappings": {
    "properties": {
      "component_id": { "type": "keyword" },
      "name":         { "type": "text" },
      "description":  { "type": "text" },
      "category":     { "type": "keyword" },
      "tags":         { "type": "keyword" }
    }
  }
}
JSON
es PUT /component_registry "$TMP/cr_mapping.json"
echo

echo "==> [3/3] component_registry サンプル"
cat > "$TMP/cr_bulk.ndjson" <<'NDJSON'
{"index":{"_index":"component_registry","_id":"ranking-table"}}
{"component_id":"ranking-table","name":"参加者数ランキング表","description":"参加者数トップNを表で表示","category":"table","tags":["ランキング","表","比較"]}
{"index":{"_index":"component_registry","_id":"battle-view"}}
{"component_id":"battle-view","name":"バトル画面","description":"Findy vs ビッグイベントの参加者数対抗戦","category":"comparison","tags":["比較","バトル","Findy"]}
{"index":{"_index":"component_registry","_id":"heatmap-timeline"}}
{"component_id":"heatmap-timeline","name":"ヒートマップ（時系列）","description":"参加者数推移を色の濃淡で表現。複数イベント横断比較","category":"visualization","tags":["時系列","比較","視覚的","トレンド"]}
{"index":{"_index":"component_registry","_id":"prediction-chart"}}
{"component_id":"prediction-chart","name":"予測チャート","description":"AI予測参加者数グラフ。Findy系イベントの欠損補完","category":"visualization","tags":["予測","AI","グラフ"]}
NDJSON
curl -s -X POST "${ES}/_bulk?refresh" \
  -H 'Content-Type: application/x-ndjson' \
  --data-binary "@$TMP/cr_bulk.ndjson" | jq -c '{errors, items: (.items|length)}' 2>/dev/null || true
echo

# ============================================================
# 確認
# ============================================================
echo "==> 投入結果"
curl -s "${ES}/_cat/indices?v" | grep -E "events|participant_history|component_registry"
echo
echo "✅ done. 確認: curl -s '${ES}/events/_count' | jq"
