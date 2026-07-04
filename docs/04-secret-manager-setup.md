# Secret Manager 設定手順

> 対象:
> - `01-gcloud-first-setup.md` が完了している
> - `02-budget-alert.md` が完了している
> - `03-gce-elasticsearch-setup.md` が完了している
> - Cloud Run で使う secret を CLI で作りたい

## この手順でやること

- Secret 名を決める
- Secret Manager に secret を作る
- 最初の version を入れる
- 作成後に確認する
- 後で Cloud Run が読めるように IAM を付ける

## 先に知っておくと楽なこと

- `secret`
  - 箱そのもの
- `secret version`
  - 箱の中身の世代
- 今回の運用
  - 名前は固定
  - 値が変わったら version を追加

## 1. 今回使う secret 一覧

最初に必要なもの:

- `ter-es-url-dev`
- `ter-connpass-api-key-dev`

必要になったら追加するもの:

- `ter-github-pat-dev`
- `ter-google-api-key-dev`
- `ter-langfuse-public-dev`
- `ter-langfuse-secret-dev`
- `ter-langfuse-baseurl-dev`
- `ter-es-api-key-dev`

補足:

- 今回は Elasticsearch を無認証で立てているので `ter-es-api-key-dev` はまだ不要
- Gemini は ADC 方針なので `ter-google-api-key-dev` も今は不要

## 2. 先に決める値

```bash
export PROJECT_ID="tech-event-royale-dev"
export ENV="dev"
export ES_URL="http://${STATIC_IP_ADDRESS}:9200"
export SECRET_ES_URL="ter-es-url-${ENV}"
export SECRET_CONNPASS="ter-connpass-api-key-${ENV}"
```

設定後に必ず確認する追加コマンド:

```bash
printf '%s\n' \
  "${PROJECT_ID}" \
  "${ENV}" \
  "${ES_URL}" \
  "${SECRET_ES_URL}" \
  "${SECRET_CONNPASS}"
```

合格条件:

- すべて空でない
- `ES_URL` が `http://...:9200` 形式になっている

## 3. `ter-es-url-dev` を作る

```bash
printf '%s' "${ES_URL}" | \
gcloud secrets create "${SECRET_ES_URL}" \
  --project="${PROJECT_ID}" \
  --data-file=- \
  --replication-policy=automatic \
  --labels="app=tech-event-royale,env=${ENV},team=tech-event-royale"
```

これは何をしているか:

- `ter-es-url-dev` という secret を作る
- 最初の version に `ES_URL` を入れる
- 自動レプリケーションで始める

確認:

```bash
gcloud secrets describe "${SECRET_ES_URL}" \
  --project="${PROJECT_ID}"
```

設定後に必ず確認する追加コマンド:

```bash
gcloud secrets list \
  --project="${PROJECT_ID}" \
  --filter="name:${SECRET_ES_URL}" \
  --format="table(name,labels)"
```

合格条件:

- `ter-es-url-dev` が見える
- label が付いている

## 4. `ter-es-url-dev` の中身を確認する

```bash
gcloud secrets versions access latest \
  --project="${PROJECT_ID}" \
  --secret="${SECRET_ES_URL}"
```

合格条件:

- `http://<STATIC_IP>:9200` が返る

補足:

- これは値が表示される
- 画面共有中なら注意する

## 5. `connpass API key` を安全に入れる

画面や shell history に残しにくい方法で入れる。

```bash
read -s CONNPASS_API_KEY
printf '%s' "${CONNPASS_API_KEY}" | \
gcloud secrets create "${SECRET_CONNPASS}" \
  --project="${PROJECT_ID}" \
  --data-file=- \
  --replication-policy=automatic \
  --labels="app=tech-event-royale,env=${ENV},team=tech-event-royale"
unset CONNPASS_API_KEY
```

これは何をしているか:

- `read -s`
  - 入力文字を画面に出さない
- `printf '%s'`
  - 改行なしで secret に流す

確認:

```bash
gcloud secrets describe "${SECRET_CONNPASS}" \
  --project="${PROJECT_ID}"
```

設定後に必ず確認する追加コマンド:

```bash
gcloud secrets versions list "${SECRET_CONNPASS}" \
  --project="${PROJECT_ID}"
```

合格条件:

- secret が存在する
- version `1` が作られている

## 6. 既存 secret に新しい値を入れる方法

もし secret 自体は作成済みで、中身だけ更新したいなら `versions add` を使う。

例:

```bash
read -s CONNPASS_API_KEY
printf '%s' "${CONNPASS_API_KEY}" | \
gcloud secrets versions add "${SECRET_CONNPASS}" \
  --project="${PROJECT_ID}" \
  --data-file=-
unset CONNPASS_API_KEY
```

確認:

```bash
gcloud secrets versions list "${SECRET_CONNPASS}" \
  --project="${PROJECT_ID}"
```

合格条件:

- version 番号が増える

## 7. 今は作らなくてよい secret

今の時点では保留でよい:

- `ter-es-api-key-dev`
  - ES 無認証構成のため不要
- `ter-google-api-key-dev`
  - ADC 方針のため不要

必要になったら作る:

```bash
gcloud secrets create "ter-google-api-key-${ENV}" \
  --project="${PROJECT_ID}" \
  --replication-policy=automatic
```

