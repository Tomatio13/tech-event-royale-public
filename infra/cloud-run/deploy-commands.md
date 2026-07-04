# deploy commands

Cloud Run service/job を手で立ち上げるための **雛形コマンド集**。

## 使い方

- [ ] placeholder を埋める
- [ ] まず `dev` で試す
- [ ] 成功後に Cloud Build へ移す

## 事前に決める値

┌─────────────────────┬──────────────────────────────┐
│ 変数 │ 例 │
├─────────────────────┼──────────────────────────────┤
│ `PROJECT_ID` │ `my-gcp-project` │
│ `REGION` │ `asia-northeast1` │
│ `REPO` │ `tech-event-royale` │
│ `ENV` │ `dev` │
│ `IMAGE_TAG` │ `manual-20260628-01` │
│ `TEAM_LABEL` │ `findy-hackathon` │
│ `WEB_SA` │ `runtime-web@...` │
│ `PLANNER_SA` │ `runtime-planner@...` │
│ `INSIGHT_SA` │ `runtime-insight@...` │
│ `CONNECT_SA` │ `runtime-connect@...` │
│ `JOB_SA` │ `runtime-job@...` │
└─────────────────────┴──────────────────────────────┘

## 共通 export

```bash
rtk export PROJECT_ID="<project-id>"
rtk export REGION="asia-northeast1"
rtk export REPO="tech-event-royale"
rtk export ENV="dev"
rtk export IMAGE_TAG="manual-$(date +%Y%m%d-%H%M)"
rtk export TEAM_LABEL="<team-name>"
rtk export WEB_SA="runtime-web@${PROJECT_ID}.iam.gserviceaccount.com"
rtk export PLANNER_SA="runtime-planner@${PROJECT_ID}.iam.gserviceaccount.com"
rtk export INSIGHT_SA="runtime-insight@${PROJECT_ID}.iam.gserviceaccount.com"
rtk export CONNECT_SA="runtime-connect@${PROJECT_ID}.iam.gserviceaccount.com"
rtk export JOB_SA="runtime-job@${PROJECT_ID}.iam.gserviceaccount.com"
rtk export VPC_CONNECTOR="projects/${PROJECT_ID}/locations/${REGION}/connectors/<connector-name>"
rtk export VPC_EGRESS="all-traffic"
rtk export AR_BASE="${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO}"
```

## VPC / egress 方針

- `High #5` の egress 制限を進める場合、`ter-insight` / `ter-connect` / `ter-planner` は `--vpc-connector` を付ける
- 外向き通信を本当に絞るには `--vpc-egress=all-traffic` を使い、VPC 側で Cloud NAT / firewall / Private Google Access を設計する
- `private-ranges-only` は GCE private IP には有効だが、公開 internet 宛て通信は防げない
- `ter-web` は公開 frontend のため、同じ制約をかけるかは別判断にする

## Artifact Registry

### repository 作成

```bash
rtk gcloud artifacts repositories create "${REPO}" \
  --repository-format=docker \
  --location="${REGION}" \
  --description="Tech Event Royale images"
```

- [ ] 既存 repository 名と衝突しない
- [ ] region を Cloud Run と揃えた

## Image build

### 重要

- Dockerfile は `infra/cloud-run/dockerfiles/` に置く
- build context は **repo root (`.`)** に統一する
- `apps/planner/skills-repo` を複数 image に同梱するため、subdir context は使わない

┌────────────────────┬────────────────────┬────────────────────┐
│ service/job │ image 名 │ 想定 context │
├────────────────────┼────────────────────┼────────────────────┤
│ `ter-web` │ `ter-web` │ `.` │
│ `ter-planner` │ `ter-planner` │ `.` │
│ `ter-insight` │ `ter-insight` │ `.` │
│ `ter-connect` │ `ter-connect` │ `.` │
│ `ter-connpass-sync`│ `ter-connpass-sync`│ `.` │
└────────────────────┴────────────────────┴────────────────────┘

### build 雛形

