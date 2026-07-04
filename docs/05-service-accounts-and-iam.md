# Service Account と IAM 設定手順

> 対象:
> - `01` から `04` までが完了している
> - Cloud Run 用の Service Account を CLI で作りたい
> - Secret Manager や Cloud Run で使う最小権限を付けたい

## この手順でやること

- runtime 用 Service Account を作る
- build 用 Service Account を作る
- scheduler 用 Service Account を作る
- project レベルの IAM を付ける
- 作成後に必ず確認する

## 先に知っておくと楽なこと

- `Service Account`
  - アプリやジョブが GCP を使うための「機械用ユーザー」
- 役割を分ける理由
  - `web` と `job` と `build` を同じ権限にしないため
- 今回の方針
  - 1 service / 1 job / 1 build に近い単位で分ける

## 1. 今回作る Service Account 一覧

- `runtime-web`
- `runtime-planner`
- `runtime-insight`
- `runtime-connect`
- `runtime-job`
- `build-deployer`
- `scheduler-runner`

## 2. 先に決める値

```bash
export PROJECT_ID="tech-event-royale-dev"
export REGION="asia-northeast1"

export WEB_SA_ID="runtime-web"
export PLANNER_SA_ID="runtime-planner"
export INSIGHT_SA_ID="runtime-insight"
export CONNECT_SA_ID="runtime-connect"
export JOB_SA_ID="runtime-job"
export BUILD_SA_ID="build-deployer"
export SCHEDULER_SA_ID="scheduler-runner"

export WEB_SA="${WEB_SA_ID}@${PROJECT_ID}.iam.gserviceaccount.com"
export PLANNER_SA="${PLANNER_SA_ID}@${PROJECT_ID}.iam.gserviceaccount.com"
export INSIGHT_SA="${INSIGHT_SA_ID}@${PROJECT_ID}.iam.gserviceaccount.com"
export CONNECT_SA="${CONNECT_SA_ID}@${PROJECT_ID}.iam.gserviceaccount.com"
export JOB_SA="${JOB_SA_ID}@${PROJECT_ID}.iam.gserviceaccount.com"
export BUILD_SA="${BUILD_SA_ID}@${PROJECT_ID}.iam.gserviceaccount.com"
export SCHEDULER_SA="${SCHEDULER_SA_ID}@${PROJECT_ID}.iam.gserviceaccount.com"
```

確認:

```bash
printf '%s\n' \
  "${WEB_SA}" \
  "${PLANNER_SA}" \
  "${INSIGHT_SA}" \
  "${CONNECT_SA}" \
  "${JOB_SA}" \
  "${BUILD_SA}" \
  "${SCHEDULER_SA}"
```

合格条件:

- 7 個すべて空でない

## 3. Service Account を作る

```bash
gcloud iam service-accounts create "${WEB_SA_ID}" \
  --project="${PROJECT_ID}" \
  --display-name="Tech Event Royale web runtime"
```

```bash
gcloud iam service-accounts create "${PLANNER_SA_ID}" \
  --project="${PROJECT_ID}" \
  --display-name="Tech Event Royale planner runtime"
```

```bash
gcloud iam service-accounts create "${INSIGHT_SA_ID}" \
  --project="${PROJECT_ID}" \
  --display-name="Tech Event Royale insight runtime"
```

```bash
gcloud iam service-accounts create "${CONNECT_SA_ID}" \
  --project="${PROJECT_ID}" \
  --display-name="Tech Event Royale connect runtime"
```

```bash
gcloud iam service-accounts create "${JOB_SA_ID}" \
  --project="${PROJECT_ID}" \
  --display-name="Tech Event Royale job runtime"
```

```bash
gcloud iam service-accounts create "${BUILD_SA_ID}" \
  --project="${PROJECT_ID}" \
  --display-name="Tech Event Royale build deployer"
```

```bash
gcloud iam service-accounts create "${SCHEDULER_SA_ID}" \
  --project="${PROJECT_ID}" \
  --display-name="Tech Event Royale scheduler runner"
```

これは何をしているか:

- Cloud Run 用の実行主体を分離している
- build と runtime を分けて安全にしている

## 4. 作成後に一覧で確認する

```bash
gcloud iam service-accounts list \
  --project="${PROJECT_ID}"
```

設定後に必ず確認する追加コマンド:

```bash
gcloud iam service-accounts list \
  --project="${PROJECT_ID}" \
  --filter="email:runtime- OR email:build-deployer OR email:scheduler-runner" \
  --format="table(email,displayName,disabled)"
```

