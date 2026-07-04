# connpass sync job 手動実行 / 定期実行メモ

> 対象:
> - `07` まで完了している
> - `ter-connpass-sync` job を手動で回したい
> - 定期実行を入れるかどうかを後で決めたい

## この手順でやること

- `ter-connpass-sync` の現在設定を確認する
- 必要なら job を再 deploy する
- 手動実行して ES 反映を確認する
- 必要なら Cloud Scheduler を追加する
- ただし運用は **手動のみ** でも成立するように残す

## 先に知っておくこと

- この job は `connpass -> Elasticsearch` の同期専用
- 書き込み先は `discovery_events_snapshot` と `discovery_sync_log`
- Discovery 画面と `/api/ops-sync-status` はこの job の結果を読む
- Cloud Scheduler は **任意**
- まずは手動実行が通る状態を基準にする

## 1. 現在の job 設定を確認する

```bash
gcloud run jobs describe ter-connpass-sync \
  --project="${PROJECT_ID}" \
  --region="${REGION}"
```

確認ポイント:

- image が想定 tag か
- `CONNPASS_API_KEY` と `ES_URL` または `ES_NODE` が入っているか
- `PAST_MONTHS` / `FUTURE_MONTHS` が想定値か

## 2. 必要なら job を再 deploy する

通常運用の標準値:

- `PAST_MONTHS=0`
- `FUTURE_MONTHS=2`

```bash
gcloud run jobs deploy ter-connpass-sync \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --image="${AR_BASE}/ter-connpass-sync:${IMAGE_TAG}" \
  --service-account="${JOB_SA}" \
  --memory=512Mi \
  --cpu=1 \
  --max-retries=1 \
  --parallelism=1 \
  --tasks=1 \
  --set-env-vars="PAST_MONTHS=0,FUTURE_MONTHS=2" \
  --set-secrets="CONNPASS_API_KEY=ter-connpass-api-key-${ENV}:latest,ES_URL=ter-es-url-${ENV}:latest" \
  --labels="app=tech-event-royale,env=${ENV},team=${TEAM_LABEL}"
```

バックフィルをやる場合:

- `PAST_MONTHS` を一時的に増やす
- 常用値へ戻す再 deploy も忘れない

## 3. 手動実行する

```bash
gcloud run jobs execute ter-connpass-sync \
  --project="${PROJECT_ID}" \
  --region="${REGION}"
```

実行一覧:

```bash
gcloud run jobs executions list \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --job=ter-connpass-sync
```

ログ確認:

```bash
gcloud logging read \
  'resource.type="cloud_run_job" AND resource.labels.job_name="ter-connpass-sync"' \
  --project="${PROJECT_ID}" \
  --limit=50
```

合格条件:

- execution が作成される
- `COMPLETE 1 / 1` になる
- エラー終了していない

## 4. アプリ側から同期結果を確認する

```bash
curl -sS "${WEB_URL}/api/ops-sync-status"
```

期待値:

- `status` が `success`
- `eventCount` が 0 より大きい
- `syncedAt` が直近時刻に更新される

Discovery 確認:

```bash
curl -sS "${WEB_URL}/api/discovery-events" | head
```

期待値:

- ES 由来のイベントが返る
- `index_not_found_exception` へ落ちていない

## 5. 手動のみ運用にする場合

この状態でも成立する。

- 初回投入時に 1 回手動実行する
- 必要なタイミングだけ手動で再同期する
- 障害切り分けが単純
- 不要な定期課金や誤更新を避けやすい

向いている場面:

- PoC
- デモ前だけ更新したい期間
- まだ同期頻度を決め切っていない段階

## 6. 定期実行を入れる場合

Cloud Scheduler は任意機能として扱う。

候補:

┌──────────────────────┬─────────────────────┬──────────────┬────────────────────┐
│ Scheduler 名         │ 対象 job            │ cron         │ 備考               │
├──────────────────────┼─────────────────────┼──────────────┼────────────────────┤
│ `ter-sync-scheduler` │ `ter-connpass-sync` │ `0 * * * *`  │ 毎時実行の初期案   │
└──────────────────────┴─────────────────────┴──────────────┴────────────────────┘

判断基準:

- 毎時の鮮度が必要なら入れる
- デモ前更新だけで足りるなら手動のままにする
- まず手動実行が安定してから追加する

