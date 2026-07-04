# Discovery のダミーデータ切り替え手順

## 目的

- `Connpass` 実データを画面収録にそのまま出さず、`Elasticsearch` の `demo snapshot` を使って `/discovery` `/chat` `/ops` を確認する

## 現在のローカル設定

- `apps/web/.env.local` は次の index を読む設定に切り替えてある
  - `DISCOVERY_EVENTS_INDEX=discovery_events_snapshot_demo`
  - `DISCOVERY_SYNC_LOG_INDEX=discovery_sync_log_demo`

## いま使う index

┌──────────────┬──────────────────────────────┐
│ 用途         │ index 名                     │
├──────────────┼──────────────────────────────┤
│ 実データ     │ discovery_events_snapshot    │
│ 実データログ │ discovery_sync_log           │
│ ダミーデータ │ discovery_events_snapshot_…  │
│ ダミーログ   │ discovery_sync_log_demo      │
└──────────────┴──────────────────────────────┘

## ローカル起動

```bash
cd /home/masato/Workspace/tech-event-royale/apps/web
npm run dev
```

- `.env.local` の設定により、追加の env 指定なしで `demo snapshot` を読む

## ダミーデータの再生成

```bash
cd /home/masato/Workspace/tech-event-royale/apps/web
npm run es:demo-snapshot
```

- 元データ: `discovery_events_snapshot`
- 生成先: `discovery_events_snapshot_demo`
- 同時に `discovery_sync_log_demo` も更新される

## GCP 側の切り替え

- 画面の `/discovery` `/chat` `/ops` で `demo snapshot` を読ませるだけなら、対象は `Cloud Run` の `ter-web` だけでよい
- `ter-web` の runtime env を変えると即反映される
- ただし、次回の `gcloud run deploy` や `Cloud Build trigger` 実行で env が上書きされる可能性がある

### 一時的に切り替える

```bash
rtk gcloud run services update ter-web \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --update-env-vars="DISCOVERY_EVENTS_INDEX=discovery_events_snapshot_demo,DISCOVERY_SYNC_LOG_INDEX=discovery_sync_log_demo"
```

- 既存の `PLANNER_URL` `INSIGHT_URL` `CONNECT_URL` `SKILLS_ROOT` `ES_NODE` には触らない
- 追加するのは `DISCOVERY_EVENTS_INDEX` と `DISCOVERY_SYNC_LOG_INDEX` だけ

### 反映確認

```bash
rtk gcloud run services describe ter-web \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --format="get(spec.template.spec.containers[0].env)"
```

- `DISCOVERY_EVENTS_INDEX=discovery_events_snapshot_demo`
- `DISCOVERY_SYNC_LOG_INDEX=discovery_sync_log_demo`

### 実データへ戻す

```bash
rtk gcloud run services update ter-web \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --update-env-vars="DISCOVERY_EVENTS_INDEX=discovery_events_snapshot,DISCOVERY_SYNC_LOG_INDEX=discovery_sync_log"
```

### env 自体を消す

```bash
rtk gcloud run services update ter-web \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --remove-env-vars="DISCOVERY_EVENTS_INDEX,DISCOVERY_SYNC_LOG_INDEX"
```

- `remove` を使うと、コード既定値の `discovery_events_snapshot` / `discovery_sync_log` に戻る

### deploy にも残す

- 手動 `services update` だけでは次回 deploy で消えることがある
- 恒久化したい場合は、`ter-web` の deploy コマンド側にも同じ env を入れる

┌──────────────┬─────────────────────────────────────┐
│ 反映先       │ ファイル                              │
├──────────────┼─────────────────────────────────────┤
│ 手動 deploy  │ `infra/cloud-run/deploy-commands…` │
│ Cloud Build  │ `infra/cloud-run/triggers/web.env` │
└──────────────┴─────────────────────────────────────┘

- 既存の `ter-web` 雛形は [infra/cloud-run/deploy-commands.md](/home/masato/Workspace/tech-event-royale/infra/cloud-run/deploy-commands.md:289) にある
- `_SET_ENV_VARS` に次の 2 つを足す
  - `DISCOVERY_EVENTS_INDEX=discovery_events_snapshot_demo`
  - `DISCOVERY_SYNC_LOG_INDEX=discovery_sync_log_demo`

## 実データへ戻す

- `apps/web/.env.local` の次の 2 行を削除するか、値を実 index に戻す

```dotenv
DISCOVERY_EVENTS_INDEX=discovery_events_snapshot
DISCOVERY_SYNC_LOG_INDEX=discovery_sync_log
```

- 反映後に `apps/web` を再起動する

## 画面収録前チェック

1. `npm run es:demo-snapshot` を実行する
2. `/discovery` でイベント名と主催名が架空表記になっていることを確認する
3. `/ops` で同期情報が表示されることを確認する
4. `/chat` でイベント参照時に `example.com/demo-events/...` が見えることを確認する

## 注意

- `accepted` `waiting` `limit` `started_at` `area` `tags_inferred` は元データ由来のまま残す
- 置換対象は `title` `organizer` `url` `catch_copy` `description_plain` `place` `address` `lat/lon` `event_id`
- `ter-web` 以外の service / job は、この手順だけでは `demo snapshot` を読まない