```bash
rtk gcloud builds submit . \
  --config infra/cloud-run/cloudbuild.yaml \
  --substitutions _DOCKERFILE=infra/cloud-run/dockerfiles/web.Dockerfile,_IMAGE_NAME=ter-web,_RESOURCE_KIND=service,_RESOURCE_NAME=ter-web,_SERVICE_ACCOUNT="${WEB_SA}",_INGRESS=all,_ALLOW_UNAUTH=1,_NO_ALLOW_UNAUTH=,_SET_ENV_VARS="PLANNER_URL=https://ter-planner-<hash>-an.a.run.app,INSIGHT_URL=https://ter-insight-<hash>-an.a.run.app,CONNECT_URL=https://ter-connect-<hash>-an.a.run.app,SKILLS_ROOT=/app/skills-repo,ES_NODE=http://<es-ip>:9200,DISCOVERY_EVENTS_INDEX=discovery_events_snapshot_demo,DISCOVERY_SYNC_LOG_INDEX=discovery_sync_log_demo",_SET_SECRETS="CONNPASS_API_KEY=ter-connpass-api-key-${ENV}:latest,GITHUB_PERSONAL_ACCESS_TOKEN=ter-github-pat-${ENV}:latest,ADMIN_API_TOKEN=ter-admin-api-token-${ENV}:latest" \
```

```bash
rtk gcloud builds submit . \
  --config infra/cloud-run/cloudbuild.yaml \
  --substitutions _DOCKERFILE=infra/cloud-run/dockerfiles/planner.Dockerfile,_IMAGE_NAME=ter-planner,_RESOURCE_KIND=service,_RESOURCE_NAME=ter-planner,_SERVICE_ACCOUNT="${PLANNER_SA}",_INGRESS=all,_ALLOW_UNAUTH=,_NO_ALLOW_UNAUTH=1,_VPC_CONNECTOR="${VPC_CONNECTOR}",_VPC_EGRESS="${VPC_EGRESS}",_SET_ENV_VARS="ES_AGENT_CARD_URL=https://ter-insight-<project-number>.asia-northeast1.run.app/api/.well-known/es-agent/agent-card.json,CONNECT_AGENT_CARD_URL=https://ter-connect-<project-number>.asia-northeast1.run.app/api/.well-known/connect-agent/agent-card.json,PROVIDER=google,MODEL=gemini-3.1-flash-lite,GOOGLE_GENAI_USE_ENTERPRISE=true,SKILLS_ROOT=/app/skills-repo",_SET_SECRETS="ES_NODE=ter-es-url-${ENV}:latest,GOOGLE_API_KEY=ter-google-api-key-${ENV}:latest,GITHUB_PERSONAL_ACCESS_TOKEN=ter-github-pat-${ENV}:latest,LANGFUSE_PUBLIC_KEY=ter-langfuse-public-${ENV}:latest,LANGFUSE_SECRET_KEY=ter-langfuse-secret-${ENV}:latest,LANGFUSE_BASEURL=ter-langfuse-baseurl-${ENV}:latest" \
```

```bash
rtk gcloud builds submit . \
  --config infra/cloud-run/cloudbuild.yaml \
  --substitutions _DOCKERFILE=infra/cloud-run/dockerfiles/insight.Dockerfile,_IMAGE_NAME=ter-insight,_RESOURCE_KIND=service,_RESOURCE_NAME=ter-insight,_SERVICE_ACCOUNT="${INSIGHT_SA}",_INGRESS=all,_ALLOW_UNAUTH=,_NO_ALLOW_UNAUTH=1,_VPC_CONNECTOR="${VPC_CONNECTOR}",_VPC_EGRESS="${VPC_EGRESS}",_SET_ENV_VARS="ES_MCP_URL=http://<gce-ip>:8080/mcp,PROVIDER=google,MODEL=gemini-3.1-flash-lite,GOOGLE_GENAI_USE_ENTERPRISE=true,SKILLS_ROOT=/app/skills-repo",_SET_SECRETS="ES_URL=ter-es-url-${ENV}:latest,GOOGLE_API_KEY=ter-google-api-key-${ENV}:latest,LANGFUSE_PUBLIC_KEY=ter-langfuse-public-${ENV}:latest,LANGFUSE_SECRET_KEY=ter-langfuse-secret-${ENV}:latest,LANGFUSE_BASEURL=ter-langfuse-baseurl-${ENV}:latest" \
```

