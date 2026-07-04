# Cloud Run 手動 build / deploy 手順

> 対象:
>
> - `01` から `06` までが完了している
> - 最初の Cloud Run デプロイを手動で通したい
> - 依存関係を理解しながら順に上げたい

## この手順でやること

- build 用の共通変数を決める
- GCE 上の `ES_MCP_URL` を確定する
- private `ter-connpass-mcp` を上げる
- `ter-insight` → `ter-connect` → `ter-planner` → `ter-web` を順に上げる
- 最後に `ter-connpass-sync` job を上げる
- job の手動実行と定期実行方針は `08` で分けて扱う

## 先に知っておくと楽なこと

- 1 回目の deploy は **依存順** が大事
- Cloud Run の URL は deploy 後に決まる
- だから途中で URL を拾って、次の service の env に入れていく
- A2A agent card は `/.well-known/...` ではなく `apiPrefix=/api` 配下で使う
- service 間 URL は `*.asia-northeast1.run.app` を優先する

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

## 2. 1回目 deploy の順番

この順で進める。

1. `ter-connpass-mcp`
1. `ter-insight`
1. `ter-connect`
1. `ter-planner`
1. `ter-web`
1. `ter-connpass-sync`

理由:

- `insight` は `ES_MCP_URL` が必要
- `connect` は `connpass-mcp` の URL が必要
- `connect` は private `connpass-mcp` を呼ぶので `roles/run.invoker` と ID token 前提
- `planner` は `insight` と `connect` の URL が必要
- `web` は `planner` `insight` `connect` の URL が必要

## 3. `ES_MCP_URL` を GCE 側の MCP に固定する

Cloud Run 上の `ter-es-mcp` は公式 image の起動方式と相性が悪く、`PORT=8080` readiness を通せないケースがある。

そのため初回は:

- Elasticsearch と同じ GCE VM 上で `es-mcp` を Docker Compose で動かす
- `ES_MCP_URL` は `http://<VMのIP>:8080/mcp` を使う

```bash
export STATIC_IP_ADDRESS="${STATIC_IP_ADDRESS}"
export ES_MCP_URL="http://${STATIC_IP_ADDRESS}:8080/mcp"
printf '%s\n' "${ES_MCP_URL}"
curl -fsS "http://${STATIC_IP_ADDRESS}:8080/ping" && echo
```

合格条件:

- `/ping` が応答する
- `ES_MCP_URL` が確定する

## 4. `ter-connpass-mcp` を build する

この repo に置いた専用 Dockerfile を使う。

```bash
gcloud builds submit . \
  --project="${PROJECT_ID}" \
  --config=infra/cloud-run/cloudbuild.build-image.yaml \
  --substitutions=_DOCKERFILE=infra/cloud-run/dockerfiles/connpass-mcp.Dockerfile,_IMAGE_NAME=ter-connpass-mcp,_IMAGE_TAG=${IMAGE_TAG}
```

確認:

```bash
gcloud artifacts docker images list "${AR_BASE}" \
  --project="${PROJECT_ID}" \
  --include-tags
```

合格条件:

- `ter-connpass-mcp:${IMAGE_TAG}` が見える
- build source がこの repo 配下で完結している

## 5. `ter-connpass-mcp` を deploy する

```bash
gcloud run deploy ter-connpass-mcp \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --image="${AR_BASE}/ter-connpass-mcp:${IMAGE_TAG}" \
  --service-account="${CONNECT_SA}" \
  --no-allow-unauthenticated \
  --ingress=internal \
  --min-instances=0 \
  --memory=512Mi \
  --cpu=1 \
  --port=3000 \
  --set-env-vars="^@^NODE_ENV=production@MCP_HTTP_MODE=true@MCP_HTTP_PORT=3000@MCP_ALLOWED_HOSTS=ter-connpass-mcp-<project-number>.asia-northeast1.run.app,ter-connpass-mcp-<hash>-an.a.run.app@MCP_ALLOWED_ORIGINS=https://ter-connpass-mcp-<project-number>.asia-northeast1.run.app,https://ter-connpass-mcp-<hash>-an.a.run.app" \
  --set-secrets="CONNPASS_API_KEY=ter-connpass-api-key-${ENV}:latest" \
  --update-labels="app=tech-event-royale,env=${ENV},team=${TEAM_LABEL}"
```

