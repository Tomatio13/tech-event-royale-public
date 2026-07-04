# GCP / gcloud 初回セットアップ手順

> 対象:
> - GCP 初心者
> - 基本は CLI (`gcloud`) で進めたい
> - Tech Event Royale の `dev` 環境を最初に作りたい

## この手順でやること

- `gcloud` でログインする
- GCP project を作る or 選ぶ
- billing を紐づける
- 必須 API を有効化する
- 次に `infra/` のどこへ進むかを明確にする

## 先に知っておくと楽なこと

- `project`
  - GCP 上の「作業箱」
- `billing`
  - その作業箱に支払い方法を紐づける設定
- `services enable`
  - Cloud Run などの機能スイッチを ON にする操作
- `ADC`
  - Application Default Credentials
  - アプリや SDK が使う標準認証

## 0. 前提確認

### `gcloud` が使えるか

```bash
which gcloud
gcloud --version
```

期待する状態:

- `which gcloud` でパスが出る
- `gcloud --version` でバージョンが出る

あなたの環境では例として次を確認済み:

```bash
which gcloud
/path/to/google-cloud-sdk/bin/gcloud

gcloud --version
Google Cloud SDK 574.0.0
```

## 1. CLI 用にログインする

```bash
gcloud auth login
```

これは何をしているか:

- あなた自身が `gcloud` コマンドを使うためのログイン
- browser が開いて Google アカウント認証になる

確認:

```bash
gcloud auth list
```

見るポイント:

- `ACTIVE` に `*` が付いているアカウントがある

設定後に必ず確認する追加コマンド:

```bash
gcloud config list account
```

合格条件:

- `core.account` に今ログインしたメールアドレスが出る

## 2. ADC を作る

```bash
gcloud auth application-default login
```

これは何をしているか:

- CLI ではなく、アプリや SDK が GCP を使うための認証を作る
- 今回の方針では **Gemini / Google Cloud 連携は ADC を標準** にする

確認:

```bash
gcloud auth application-default print-access-token >/dev/null && echo "ADC OK"
```

設定後に必ず確認する追加コマンド:

```bash
gcloud auth application-default print-access-token | head -c 20 && echo
```

合格条件:

- token 文字列が少しでも表示される
- `ADC OK` が出る

## 3. project を選ぶか、新しく作る

### 既存 project を見る

```bash
gcloud projects list
```

### 新しく作る場合

```bash
export PROJECT_ID="tech-event-royale-dev"
gcloud projects create "${PROJECT_ID}" \
  --name="Tech Event Royale Dev"
```

確認:

```bash
gcloud projects list --filter="projectId=${PROJECT_ID}"
```

設定後に必ず確認する追加コマンド:

```bash
gcloud projects describe "${PROJECT_ID}"
```

合格条件:

- `projectId: ${PROJECT_ID}` が見える
- エラーにならない

## 4. 既定 project を設定する

```bash
gcloud config set project "${PROJECT_ID}"
```

確認:

```bash
gcloud config list project
```

これは何をしているか:

- 以後の `gcloud` コマンドで毎回 `--project` を書かなくても済むようにする

設定後に必ず確認する追加コマンド:

```bash
gcloud config get-value project
```

合格条件:

- `${PROJECT_ID}` がそのまま返る

## 5. billing account を確認する

```bash
gcloud billing accounts list
```

見るポイント:

- `OPEN` になっている billing account がある
- `ACCOUNT_ID` を後で使う

例:

```bash
export BILLING_ACCOUNT_ID="000000-111111-222222"
```

## 6. project に billing を紐づける

```bash
gcloud billing projects link "${PROJECT_ID}" \
  --billing-account="${BILLING_ACCOUNT_ID}"
```

確認:

```bash
gcloud billing projects describe "${PROJECT_ID}"
```

見るポイント:

- billing account が紐づいている
- `billingEnabled: true` 相当の状態になっている

設定後に必ず確認する追加コマンド:

```bash
gcloud billing projects describe "${PROJECT_ID}" \
  --format="value(billingAccountName,billingEnabled)"
```

合格条件:

- billing account 名が出る
- `True` もしくは有効状態が確認できる

## 7. 既定 region を決める

今回はまず `asia-northeast1` を前提にするとわかりやすい。

```bash
gcloud config set run/region asia-northeast1
```

必要なら zone も意識する:

```bash
export REGION="asia-northeast1"
export ZONE="asia-northeast1-a"
```

これは何をしているか:

- `region`
  - Cloud Run などの配置場所
- `zone`
  - GCE VM などの配置場所

設定後に必ず確認する追加コマンド:

```bash
gcloud config get-value run/region
printf '%s\n' "${REGION}"
printf '%s\n' "${ZONE}"
```

合格条件:

- `asia-northeast1` が返る
- `REGION` `ZONE` の値が空でない

## 8. 必須 API を有効化する

