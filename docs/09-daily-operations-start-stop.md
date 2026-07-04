# 日々の運用: 開始 / 停止 / 再開 手順

> 対象:
> - `01` から `08` まで完了している
> - すでに deploy 済みの環境を日常運用したい
> - その日の公開開始 / 停止を簡単に回したい

## この手順でやること

- Cloud Run service の日常運用を整理する
- 定期同期の開始 / 停止を整理する
- 必要なときだけ手動同期する
- 公開停止が必要な場合の手順も残す

## 先に知っておくこと

- Cloud Run service は VM のような `起動/停止` はしない
- `min-instances=0` なら、アクセスがなければ自動で 0 まで縮む
- つまり通常運用では:
  - `開始` = Scheduler を有効にし、必要なら同期 job を 1 回流す
  - `停止` = Scheduler を止める
- `ter-web` だけが public
- `ter-planner` `ter-insight` `ter-connect` `ter-connpass-mcp` は private 呼び出し前提

## 1. 先に決める値

```bash
export PROJECT_ID="tech-event-royale-dev"
export REGION="asia-northeast1"
export WEB_URL="$(
  gcloud run services describe ter-web \
    --project="${PROJECT_ID}" \
    --region="${REGION}" \
    --format="value(status.url)"
)"
export SCHEDULER_NAME="ter-sync-scheduler"
```

確認:

```bash
printf '%s\n' \
  "${PROJECT_ID}" \
  "${REGION}" \
  "${WEB_URL}" \
  "${SCHEDULER_NAME}"
```

## 2. 通常の開始手順

朝や公開前にやる最小手順。

### 2.1 Scheduler を有効化する

```bash
gcloud scheduler jobs resume "${SCHEDULER_NAME}" \
  --project="${PROJECT_ID}" \
  --location="${REGION}"
```

### 2.2 最新データが必要なら sync job を 1 回流す

```bash
gcloud run jobs execute ter-connpass-sync \
  --project="${PROJECT_ID}" \
  --region="${REGION}"
```

### 2.3 反映を確認する

```bash
gcloud run jobs executions list \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --job=ter-connpass-sync
```

```bash
curl -sS "${WEB_URL}/api/ops-sync-status"
```

```bash
curl -sS "${WEB_URL}/api/ops-skill-flags"
```

期待値:

- 最新 execution が成功
- `ops-sync-status` が `success`
- `ops-skill-flags` で各 agent が `ok`

## 3. 通常の停止手順

その日の更新を止めたいだけなら、まずこれで十分。

### 3.1 Scheduler を停止する

```bash
gcloud scheduler jobs pause "${SCHEDULER_NAME}" \
  --project="${PROJECT_ID}" \
  --location="${REGION}"
```

### 3.2 停止確認

```bash
gcloud scheduler jobs describe "${SCHEDULER_NAME}" \
  --project="${PROJECT_ID}" \
  --location="${REGION}"
```

期待値:

- state が `PAUSED`

補足:

- これで定期同期は止まる
- Cloud Run service 自体は deploy されたままだが、`min-instances=0` なら無アクセス時は縮む

## 4. 手動のみ運用に切り替える場合

この運用も成立する。

- Scheduler は常に `PAUSED`
- 必要なタイミングだけ `ter-connpass-sync` を手動実行
- デモ前だけ最新化したい時に向いている

必要コマンド:

```bash
gcloud run jobs execute ter-connpass-sync \
  --project="${PROJECT_ID}" \
  --region="${REGION}"
```

詳細は [08-connpass-sync-job-operations.md](./08-connpass-sync-job-operations.md) を使う。

## 5. 外部公開も止めたい場合

通常の `停止` とは別枠。

- 単に同期を止めるだけなら `3` で十分
- UI 公開そのものを止めたい場合だけ実施する

### 5.1 `ter-web` の unauthenticated invoke を外す

```bash
gcloud run services remove-iam-policy-binding ter-web \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --member="allUsers" \
  --role="roles/run.invoker"
```

確認:

```bash
gcloud run services get-iam-policy ter-web \
  --project="${PROJECT_ID}" \
  --region="${REGION}"
```

期待値:

- `allUsers` が消えている

注意:

- これは強めの停止
- 再開時は IAM を戻す必要がある

## 6. 外部公開を再開する場合

### 6.1 `ter-web` を再公開する

```bash
gcloud run services add-iam-policy-binding ter-web \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --member="allUsers" \
  --role="roles/run.invoker"
```

### 6.2 Scheduler を再開する

```bash
gcloud scheduler jobs resume "${SCHEDULER_NAME}" \
  --project="${PROJECT_ID}" \
  --location="${REGION}"
```

### 6.3 必要なら sync job を 1 回流す

```bash
gcloud run jobs execute ter-connpass-sync \
  --project="${PROJECT_ID}" \
  --region="${REGION}"
```

## 7. 毎日の最低確認

朝:

- `gcloud scheduler jobs describe "${SCHEDULER_NAME}" --project="${PROJECT_ID}" --location="${REGION}"`
- `curl -sS "${WEB_URL}/api/ops-sync-status"`
- `curl -sS "${WEB_URL}/api/ops-skill-flags"`
- `/evolution` の管理操作は `ADMIN_API_TOKEN` を入れた状態でだけ確認する

夜:

- 定期実行を止めるなら `gcloud scheduler jobs pause ...`
- 公開停止までやるなら `ter-web` の `allUsers` binding を外す

## 8. よくある考え方

- Cloud Run service は通常 delete しない
- 日々の `停止` は Scheduler 停止で足りることが多い
- 公開停止まで必要な場合だけ IAM を閉じる
- `ter-planner` `ter-insight` `ter-connect` `ter-connpass-mcp` は private なので、通常は触らない

## 9. 完了条件

- [ ] 通常の開始手順が分かる
- [ ] 通常の停止手順が分かる
- [ ] 手動のみ運用へ切り替えられる
- [ ] 外部公開停止と再開の手順がある
