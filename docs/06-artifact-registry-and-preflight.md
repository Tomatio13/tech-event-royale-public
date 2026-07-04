# Artifact Registry 作成と Cloud Run 事前確認手順

> 対象:
> - `01` から `05` までが完了している
> - Cloud Run へ進む前に、image の置き場と共通設定を固めたい
> - 実 build / 実 deploy の前に抜け漏れを減らしたい

## この手順でやること

- Artifact Registry repository を作る
- Cloud Run 向けの共通変数を決める
- image 名と deploy 対象を確認する
- preflight 項目を CLI ベースで確認する

## 先に知っておくと楽なこと

- `Artifact Registry`
  - Docker image の置き場
- `Cloud Run`
  - ここから image を pull して動かす
- 今回の流れ
  - source code を build
  - image を Artifact Registry に push
  - Cloud Run に deploy

## 1. 先に決める値

```bash
export PROJECT_ID="tech-event-royale-dev"
export REGION="asia-northeast1"
export REPO="tech-event-royale"
export ENV="dev"
export TEAM_LABEL="tech-event-royale"
export IMAGE_TAG="manual-$(date +%Y%m%d-%H%M)"

export WEB_SA="runtime-web@${PROJECT_ID}.iam.gserviceaccount.com"
export PLANNER_SA="runtime-planner@${PROJECT_ID}.iam.gserviceaccount.com"
export INSIGHT_SA="runtime-insight@${PROJECT_ID}.iam.gserviceaccount.com"
export CONNECT_SA="runtime-connect@${PROJECT_ID}.iam.gserviceaccount.com"
export JOB_SA="runtime-job@${PROJECT_ID}.iam.gserviceaccount.com"
export BUILD_SA="build-deployer@${PROJECT_ID}.iam.gserviceaccount.com"

export AR_BASE="${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO}"
```

確認:

```bash
printf '%s\n' \
  "${PROJECT_ID}" \
  "${REGION}" \
  "${REPO}" \
  "${ENV}" \
  "${TEAM_LABEL}" \
  "${IMAGE_TAG}" \
  "${AR_BASE}"
```

合格条件:

- すべて空でない
- `AR_BASE` が `asia-northeast1-docker.pkg.dev/...` 形式になっている

## 2. Artifact Registry repository を作る

```bash
gcloud artifacts repositories create "${REPO}" \
  --project="${PROJECT_ID}" \
  --location="${REGION}" \
  --repository-format=docker \
  --description="Tech Event Royale images"
```

これは何をしているか:

- Docker image 用の repository を 1 つ作る
- 今後の `ter-web` `ter-planner` などの image をここへ push する

## 3. 作成後に確認する

```bash
gcloud artifacts repositories describe "${REPO}" \
  --project="${PROJECT_ID}" \
  --location="${REGION}"
```

設定後に必ず確認する追加コマンド:

```bash
gcloud artifacts repositories list \
  --project="${PROJECT_ID}" \
  --location="${REGION}" \
  --format="table(name,format,description)"
```

合格条件:

- `${REPO}` が見える
- `format` が `DOCKER`

## 4. 既定 location を入れておく

```bash
gcloud config set artifacts/location "${REGION}"
```

確認:

```bash
gcloud config get-value artifacts/location
```

合格条件:

- `asia-northeast1` が返る

## 5. 今回 build / deploy する対象を整理する

今回対象:

- `ter-web`
- `ter-planner`
- `ter-insight`
- `ter-connect`
- `ter-connpass-sync`
- `ter-es-mcp`
- `ter-connpass-mcp`

補足:

- `ter-es-mcp`
  - build 不要
  - 公開 image をそのまま使う
- `ter-connpass-mcp`
  - この repo ではなく別 source から build

## 6. image 名の対応を確認する

標準の対応:

- `ter-web` → `${AR_BASE}/ter-web:${IMAGE_TAG}`
- `ter-planner` → `${AR_BASE}/ter-planner:${IMAGE_TAG}`
- `ter-insight` → `${AR_BASE}/ter-insight:${IMAGE_TAG}`
- `ter-connect` → `${AR_BASE}/ter-connect:${IMAGE_TAG}`
- `ter-connpass-sync` → `${AR_BASE}/ter-connpass-sync:${IMAGE_TAG}`

確認:

```bash
printf '%s\n' \
  "${AR_BASE}/ter-web:${IMAGE_TAG}" \
  "${AR_BASE}/ter-planner:${IMAGE_TAG}" \
  "${AR_BASE}/ter-insight:${IMAGE_TAG}" \
  "${AR_BASE}/ter-connect:${IMAGE_TAG}" \
  "${AR_BASE}/ter-connpass-sync:${IMAGE_TAG}"
```

合格条件:

- 5 個とも URL として自然な形になっている

## 7. Secret の存在を確認する

最低限:

- `ter-es-url-dev`
- `ter-connpass-api-key-dev`

必要なら:

- `ter-github-pat-dev`
- `ter-langfuse-*`
- `ter-google-api-key-dev`

確認:

```bash
gcloud secrets list \
  --project="${PROJECT_ID}" \
  --format="table(name)"
```

設定後に必ず確認する追加コマンド:

```bash
for secret in \
  "ter-es-url-${ENV}" \
  "ter-connpass-api-key-${ENV}"
do
  gcloud secrets describe "${secret}" \
    --project="${PROJECT_ID}" \
    --format="value(name)"
done
```

合格条件:

- `ter-es-url-dev` がある
- `ter-connpass-api-key-dev` がある

## 8. Service Account の存在を確認する

```bash
for sa in \
  "${WEB_SA}" \
  "${PLANNER_SA}" \
  "${INSIGHT_SA}" \
  "${CONNECT_SA}" \
  "${JOB_SA}" \
  "${BUILD_SA}"
do
  gcloud iam service-accounts describe "${sa}" \
    --project="${PROJECT_ID}" \
    --format="value(email)"
done
```

合格条件:

- 6 行すべて返る

## 9. Elasticsearch の到達確認を再度取る

`03` で作った値を使う。

```bash
gcloud secrets versions access latest \
  --project="${PROJECT_ID}" \
  --secret="ter-es-url-${ENV}"
```

返ってきた URL に対して:

```bash
export ES_URL="$(
  gcloud secrets versions access latest \
    --project="${PROJECT_ID}" \
    --secret="ter-es-url-${ENV}"
)"
curl -fsS "${ES_URL}" | head
```

合格条件:

- JSON が返る

## 10. Cloud Run で後で使う URL placeholder を整理する

まだ今は本物の URL はない。

後で埋めるもの:

- `PLANNER_URL`
- `INSIGHT_URL`
- `CONNECT_URL`
- `ES_MCP_URL`
- `CONNPASS_MCP_URL`
- `ES_AGENT_CARD_URL`
- `CONNECT_AGENT_CARD_URL`

学びポイント:

- Cloud Run は deploy して初めて URL が決まる
- だから 1 回目の deploy は依存順が大事

## 11. 今の時点で build しないもの

まだやらない:

- `gcloud builds submit`
- `gcloud run deploy`
- trigger 作成

理由:

- まずは置き場と前提条件を揃える段階だから

## 12. 最後にまとめて確認する

```bash
gcloud artifacts repositories list \
  --project="${PROJECT_ID}" \
  --location="${REGION}" \
  --format="table(name,format)"

gcloud secrets describe "ter-es-url-${ENV}" \
  --project="${PROJECT_ID}" \
  --format="value(name)"

gcloud secrets describe "ter-connpass-api-key-${ENV}" \
  --project="${PROJECT_ID}" \
  --format="value(name)"

for sa in \
  "${WEB_SA}" \
  "${PLANNER_SA}" \
  "${INSIGHT_SA}" \
  "${CONNECT_SA}" \
  "${JOB_SA}" \
  "${BUILD_SA}"
do
  gcloud iam service-accounts describe "${sa}" \
    --project="${PROJECT_ID}" \
    --format="value(email)"
done
```

最終合格条件:

- Artifact Registry repository がある
- 必須 secret がある
- 必須 Service Account がある
- `AR_BASE` を次の手順でそのまま使える

## 13. この手順の完了条件

- [ ] Artifact Registry repository を作成した
- [ ] `artifacts/location` を設定した
- [ ] image 名と push 先を確認した
- [ ] 必須 secret の存在を確認した
- [ ] 必須 Service Account の存在を確認した
- [ ] Elasticsearch への再疎通確認を取った

ここまで終わったら、次は Cloud Run 用 image build と最初の deploy に進める。
