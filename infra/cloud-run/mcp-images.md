# mcp images

MCP service の image 方針を **現物ベース** で固定する。

## 結論

┌────────────────────┬──────────────────────────────────────────┬────────────────────┬────────────────────────┐
│ service            │ image / source                           │ 方針               │ 根拠                   │
├────────────────────┼──────────────────────────────────────────┼────────────────────┼────────────────────────┤
│ `ter-es-mcp`       │ `docker.elastic.co/mcp/elasticsearch:0.4.0` │ 公式 image を直接使用 │ GCE 上 ES に接続       │
│ `ter-connpass-mcp` │ `infra/cloud-run/dockerfiles/connpass-mcp.Dockerfile` │ repo 内で build して AR へ │ 外部 dir 依存を排除 │
└────────────────────┴──────────────────────────────────────────┴────────────────────┴────────────────────────┘

## `ter-es-mcp`

- [ ] image は `docker.elastic.co/mcp/elasticsearch:0.4.0` を使う
- [ ] command は `http`
- [ ] Cloud Run port は `8080`
- [ ] `/mcp` を endpoint に使う
- [ ] `ES_URL` は GCE 上 Elasticsearch を指す
- [ ] `ES_API_KEY` は必要時のみ secret で渡す

### ローカル現物

┌────────────────────────────────────────────┬──────────────────────────────────────┐
│ ファイル                                   │ 確認内容                             │
├────────────────────────────────────────────┼──────────────────────────────────────┤
│ `/path/to/elasticsearch/compose.yml`        │ `docker.elastic.co/mcp/elasticsearch:0.4.0` │
│ 同上                                       │ `command: http`                      │
│ 同上                                       │ `http://localhost:8080/mcp`          │
└────────────────────────────────────────────┴──────────────────────────────────────┘

### Cloud Run での確定値

```text
image   = docker.elastic.co/mcp/elasticsearch:0.4.0
command = http
port    = 8080
path    = /mcp
```

## `ter-connpass-mcp`

- [ ] source はこの repo ルートを使う
- [ ] image は project の Artifact Registry に push する
- [ ] `connpass-mcp.Dockerfile` を使う
- [ ] Cloud Run port は `3000`
- [ ] `/mcp` を endpoint に使う
- [ ] `CONNPASS_API_KEY` を secret で渡す

### repo 内の現物

┌────────────────────────────────────────────┬──────────────────────────────────────┐
│ ファイル                                   │ 確認内容                             │
├────────────────────────────────────────────┼──────────────────────────────────────┤
│ `infra/cloud-run/dockerfiles/connpass-...` │ `@kajidog/connpass-mcp-server@0...` │
│ `infra/cloud-run/dockerfiles/connpass-...` │ `MCP_HTTP_MODE=true`                │
│ `infra/cloud-run/dockerfiles/connpass-...` │ `MCP_HTTP_PORT=3000`                │
│ `infra/cloud-run/dockerfiles/connpass-...` │ `connpass-mcp-server http`          │
│ `docs/07-cloud-run-build-and-deploy.md`    │ `http://<run-url>/mcp`              │
└────────────────────────────────────────────┴──────────────────────────────────────┘

### 推奨 image 名

```text
${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO}/ter-connpass-mcp:<tag>
```

### build 雛形

```bash
rtk gcloud builds submit . \
  --config=infra/cloud-run/cloudbuild.build-image.yaml \
  --substitutions=_DOCKERFILE=infra/cloud-run/dockerfiles/connpass-mcp.Dockerfile,_IMAGE_NAME=ter-connpass-mcp,_IMAGE_TAG=${IMAGE_TAG}
```

### deploy 雛形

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
  --set-env-vars="NODE_ENV=production,MCP_HTTP_MODE=true,MCP_HTTP_PORT=3000" \
  --set-secrets="CONNPASS_API_KEY=ter-connpass-api-key-${ENV}:latest" \
  --update-labels="app=tech-event-royale,env=${ENV},team=${TEAM_LABEL}"
```

## 未実施

- [ ] 実際の build
- [ ] 実際の deploy
- [ ] 稼働確認