```bash
gcloud run services add-iam-policy-binding ter-connpass-mcp \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --member="serviceAccount:${CONNECT_SA}" \
  --role="roles/run.invoker"
```

次で使う値:

```bash
export CONNPASS_MCP_BASE_URL="$(
  gcloud run services describe ter-connpass-mcp \
    --project="${PROJECT_ID}" \
    --region="${REGION}" \
    --format="value(status.url)"
)"
export CONNPASS_MCP_URL="${CONNPASS_MCP_BASE_URL}/mcp"
printf '%s\n' "${CONNPASS_MCP_URL}"
```

合格条件:

- `status.url` が返る
- `${CONNPASS_MCP_URL}` が作れる
- `MCP_ALLOWED_HOSTS` / `MCP_ALLOWED_ORIGINS` が Cloud Run URL 群に一致する
- `runtime-connect` だけが `roles/run.invoker` を持つ

## 6. app image を build する

### `ter-insight`

```bash
gcloud builds submit . \
  --project="${PROJECT_ID}" \
  --config=infra/cloud-run/cloudbuild.build-image.yaml \
  --substitutions=_DOCKERFILE=infra/cloud-run/dockerfiles/insight.Dockerfile,_IMAGE_NAME=ter-insight,_IMAGE_TAG=${IMAGE_TAG}
```

### `ter-connect`

```bash
gcloud builds submit . \
  --project="${PROJECT_ID}" \
  --config=infra/cloud-run/cloudbuild.build-image.yaml \
  --substitutions=_DOCKERFILE=infra/cloud-run/dockerfiles/connect.Dockerfile,_IMAGE_NAME=ter-connect,_IMAGE_TAG=${IMAGE_TAG}
```

### `ter-planner`

```bash
gcloud builds submit . \
  --project="${PROJECT_ID}" \
  --config=infra/cloud-run/cloudbuild.build-image.yaml \
  --substitutions=_DOCKERFILE=infra/cloud-run/dockerfiles/planner.Dockerfile,_IMAGE_NAME=ter-planner,_IMAGE_TAG=${IMAGE_TAG}
```

### `ter-web`

```bash
gcloud builds submit . \
  --project="${PROJECT_ID}" \
  --config=infra/cloud-run/cloudbuild.build-image.yaml \
  --substitutions=_DOCKERFILE=infra/cloud-run/dockerfiles/web.Dockerfile,_IMAGE_NAME=ter-web,_IMAGE_TAG=${IMAGE_TAG}
```

### `ter-connpass-sync`

```bash
gcloud builds submit . \
  --project="${PROJECT_ID}" \
  --config=infra/cloud-run/cloudbuild.build-image.yaml \
  --substitutions=_DOCKERFILE=infra/cloud-run/dockerfiles/connpass-sync.Dockerfile,_IMAGE_NAME=ter-connpass-sync,_IMAGE_TAG=${IMAGE_TAG}
```

確認:

```bash
gcloud artifacts docker images list "${AR_BASE}" \
  --project="${PROJECT_ID}" \
  --include-tags
```

合格条件:

- `ter-insight`
- `ter-connect`
- `ter-planner`
- `ter-web`
- `ter-connpass-sync`

の各 tag が見える

## 7. `ter-insight` を deploy する

```bash
gcloud run deploy ter-insight \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --image="${AR_BASE}/ter-insight:${IMAGE_TAG}" \
  --service-account="${INSIGHT_SA}" \
  --no-allow-unauthenticated \
  --ingress=all \
  --min-instances=0 \
  --memory=1Gi \
  --cpu=1 \
  --concurrency=1 \
  --set-env-vars="ES_MCP_URL=${ES_MCP_URL},PROVIDER=google,MODEL=gemini-3.1-flash-lite,GOOGLE_GENAI_USE_ENTERPRISE=true,SKILLS_ROOT=/app/skills-repo,MASTRA_DISABLE_STORAGE=true" \
  --set-secrets="ES_URL=ter-es-url-${ENV}:latest,GOOGLE_API_KEY=ter-google-api-key-${ENV}:latest" \
  --update-labels="app=tech-event-royale,env=${ENV},team=${TEAM_LABEL}"
```