### 6.1 事前に決める値

```bash
export SCHEDULER_NAME="ter-sync-scheduler"
export SCHEDULER_SA="scheduler-runner@${PROJECT_ID}.iam.gserviceaccount.com"
export SCHEDULER_SCHEDULE="0 * * * *"
export SCHEDULER_TIME_ZONE="Asia/Tokyo"
export RUN_JOB_URI="https://run.googleapis.com/v2/projects/${PROJECT_ID}/locations/${REGION}/jobs/ter-connpass-sync:run"
```

確認:

```bash
printf '%s\n' \
  "${SCHEDULER_NAME}" \
  "${SCHEDULER_SA}" \
  "${SCHEDULER_SCHEDULE}" \
  "${SCHEDULER_TIME_ZONE}" \
  "${RUN_JOB_URI}"
```

### 6.2 `scheduler-runner` に job 実行権限を付ける

`scheduler-runner` をまだ作っていない場合は、先に `docs/05-service-accounts-and-iam.md` の手順を実施する。

```bash
gcloud run jobs add-iam-policy-binding ter-connpass-sync \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --member="serviceAccount:${SCHEDULER_SA}" \
  --role="roles/run.invoker"
```

確認:

```bash
gcloud run jobs get-iam-policy ter-connpass-sync \
  --project="${PROJECT_ID}" \
  --region="${REGION}"
```

期待値:

- `serviceAccount:${SCHEDULER_SA}` が `roles/run.invoker` に入る

### 6.3 Cloud Scheduler job を作成する

Google APIs 宛てなので、OIDC ではなく OAuth を使う。

```bash
gcloud scheduler jobs create http "${SCHEDULER_NAME}" \
  --project="${PROJECT_ID}" \
  --location="${REGION}" \
  --schedule="${SCHEDULER_SCHEDULE}" \
  --time-zone="${SCHEDULER_TIME_ZONE}" \
  --uri="${RUN_JOB_URI}" \
  --http-method=POST \
  --headers="Content-Type=application/json" \
  --message-body='{}' \
  --oauth-service-account-email="${SCHEDULER_SA}" \
  --description="Run ter-connpass-sync on a schedule"
```

既存 job を更新する場合:

```bash
gcloud scheduler jobs update http "${SCHEDULER_NAME}" \
  --project="${PROJECT_ID}" \
  --location="${REGION}" \
  --schedule="${SCHEDULER_SCHEDULE}" \
  --time-zone="${SCHEDULER_TIME_ZONE}" \
  --uri="${RUN_JOB_URI}" \
  --http-method=POST \
  --update-headers="Content-Type=application/json" \
  --message-body='{}' \
  --oauth-service-account-email="${SCHEDULER_SA}" \
  --description="Run ter-connpass-sync on a schedule"
```

確認:

```bash
gcloud scheduler jobs describe "${SCHEDULER_NAME}" \
  --project="${PROJECT_ID}" \
  --location="${REGION}"
```

期待値:

- target URI が `.../jobs/ter-connpass-sync:run`
- auth が `scheduler-runner` の OAuth になっている
- cron と timezone が想定値になっている

### 6.4 定期実行を待たずに 1 回流す

```bash
gcloud scheduler jobs run "${SCHEDULER_NAME}" \
  --project="${PROJECT_ID}" \
  --location="${REGION}"
```

続けて確認:

```bash
gcloud run jobs executions list \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --job=ter-connpass-sync
```

```bash
curl -sS "${WEB_URL}/api/ops-sync-status"
```

Cloud Scheduler を入れるときの確認:

- `scheduler-runner` に job 実行権限がある
- 1 回目の定期実行ログを確認した
- `/api/ops-sync-status` の `syncedAt` が自動更新される

## 7. よくある見方

- `executions list` に失敗行があっても、最新実行が成功なら直近状態は回復している
- 二重実行しても、snapshot sync は upsert 前提なので致命傷にはなりにくい
- ただし不要な二重起動は避ける

## 8. 完了条件

- [ ] `ter-connpass-sync` の設定を確認した
- [ ] 手動実行で 1 回成功した
- [ ] `/api/ops-sync-status` で成功を確認した
- [ ] Discovery が ES データを返すことを確認した
- [ ] 定期実行を入れるかどうか判断した