```bash
gcloud services enable \
  run.googleapis.com \
  cloudbuild.googleapis.com \
  artifactregistry.googleapis.com \
  secretmanager.googleapis.com \
  cloudscheduler.googleapis.com \
  iamcredentials.googleapis.com
```

確認:

```bash
gcloud services list --enabled | grep -E \
  'run.googleapis.com|cloudbuild.googleapis.com|artifactregistry.googleapis.com|secretmanager.googleapis.com|cloudscheduler.googleapis.com|iamcredentials.googleapis.com'
```

設定後に必ず確認する追加コマンド:

```bash
for svc in \
  run.googleapis.com \
  cloudbuild.googleapis.com \
  artifactregistry.googleapis.com \
  secretmanager.googleapis.com \
  cloudscheduler.googleapis.com \
  iamcredentials.googleapis.com
do
  gcloud services list --enabled --filter="config.name=${svc}" \
    --format="value(config.name)"
done
```

合格条件:

- 6 個すべての API 名が1行ずつ返る
- 空行や missing がない

それぞれの意味:

- `run.googleapis.com`
  - Cloud Run を使う
- `cloudbuild.googleapis.com`
  - build / deploy 自動化に使う
- `artifactregistry.googleapis.com`
  - Docker image の置き場
- `secretmanager.googleapis.com`
  - API key や URL の安全な保管
- `cloudscheduler.googleapis.com`
  - 定期実行
- `iamcredentials.googleapis.com`
  - Service Account なりすましや認証まわりで使う

## 9. ここまで終わったら何ができるか

- GCP project の土台ができる
- 課金まわりの初期設定が終わる
- Cloud Run / Secret Manager / Scheduler を触る準備が整う

まだ終わっていないもの:

- Budget Alert 作成
- GCE VM 作成
- Elasticsearch 起動
- Secret Manager 実データ投入
- Cloud Run deploy

## 10. 次に進む順番

この repo では次にこの順で進む。

1. [infra/gce-elasticsearch/README.md](../infra/gce-elasticsearch/README.md)
2. [infra/secrets/README.md](../infra/secrets/README.md)
3. [infra/env/README.md](../infra/env/README.md)
4. [infra/cloud-run/README.md](../infra/cloud-run/README.md)
5. [infra/scheduler/README.md](../infra/scheduler/README.md)

## 11. 次に打つコマンドの最小セット

すでに `gcloud` が使える前提なら、最小セットはこれ。

```bash
gcloud auth login
gcloud auth application-default login
gcloud projects list
```

新規 project を作るなら:

```bash
export PROJECT_ID="tech-event-royale-dev"
gcloud projects create "${PROJECT_ID}" \
  --name="Tech Event Royale Dev"
gcloud config set project "${PROJECT_ID}"
```

billing を紐づけるなら:

```bash
gcloud billing accounts list
export BILLING_ACCOUNT_ID="<your-billing-account-id>"
gcloud billing projects link "${PROJECT_ID}" \
  --billing-account="${BILLING_ACCOUNT_ID}"
```

API を有効化するなら:

```bash
gcloud services enable \
  run.googleapis.com \
  cloudbuild.googleapis.com \
  artifactregistry.googleapis.com \
  secretmanager.googleapis.com \
  cloudscheduler.googleapis.com \
  iamcredentials.googleapis.com
```

最後にまとめて確認するコマンド:

```bash
gcloud auth list
gcloud auth application-default print-access-token >/dev/null && echo "ADC OK"
gcloud config get-value project
gcloud billing projects describe "${PROJECT_ID}" \
  --format="value(billingAccountName,billingEnabled)"
for svc in \
  run.googleapis.com \
  cloudbuild.googleapis.com \
  artifactregistry.googleapis.com \
  secretmanager.googleapis.com \
  cloudscheduler.googleapis.com \
  iamcredentials.googleapis.com
do
  gcloud services list --enabled --filter="config.name=${svc}" \
    --format="value(config.name)"
done
```

最終合格条件:

- `auth list` で active account が見える
- `ADC OK` が出る
- project が期待値になっている
- billing が有効
- 必須 API 6 個がすべて返る

## 12. よくあるつまずき

### `gcloud: command not found`

- `PATH` に SDK の bin が入っていない
- `source ~/.zshrc` 後に再確認する

### `projects create` が失敗する

- project ID がすでに使われている
- 別名に変える

### billing link が失敗する

- billing account への権限がない
- 先に `gcloud billing accounts list` で見えているか確認する

### API enable が失敗する

- project が未設定
- billing 未接続

## 13. この手順の完了条件

- [ ] `gcloud auth login` 済み
- [ ] `gcloud auth application-default login` 済み
- [ ] `gcloud config set project` 済み
- [ ] billing 紐付け済み
- [ ] 必須 API 有効化済み

ここまで終わったら、次は `infra/gce-elasticsearch/README.md` に進む。