次で使う値:

```bash
export INSIGHT_URL="$(
  gcloud run services describe ter-insight \
    --project="${PROJECT_ID}" \
    --region="${REGION}" \
    --format="value(status.url)"
)"
export ES_AGENT_CARD_URL="${INSIGHT_URL}/api/.well-known/es-agent/agent-card.json"
printf '%s\n' "${INSIGHT_URL}" "${ES_AGENT_CARD_URL}"
```

合格条件:

- `INSIGHT_URL` が取れる

補足:

- `ter-insight` は `--no-allow-unauthenticated` なので、ローカル端末から `${ES_AGENT_CARD_URL}` を直接 `curl` すると 403 になる
- この 403 は route 不備ではなく、Cloud Run の認証要求で起きる

## 8. `ter-connect` を deploy する

```bash
gcloud run deploy ter-connect \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --image="${AR_BASE}/ter-connect:${IMAGE_TAG}" \
  --service-account="${CONNECT_SA}" \
  --no-allow-unauthenticated \
  --ingress=all \
  --min-instances=0 \
  --memory=1Gi \
  --cpu=1 \
  --concurrency=1 \
  --set-env-vars="CONNPASS_MCP_URL=${CONNPASS_MCP_URL},PROVIDER=google,MODEL=gemini-3.1-flash-lite,GOOGLE_GENAI_USE_ENTERPRISE=true,SKILLS_ROOT=/app/skills-repo,MASTRA_DISABLE_STORAGE=true" \
  --set-secrets="GOOGLE_API_KEY=ter-google-api-key-${ENV}:latest" \
  --update-labels="app=tech-event-royale,env=${ENV},team=${TEAM_LABEL}"
```

次で使う値:

```bash
export CONNECT_URL="$(
  gcloud run services describe ter-connect \
    --project="${PROJECT_ID}" \
    --region="${REGION}" \
    --format="value(status.url)"
)"
export CONNECT_AGENT_CARD_URL="${CONNECT_URL}/api/.well-known/connect-agent/agent-card.json"
printf '%s\n' "${CONNECT_URL}" "${CONNECT_AGENT_CARD_URL}"
```

合格条件:

- `CONNECT_URL` が取れる

補足:

- `ter-connect` も `--no-allow-unauthenticated` なので、ローカル端末から `${CONNECT_AGENT_CARD_URL}` を直接 `curl` すると 403 になる
- `apps/connect` 側では private Cloud Run 呼び出しのため Google ID token を自動付与する実装を前提にする

## 9. `ter-planner` を deploy する

`GITHUB_PERSONAL_ACCESS_TOKEN` が未作成なら、最初は外してもよい。

```bash
gcloud run deploy ter-planner \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --image="${AR_BASE}/ter-planner:${IMAGE_TAG}" \
  --service-account="${PLANNER_SA}" \
  --no-allow-unauthenticated \
  --ingress=all \
  --min-instances=0 \
  --memory=1Gi \
  --cpu=1 \
  --concurrency=1 \
  --set-env-vars="ES_AGENT_CARD_URL=${ES_AGENT_CARD_URL},CONNECT_AGENT_CARD_URL=${CONNECT_AGENT_CARD_URL},PROVIDER=google,MODEL=gemini-3.1-flash-lite,GOOGLE_GENAI_USE_ENTERPRISE=true,SKILLS_ROOT=/app/skills-repo,MASTRA_DISABLE_STORAGE=true" \
  --set-secrets="ES_NODE=ter-es-url-${ENV}:latest,GOOGLE_API_KEY=ter-google-api-key-${ENV}:latest" \
  --update-labels="app=tech-event-royale,env=${ENV},team=${TEAM_LABEL}"
```

次で使う値:

```bash
export PLANNER_URL="$(
  gcloud run services describe ter-planner \
    --project="${PROJECT_ID}" \
    --region="${REGION}" \
    --format="value(status.url)"
)"
printf '%s\n' "${PLANNER_URL}"
```

合格条件:

- `PLANNER_URL` が取れる