```bash
rtk gcloud builds submit . \
  --config infra/cloud-run/cloudbuild.yaml \
  --substitutions _DOCKERFILE=infra/cloud-run/dockerfiles/connect.Dockerfile,_IMAGE_NAME=ter-connect,_RESOURCE_KIND=service,_RESOURCE_NAME=ter-connect,_SERVICE_ACCOUNT="${CONNECT_SA}",_INGRESS=all,_ALLOW_UNAUTH=,_NO_ALLOW_UNAUTH=1,_VPC_CONNECTOR="${VPC_CONNECTOR}",_VPC_EGRESS="${VPC_EGRESS}",_SET_ENV_VARS="CONNPASS_MCP_URL=https://ter-connpass-mcp-<project-number>.asia-northeast1.run.app/mcp,PROVIDER=google,MODEL=gemini-3.1-flash-lite,GOOGLE_GENAI_USE_ENTERPRISE=true,SKILLS_ROOT=/app/skills-repo",_SET_SECRETS="GOOGLE_API_KEY=ter-google-api-key-${ENV}:latest,LANGFUSE_PUBLIC_KEY=ter-langfuse-public-${ENV}:latest,LANGFUSE_SECRET_KEY=ter-langfuse-secret-${ENV}:latest,LANGFUSE_BASEURL=ter-langfuse-baseurl-${ENV}:latest" \
```

```bash
rtk gcloud builds submit . \
  --config infra/cloud-run/cloudbuild.yaml \
  --substitutions _DOCKERFILE=infra/cloud-run/dockerfiles/connpass-sync.Dockerfile,_IMAGE_NAME=ter-connpass-sync,_RESOURCE_KIND=job,_RESOURCE_NAME=ter-connpass-sync,_SERVICE_ACCOUNT="${JOB_SA}",_SET_ENV_VARS="PAST_MONTHS=0,FUTURE_MONTHS=2,ES_URL=http://<es-ip>:9200",_SET_SECRETS="CONNPASS_API_KEY=ter-connpass-api-key-${ENV}:latest" \
```

### build only

```bash
rtk gcloud builds submit . \
  --config=infra/cloud-run/cloudbuild.build-image.yaml \
  --substitutions=_DOCKERFILE=infra/cloud-run/dockerfiles/web.Dockerfile,_IMAGE_NAME=ter-web,_IMAGE_TAG=${IMAGE_TAG}
```

```bash
rtk gcloud builds submit . \
  --config=infra/cloud-run/cloudbuild.build-image.yaml \
  --substitutions=_DOCKERFILE=infra/cloud-run/dockerfiles/planner.Dockerfile,_IMAGE_NAME=ter-planner,_IMAGE_TAG=${IMAGE_TAG}
```

```bash
rtk gcloud builds submit . \
  --config=infra/cloud-run/cloudbuild.build-image.yaml \
  --substitutions=_DOCKERFILE=infra/cloud-run/dockerfiles/insight.Dockerfile,_IMAGE_NAME=ter-insight,_IMAGE_TAG=${IMAGE_TAG}
```

```bash
rtk gcloud builds submit . \
  --config=infra/cloud-run/cloudbuild.build-image.yaml \
  --substitutions=_DOCKERFILE=infra/cloud-run/dockerfiles/connect.Dockerfile,_IMAGE_NAME=ter-connect,_IMAGE_TAG=${IMAGE_TAG}
```

```bash
rtk gcloud builds submit . \
  --config=infra/cloud-run/cloudbuild.build-image.yaml \
  --substitutions=_DOCKERFILE=infra/cloud-run/dockerfiles/connpass-sync.Dockerfile,_IMAGE_NAME=ter-connpass-sync,_IMAGE_TAG=${IMAGE_TAG}
```

```bash
rtk gcloud builds submit . \
  --tag "${AR_BASE}/ter-web:${IMAGE_TAG}"
```

## Service deploy

### `ter-es-mcp`

```bash
rtk gcloud run deploy ter-es-mcp \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --image="docker.elastic.co/mcp/elasticsearch:0.4.0" \
  --service-account="${INSIGHT_SA}" \
  --no-allow-unauthenticated \
  --ingress=internal \
  --min-instances=0 \
  --memory=512Mi \
  --cpu=1 \
  --port=8080 \
  --args=http,--address,0.0.0.0:8080 \
  --set-env-vars="ES_URL=http://elastic:${ELASTIC_PASSWORD}@<gce-ip>:9200,ES_MCP_LOG_LEVEL=info" \
  --startup-probe="httpGet.path=/ping,httpGet.port=8080,timeoutSeconds=10,periodSeconds=10,failureThreshold=12" \
  --update-labels="app=tech-event-royale,env=${ENV},team=${TEAM_LABEL}"
```

- [ ] image は `docker.elastic.co/mcp/elasticsearch:0.4.0`
- [ ] `--address 0.0.0.0:8080` を指定した
- [ ] `ES_URL` は Cloud Run から到達可能な Elasticsearch URL を設定した
- [ ] `ES_URL` に認証情報を含めるか、別途 API key を注入した
- [ ] startup probe は `/ping` を使った
- [ ] `/mcp` の path を image 側仕様と一致させた

