# preflight

実 build / 実 deploy の **直前確認** をここで潰す。

## 目標

- 実機に触る前に、入力値の穴をゼロにする
- `placeholder の残存` と `依存漏れ` を先に潰す

## 必須入力

┌─────────────────────┬──────────────────────────────┬────────┐
│ 項目                │ 例                           │ 状態   │
├─────────────────────┼──────────────────────────────┼────────┤
│ `PROJECT_ID`        │ `my-gcp-project`             │ [ ]    │
│ `REGION`            │ `asia-northeast1`            │ [ ]    │
│ `ENV`               │ `dev` / `prod`               │ [ ]    │
│ `TEAM_LABEL`        │ `findy-hackathon`            │ [ ]    │
│ `ES URL secret`     │ `ter-es-url-dev`             │ [ ]    │
│ `ES API key secret` │ `ter-es-api-key-dev`         │ [ ] opt│
│ `connpass secret`   │ `ter-connpass-api-key-dev`   │ [ ]    │
│ `Gemini secret`     │ `ter-google-api-key-dev`     │ [ ]    │
└─────────────────────┴──────────────────────────────┴────────┘

## URL placeholder

- [ ] `ter-web` env の `<hash>` を実 URL に置換した
- [ ] `ter-planner` env の `<hash>` を実 URL に置換した
- [ ] `ter-insight` env の `<hash>` を実 URL に置換した
- [ ] `ter-connect` env の `<hash>` を実 URL に置換した
- [ ] `ter-es-mcp` / `ter-connpass-mcp` endpoint path が `/mcp` で一致する
- [ ] `example.run.app` を実 URL に置換した
- [ ] `ter-es-url-<env>` が GCE 上 Elasticsearch を指す

## Build 前確認

- [ ] Artifact Registry repository が存在する
- [ ] runtime Service Account が存在する
- [ ] build-deployer が存在する
- [ ] Secret Manager に required secret がある
- [ ] `ES_API_KEY` を使わないなら secret 未作成でもよいと確認した
- [ ] GCE 上 Elasticsearch が起動している
- [ ] `infra/cloud-run/dockerfiles/*.Dockerfile` が揃っている
- [ ] `infra/cloud-run/cloudbuild.yaml` の共通挙動を理解している
- [ ] private service 呼び出しで OIDC ID token を使う方針を確認した

## Trigger 前確認

- [ ] `infra/cloud-run/triggers/*.env` の placeholder を埋めた
- [ ] included files を trigger ごとに決めた
- [ ] GitHub App 接続済み repo が使える
- [ ] branch は `main` で合っている

## MCP 前確認

- [ ] `ter-es-mcp` image は `docker.elastic.co/mcp/elasticsearch:0.4.0`
- [ ] `ter-connpass-mcp` は `infra/cloud-run/dockerfiles/connpass-mcp.Dockerfile` を使う
- [ ] `ter-connpass-mcp` build source は repo root `.` を使う
- [ ] `ter-connpass-mcp` は port `3000`

## まだやらないこと

- [ ] `gcloud builds submit`
- [ ] `gcloud run deploy`
- [ ] `gcloud beta builds triggers create`