## 10. `ter-web` を deploy する

```bash
gcloud run deploy ter-web \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --image="${AR_BASE}/ter-web:${IMAGE_TAG}" \
  --service-account="${WEB_SA}" \
  --allow-unauthenticated \
  --ingress=all \
  --min-instances=0 \
  --memory=1Gi \
  --cpu=1 \
  --set-env-vars="PLANNER_URL=${PLANNER_URL},INSIGHT_URL=${INSIGHT_URL},CONNECT_URL=${CONNECT_URL},SKILLS_ROOT=/app/skills-repo" \
  --set-secrets="ES_NODE=ter-es-url-${ENV}:latest,CONNPASS_API_KEY=ter-connpass-api-key-${ENV}:latest,GITHUB_PERSONAL_ACCESS_TOKEN=ter-github-pat-${ENV}:latest,ADMIN_API_TOKEN=ter-admin-api-token-${ENV}:latest" \
  --update-labels="app=tech-event-royale,env=${ENV},team=${TEAM_LABEL}"
```

確認:

```bash
export WEB_URL="$(
  gcloud run services describe ter-web \
    --project="${PROJECT_ID}" \
    --region="${REGION}" \
    --format="value(status.url)"
)"
printf '%s\n' "${WEB_URL}"
curl -fsS "${WEB_URL}" | head
```

合格条件:

- `WEB_URL` が返る
- HTML かレスポンスが返る
- `/api/workflow/start` と `/api/merge-pr` は `x-admin-token` なしだと 401 になる

## 11. `ter-connpass-sync` job を deploy する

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

確認:

```bash
gcloud run jobs describe ter-connpass-sync \
  --project="${PROJECT_ID}" \
  --region="${REGION}"
```

合格条件:

- job が作成されている

次:

- job の手動実行は [08-connpass-sync-job-operations.md](./08-connpass-sync-job-operations.md)
- Cloud Scheduler を使うかどうかの判断も `08` で行う

## 12. 1回目 deploy 後の最低確認

### `ter-web`

```bash
curl -fsS "${WEB_URL}/discovery" | head
curl -fsS "${WEB_URL}/ops" | head
curl -fsS "${WEB_URL}/evolution" | head
```

### internal ingress 確認

```bash
gcloud run services describe ter-insight \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --format="value(spec.template.metadata.annotations.run.googleapis.com/ingress)"

gcloud run services describe ter-connect \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --format="value(spec.template.metadata.annotations.run.googleapis.com/ingress)"
```

合格条件:

- `ter-insight` が `internal`
- `ter-connect` が `internal`
- local `curl` で 404 でも異常とみなさない

## 13. よくあるつまずき

### `gcloud builds submit` が失敗する

- build SA や Artifact Registry 権限不足
- Dockerfile path の typo

### `ter-es-mcp` が Cloud Run で readiness を通らない

- 公式 image の既定 bind は `127.0.0.1:8080` で、そのままだと Cloud Run の startup probe に落ちる
- Cloud Run では `--args=http,--address,0.0.0.0:8080` を明示する
- `ES_URL` は secret 注入より、まず `http://<VMのIP>:9200` を plain env で明示した方が切り分けやすい
- probe は `--startup-probe=httpGet.path=/ping,httpGet.port=8080,...` を使う
- `ter-insight` 側は `ES_MCP_URL=http://<VMのIP>:8080/mcp` を使う

### `run deploy` 後に URL は出るが動かない

- `set-env-vars` の依存 URL が古い
- secret 名の typo
- container boot failure

### `planner` / `web` の依存関係が壊れる

- 先に deploy した service の URL をちゃんと拾っていない

## 14. この手順の完了条件

- [ ] `ES_MCP_URL` を GCE 側 MCP に固定した
- [ ] `ter-connpass-mcp` を build / deploy した
- [ ] app image 5 個を build した
- [ ] `ter-insight` を deploy した
- [ ] `ter-connect` を deploy した
- [ ] `ter-planner` を deploy した
- [ ] `ter-web` を deploy した
- [ ] `ter-connpass-sync` を deploy した
- [ ] 最低限の疎通確認を取った

ここまで終わったら、次は `08` の job 運用手順へ進める。