### `ter-connpass-mcp`

```bash
rtk gcloud builds submit . \
  --config=infra/cloud-run/cloudbuild.build-image.yaml \
  --substitutions=_DOCKERFILE=infra/cloud-run/dockerfiles/connpass-mcp.Dockerfile,_IMAGE_NAME=ter-connpass-mcp,_IMAGE_TAG=${IMAGE_TAG}
```

```bash
rtk gcloud run deploy ter-connpass-mcp \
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
rtk gcloud run services add-iam-policy-binding ter-connpass-mcp \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --member="serviceAccount:${CONNECT_SA}" \
  --role="roles/run.invoker"
```

- [ ] source は repo root `.`
- [ ] Dockerfile は `infra/cloud-run/dockerfiles/connpass-mcp.Dockerfile`
- [ ] endpoint は `/mcp`
- [ ] ingress を `internal` にして外部公開しない
- [ ] `runtime-connect` にだけ `roles/run.invoker` を付与した
- [ ] `MCP_ALLOWED_HOSTS` を Cloud Run hostname 2個へ設定した
- [ ] `MCP_ALLOWED_ORIGINS` を Cloud Run origin 2個へ設定した

### `ter-insight`

```bash
rtk gcloud run deploy ter-insight \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --image="${AR_BASE}/ter-insight:${IMAGE_TAG}" \
  --service-account="${INSIGHT_SA}" \
  --no-allow-unauthenticated \
  --ingress=all \
  --min-instances=0 \
  --memory=1Gi \
  --cpu=1 \
  --vpc-connector="${VPC_CONNECTOR}" \
  --vpc-egress="${VPC_EGRESS}" \
  --set-env-vars="ES_MCP_URL=http://<gce-ip>:8080/mcp,PROVIDER=google,MODEL=gemini-3.1-flash-lite,GOOGLE_GENAI_USE_ENTERPRISE=true,SKILLS_ROOT=/app/skills-repo,MASTRA_DISABLE_STORAGE=true" \
  --set-secrets="ES_URL=ter-es-url-${ENV}:latest,GOOGLE_API_KEY=ter-google-api-key-${ENV}:latest,LANGFUSE_PUBLIC_KEY=ter-langfuse-public-${ENV}:latest,LANGFUSE_SECRET_KEY=ter-langfuse-secret-${ENV}:latest,LANGFUSE_BASEURL=ter-langfuse-baseurl-${ENV}:latest" \
  --update-labels="app=tech-event-royale,env=${ENV},team=${TEAM_LABEL}"
```

### `ter-connect`

```bash
rtk gcloud run deploy ter-connect \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --image="${AR_BASE}/ter-connect:${IMAGE_TAG}" \
  --service-account="${CONNECT_SA}" \
  --no-allow-unauthenticated \
  --ingress=all \
  --min-instances=0 \
  --memory=1Gi \
  --cpu=1 \
  --vpc-connector="${VPC_CONNECTOR}" \
  --vpc-egress="${VPC_EGRESS}" \
  --set-env-vars="CONNPASS_MCP_URL=https://ter-connpass-mcp-<project-number>.asia-northeast1.run.app/mcp,PROVIDER=google,MODEL=gemini-3.1-flash-lite,GOOGLE_GENAI_USE_ENTERPRISE=true,SKILLS_ROOT=/app/skills-repo,MASTRA_DISABLE_STORAGE=true" \
  --set-secrets="GOOGLE_API_KEY=ter-google-api-key-${ENV}:latest,LANGFUSE_PUBLIC_KEY=ter-langfuse-public-${ENV}:latest,LANGFUSE_SECRET_KEY=ter-langfuse-secret-${ENV}:latest,LANGFUSE_BASEURL=ter-langfuse-baseurl-${ENV}:latest" \
  --update-labels="app=tech-event-royale,env=${ENV},team=${TEAM_LABEL}"
```

### `ter-planner`