合格条件:

- 7 個の Service Account が見える
- `disabled` が空または false

## 5. 個別に存在確認する

```bash
for sa in \
  "${WEB_SA}" \
  "${PLANNER_SA}" \
  "${INSIGHT_SA}" \
  "${CONNECT_SA}" \
  "${JOB_SA}" \
  "${BUILD_SA}" \
  "${SCHEDULER_SA}"
do
  gcloud iam service-accounts describe "${sa}" \
    --project="${PROJECT_ID}" \
    --format="value(email)"
done
```

合格条件:

- 7 行すべて返る

## 6. runtime 系に共通ロールを付ける

最低限:

- `roles/logging.logWriter`
- `roles/monitoring.metricWriter`

```bash
for sa in \
  "${WEB_SA}" \
  "${PLANNER_SA}" \
  "${INSIGHT_SA}" \
  "${CONNECT_SA}" \
  "${JOB_SA}"
do
  gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
    --member="serviceAccount:${sa}" \
    --role="roles/logging.logWriter"
done
```

```bash
for sa in \
  "${WEB_SA}" \
  "${PLANNER_SA}" \
  "${INSIGHT_SA}" \
  "${CONNECT_SA}" \
  "${JOB_SA}"
do
  gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
    --member="serviceAccount:${sa}" \
    --role="roles/monitoring.metricWriter"
done
```

## 7. build 用ロールを付ける

`build-deployer` には:

- `roles/run.admin`
- `roles/run.builder`
- `roles/iam.serviceAccountUser`
- `roles/artifactregistry.writer`
- `roles/cloudbuild.builds.editor`
- `roles/logging.viewer`

```bash
for role in \
  "roles/run.admin" \
  "roles/run.builder" \
  "roles/iam.serviceAccountUser" \
  "roles/artifactregistry.writer" \
  "roles/cloudbuild.builds.editor" \
  "roles/logging.viewer"
do
  gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
    --member="serviceAccount:${BUILD_SA}" \
    --role="${role}"
done
```

## 8. scheduler 用ロールを付ける

今は最低限として:

- `roles/run.invoker`

```bash
gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
  --member="serviceAccount:${SCHEDULER_SA}" \
  --role="roles/run.invoker"
```

## 9. Secret Accessor は `04` で付ける

ここでまだ付けなくてよい。

理由:

- Secret ごとに必要な SA が違う
- `04-secret-manager-setup.md` の手順と一緒にやる方がわかりやすい

今の時点で重要なのは:

- Service Account 本体が存在すること

## 10. project IAM を確認する

```bash
gcloud projects get-iam-policy "${PROJECT_ID}" \
  --format="table(bindings.role,bindings.members)"
```

設定後に必ず確認する追加コマンド:

```bash
gcloud projects get-iam-policy "${PROJECT_ID}" \
  --flatten="bindings[].members" \
  --filter="bindings.members:runtime-web@ OR bindings.members:runtime-planner@ OR bindings.members:runtime-insight@ OR bindings.members:runtime-connect@ OR bindings.members:runtime-job@ OR bindings.members:build-deployer@ OR bindings.members:scheduler-runner@" \
  --format="table(bindings.role,bindings.members)"
```

合格条件:

- runtime 系に `logWriter` と `metricWriter` が入っている
- `build-deployer` に build / run 系ロールが入っている
- `scheduler-runner` に `run.invoker` が入っている

## 11. `04` に戻る

ここまで終わったら、次を再実行してよい。

- [docs/04-secret-manager-setup.mdの9. Secret Accessor 権限を付ける](./04-secret-manager-setup.md)

特にここ:

- `gcloud secrets add-iam-policy-binding ...`

今度は `does not exist` が消えるはず。

## 12. よくあるつまずき

### `does not exist`

- まだ `gcloud iam service-accounts create` をしていない
- email 文字列を作っただけでは不十分

### `already exists`

- すでに作成済み
- そのまま `describe` や IAM 付与に進めばよい

### `add-iam-policy-binding` が失敗する

- `PROJECT_ID` が違う
- 付与先の Service Account email を typo している

## 13. この手順の完了条件

- [ ] 7 個の Service Account を作成した
- [ ] 一覧で存在を確認した
- [ ] runtime 系に共通ロールを付けた
- [ ] build-deployer に build/deploy ロールを付けた
- [ ] scheduler-runner に `run.invoker` を付けた

ここまで終わったら、`04-secret-manager-setup.md` に戻って secret の IAM binding を再実行する。
