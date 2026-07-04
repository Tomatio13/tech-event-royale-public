# iam roles

Cloud Run deploy と service 間呼び出しに必要な IAM を整理する。

## 方針

- まず最小権限で始める
- broad な `Editor` は使わない
- private service は invoker を明示付与する

## Service Account 一覧

┌──────────────────┬────────────────────────────┬────────────────────┐
│ SA 名            │ principal 例              │ 主用途             │
├──────────────────┼────────────────────────────┼────────────────────┤
│ `runtime-web`    │ `runtime-web@...`         │ `ter-web`          │
│ `runtime-planner`│ `runtime-planner@...`     │ `ter-planner`      │
│ `runtime-insight`│ `runtime-insight@...`     │ `ter-insight`      │
│ `runtime-connect`│ `runtime-connect@...`     │ `ter-connect`      │
│ `runtime-job`    │ `runtime-job@...`         │ `ter-connpass-sync`│
│ `build-deployer` │ `build-deployer@...`      │ Cloud Build deploy │
│ `scheduler-runner`│ `scheduler-runner@...`   │ Scheduler execute  │
└──────────────────┴────────────────────────────┴────────────────────┘

## Project レベルで付ける候補

┌───────────────────────────────┬────────────────────┬──────────────────────────┐
│ Role                          │ 対象 SA            │ 理由                     │
├───────────────────────────────┼────────────────────┼──────────────────────────┤
│ `roles/secretmanager.secretAccessor` │ runtime-*    │ secret 読み取り          │
│ `roles/logging.logWriter`     │ runtime-*          │ Cloud Logging 出力       │
│ `roles/monitoring.metricWriter`│ runtime-*         │ metrics 出力             │
│ `roles/run.admin`             │ build-deployer     │ deploy 更新              │
│ `roles/run.builder`           │ build-deployer     │ build 実行               │
│ `roles/iam.serviceAccountUser`│ build-deployer     │ runtime SA 利用          │
│ `roles/artifactregistry.writer`│ build-deployer    │ image push               │
│ `roles/cloudbuild.builds.editor`│ build-deployer   │ build 実行               │
│ `roles/logging.viewer`        │ build-deployer     │ build/deploy 確認        │
│ `roles/run.invoker`           │ scheduler-runner   │ job 実行 API 呼出し      │
└───────────────────────────────┴────────────────────┴──────────────────────────┘

## Service ごとの追加権限

### `runtime-web`

- [ ] `roles/secretmanager.secretAccessor`
- [ ] `roles/logging.logWriter`
- [ ] `roles/monitoring.metricWriter`

### `runtime-planner`

- [ ] `roles/secretmanager.secretAccessor`
- [ ] `roles/logging.logWriter`
- [ ] `roles/monitoring.metricWriter`
- [ ] `roles/run.invoker`
  - 理由: `ter-insight` `ter-connect` の private endpoint を呼ぶため

### `runtime-insight`

- [ ] `roles/secretmanager.secretAccessor`
- [ ] `roles/logging.logWriter`
- [ ] `roles/monitoring.metricWriter`
- [ ] `roles/run.invoker`
  - 理由: private `ter-es-mcp` 呼び出し

### `runtime-connect`

- [ ] `roles/secretmanager.secretAccessor`
- [ ] `roles/logging.logWriter`
- [ ] `roles/monitoring.metricWriter`
- [ ] `roles/run.invoker`
  - 理由: private `ter-connpass-mcp` 呼び出し

### `runtime-job`

- [ ] `roles/secretmanager.secretAccessor`
- [ ] `roles/logging.logWriter`
- [ ] `roles/monitoring.metricWriter`

### `build-deployer`

- [ ] `roles/run.admin`
- [ ] `roles/run.builder`
- [ ] `roles/iam.serviceAccountUser`
- [ ] `roles/artifactregistry.writer`
- [ ] `roles/cloudbuild.builds.editor`
- [ ] `roles/logging.viewer`

### `scheduler-runner`

- [ ] `roles/run.invoker`
  - 理由: `ter-connpass-sync` 実行

## Service 間 invoker 設定

┌────────────────────┬──────────────────────┬────────────────────────┐
│ 呼び出し元         │ 呼び出し先           │ 付与する role          │
├────────────────────┼──────────────────────┼────────────────────────┤
│ `runtime-planner`  │ `ter-insight`        │ `roles/run.invoker`    │
│ `runtime-planner`  │ `ter-connect`        │ `roles/run.invoker`    │
│ `runtime-insight`  │ `ter-es-mcp`         │ `roles/run.invoker`    │
│ `runtime-connect`  │ `ter-connpass-mcp`   │ `roles/run.invoker`    │
│ `scheduler-runner` │ `ter-connpass-sync`  │ `roles/run.invoker`    │
└────────────────────┴──────────────────────┴────────────────────────┘

## gcloud 雛形

### Service Account 作成

```bash
rtk gcloud iam service-accounts create runtime-web \
  --display-name="Tech Event Royale web runtime"
```

```bash
rtk gcloud iam service-accounts create runtime-planner \
  --display-name="Tech Event Royale planner runtime"
```

```bash
rtk gcloud iam service-accounts create runtime-insight \
  --display-name="Tech Event Royale insight runtime"
```

```bash
rtk gcloud iam service-accounts create runtime-connect \
  --display-name="Tech Event Royale connect runtime"
```

```bash
rtk gcloud iam service-accounts create runtime-job \
  --display-name="Tech Event Royale job runtime"
```

```bash
rtk gcloud iam service-accounts create build-deployer \
  --display-name="Tech Event Royale build deployer"
```

```bash
rtk gcloud iam service-accounts create scheduler-runner \
  --display-name="Tech Event Royale scheduler runner"
```

### Project role 付与

```bash
rtk gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
  --member="serviceAccount:runtime-web@${PROJECT_ID}.iam.gserviceaccount.com" \
  --role="roles/secretmanager.secretAccessor"
```

```bash
rtk gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
  --member="serviceAccount:build-deployer@${PROJECT_ID}.iam.gserviceaccount.com" \
  --role="roles/run.admin"
```

### Service invoker 付与

```bash
rtk gcloud run services add-iam-policy-binding ter-insight \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --member="serviceAccount:runtime-planner@${PROJECT_ID}.iam.gserviceaccount.com" \
  --role="roles/run.invoker"
```

```bash
rtk gcloud run services add-iam-policy-binding ter-connect \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --member="serviceAccount:runtime-planner@${PROJECT_ID}.iam.gserviceaccount.com" \
  --role="roles/run.invoker"
```

```bash
rtk gcloud run services add-iam-policy-binding ter-es-mcp \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --member="serviceAccount:runtime-insight@${PROJECT_ID}.iam.gserviceaccount.com" \
  --role="roles/run.invoker"
```

```bash
rtk gcloud run services add-iam-policy-binding ter-connpass-mcp \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --member="serviceAccount:runtime-connect@${PROJECT_ID}.iam.gserviceaccount.com" \
  --role="roles/run.invoker"
```

## 最終チェック

- [ ] runtime SA を service ごとに分離した
- [ ] build SA と runtime SA を分離した
- [ ] private service の invoker を public にしていない
- [ ] secret accessor を必要 SA だけに付けた