```bash
rtk gcloud run deploy ter-planner \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --image="${AR_BASE}/ter-planner:${IMAGE_TAG}" \
  --service-account="${PLANNER_SA}" \
  --no-allow-unauthenticated \
  --ingress=all \
  --min-instances=0 \
  --memory=1Gi \
  --cpu=1 \
  --vpc-connector="${VPC_CONNECTOR}" \
  --vpc-egress="${VPC_EGRESS}" \
  --set-env-vars="ES_AGENT_CARD_URL=https://ter-insight-<project-number>.asia-northeast1.run.app/api/.well-known/es-agent/agent-card.json,CONNECT_AGENT_CARD_URL=https://ter-connect-<project-number>.asia-northeast1.run.app/api/.well-known/connect-agent/agent-card.json,PROVIDER=google,MODEL=gemini-3.1-flash-lite,GOOGLE_GENAI_USE_ENTERPRISE=true,SKILLS_ROOT=/app/skills-repo,MASTRA_DISABLE_STORAGE=true" \
  --set-secrets="ES_NODE=ter-es-url-${ENV}:latest,GOOGLE_API_KEY=ter-google-api-key-${ENV}:latest,GITHUB_PERSONAL_ACCESS_TOKEN=ter-github-pat-${ENV}:latest,LANGFUSE_PUBLIC_KEY=ter-langfuse-public-${ENV}:latest,LANGFUSE_SECRET_KEY=ter-langfuse-secret-${ENV}:latest,LANGFUSE_BASEURL=ter-langfuse-baseurl-${ENV}:latest" \
  --update-labels="app=tech-event-royale,env=${ENV},team=${TEAM_LABEL}"
```

### `ter-web`

```bash
rtk gcloud run deploy ter-web \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --image="${AR_BASE}/ter-web:${IMAGE_TAG}" \
  --service-account="${WEB_SA}" \
  --allow-unauthenticated \
  --ingress=all \
  --min-instances=0 \
  --memory=1Gi \
  --cpu=1 \
  --set-env-vars="PLANNER_URL=https://ter-planner-<hash>-an.a.run.app,INSIGHT_URL=https://ter-insight-<hash>-an.a.run.app,CONNECT_URL=https://ter-connect-<hash>-an.a.run.app,SKILLS_ROOT=/app/skills-repo,ES_NODE=http://<es-ip>:9200,DISCOVERY_EVENTS_INDEX=discovery_events_snapshot_demo,DISCOVERY_SYNC_LOG_INDEX=discovery_sync_log_demo" \
  --set-secrets="CONNPASS_API_KEY=ter-connpass-api-key-${ENV}:latest,GITHUB_PERSONAL_ACCESS_TOKEN=ter-github-pat-${ENV}:latest" \
  --update-labels="app=tech-event-royale,env=${ENV},team=${TEAM_LABEL}"
```

## Job deploy

### `ter-connpass-sync`

```bash
rtk gcloud run jobs deploy ter-connpass-sync \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --image="${AR_BASE}/ter-connpass-sync:${IMAGE_TAG}" \
  --service-account="${JOB_SA}" \
  --memory=512Mi \
  --cpu=1 \
  --max-retries=1 \
  --parallelism=1 \
  --tasks=1 \
  --set-env-vars="PAST_MONTHS=0,FUTURE_MONTHS=2,ES_URL=http://<es-ip>:9200" \
  --set-secrets="CONNPASS_API_KEY=ter-connpass-api-key-${ENV}:latest" \
  --labels="app=tech-event-royale,env=${ENV},team=${TEAM_LABEL}"
```

### 手動実行

```bash
rtk gcloud run jobs execute ter-connpass-sync \
  --project="${PROJECT_ID}" \
  --region="${REGION}"
```

- 手動実行の運用手順は `docs/08-connpass-sync-job-operations.md` を参照

## 疎通確認

### URL 確認

```bash
rtk gcloud run services describe ter-web \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --format='value(status.url)'
```

### agent card 確認

`ter-insight` / `ter-connect` / `ter-planner` は `--ingress=all` でも
`--no-allow-unauthenticated` 前提なので、ローカル端末からの direct curl では
403 になる。疎通確認は Cloud Run 間呼び出しか、ID token 付き request で行う。

## egress hardening

- [ ] `ter-insight` / `ter-connect` / `ter-planner` に `--vpc-connector` を付けた
- [ ] `--vpc-egress=all-traffic` を選び、外向き通信を VPC 側で制御する方針にした
- [ ] Elasticsearch は public IP ではなく private 到達経路へ寄せた
- [ ] Google API / Cloud Run 間通信に必要な NAT / Private Google Access を確認した

```bash
rtk gcloud run services describe ter-insight \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --format='value(spec.template.metadata.annotations.run.googleapis.com/ingress)'
```

```bash
rtk gcloud run services describe ter-connect \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --format='value(spec.template.metadata.annotations.run.googleapis.com/ingress)'
```

### Job 実行一覧

```bash
rtk gcloud run jobs executions list \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --job=ter-connpass-sync
```