```bash
read -s GOOGLE_API_KEY
printf '%s' "${GOOGLE_API_KEY}" | \
gcloud secrets versions add "ter-google-api-key-${ENV}" \
  --project="${PROJECT_ID}" \
  --data-file=-
unset GOOGLE_API_KEY
```

## 8. Cloud Run 用 Service Account 名を決める

後でこれらが secret を読む。

```bash
export WEB_SA="runtime-web@${PROJECT_ID}.iam.gserviceaccount.com"
export PLANNER_SA="runtime-planner@${PROJECT_ID}.iam.gserviceaccount.com"
export INSIGHT_SA="runtime-insight@${PROJECT_ID}.iam.gserviceaccount.com"
export CONNECT_SA="runtime-connect@${PROJECT_ID}.iam.gserviceaccount.com"
export JOB_SA="runtime-job@${PROJECT_ID}.iam.gserviceaccount.com"
export BUILD_SA="build-deployer@${PROJECT_ID}.iam.gserviceaccount.com"
```

確認:

```bash
printf '%s\n' \
  "${WEB_SA}" \
  "${PLANNER_SA}" \
  "${INSIGHT_SA}" \
  "${CONNECT_SA}" \
  "${JOB_SA}" \
  "${BUILD_SA}"
```

合格条件:

- 6 個とも空でない

重要:

- ここでは **名前を決めているだけ**
- まだ Service Account 本体は作成していない
- このまま IAM binding を打つと `does not exist` で失敗する
- 先に `05-service-accounts-and-iam.md` で Service Account を作る

## 9. Secret Accessor 権限を付ける

前提:

- `runtime-web`
- `runtime-planner`
- `runtime-insight`
- `runtime-connect`
- `runtime-job`
- `build-deployer`

が **すでに作成済み**

未作成なら先に:

- [docs/05-service-accounts-and-iam.md](./05-service-accounts-and-iam.md)

`ter-es-url-dev` に対して:

```bash
for member in \
  "serviceAccount:${WEB_SA}" \
  "serviceAccount:${PLANNER_SA}" \
  "serviceAccount:${INSIGHT_SA}" \
  "serviceAccount:${JOB_SA}"
do
  gcloud secrets add-iam-policy-binding "${SECRET_ES_URL}" \
    --project="${PROJECT_ID}" \
    --member="${member}" \
    --role="roles/secretmanager.secretAccessor"
done
```

`ter-connpass-api-key-dev` に対して:

```bash
for member in \
  "serviceAccount:${WEB_SA}" \
  "serviceAccount:${CONNECT_SA}" \
  "serviceAccount:${JOB_SA}"
do
  gcloud secrets add-iam-policy-binding "${SECRET_CONNPASS}" \
    --project="${PROJECT_ID}" \
    --member="${member}" \
    --role="roles/secretmanager.secretAccessor"
done
```

補足:

- `planner` は connpass key を直接使わないので今回は不要
- `insight` は connpass key を使わないので今回は不要

## 10. IAM 設定後に確認する

`ter-es-url-dev`:

```bash
gcloud secrets get-iam-policy "${SECRET_ES_URL}" \
  --project="${PROJECT_ID}"
```

`ter-connpass-api-key-dev`:

```bash
gcloud secrets get-iam-policy "${SECRET_CONNPASS}" \
  --project="${PROJECT_ID}"
```

設定後に必ず確認する追加コマンド:

```bash
gcloud secrets get-iam-policy "${SECRET_ES_URL}" \
  --project="${PROJECT_ID}" \
  --format="table(bindings.role,bindings.members)"
```

```bash
gcloud secrets get-iam-policy "${SECRET_CONNPASS}" \
  --project="${PROJECT_ID}" \
  --format="table(bindings.role,bindings.members)"
```

合格条件:

- `roles/secretmanager.secretAccessor` が見える
- 想定 Service Account が member に入っている

## 11. 最後にまとめて確認する

```bash
gcloud secrets list \
  --project="${PROJECT_ID}" \
  --format="table(name)"

gcloud secrets versions access latest \
  --project="${PROJECT_ID}" \
  --secret="${SECRET_ES_URL}"

gcloud secrets versions list "${SECRET_CONNPASS}" \
  --project="${PROJECT_ID}"

gcloud secrets get-iam-policy "${SECRET_ES_URL}" \
  --project="${PROJECT_ID}" \
  --format="table(bindings.role,bindings.members)"
```

最終合格条件:

- `ter-es-url-dev` がある
- `ter-connpass-api-key-dev` がある
- `ES_URL` の latest version が読める
- connpass key secret に version がある
- 必要な Service Account に accessor が付いている

## 12. よくあるつまずき

### `already exists`

- すでに secret 箱がある
- 新規作成ではなく `versions add` を使う

### `Permission denied` / `PERMISSION_DENIED`

- Secret Manager への権限が足りない
- project owner か適切な IAM 権限を確認する

### 値に改行が入る

- `echo` ではなく `printf '%s'` を使う

### shell history に残したくない

- `read -s` で入力する
- 直接コマンド引数に secret を書かない

## 13. この手順の完了条件

- [ ] `ter-es-url-dev` を作成した
- [ ] `ter-connpass-api-key-dev` を作成した
- [ ] 必要なら `versions add` で更新できた
- [ ] secret 一覧で存在を確認した
- [ ] IAM policy で accessor を確認した

ここまで終わったら、次は Cloud Run 側の Service Account 作成と deploy 準備へ進める。
