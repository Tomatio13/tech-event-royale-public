# trigger create commands

この repo 向け Cloud Build trigger 作成コマンドを具体化する。

## 固定値

┌────────────────┬────────────────────────────┐
│ 項目           │ 値                         │
├────────────────┼────────────────────────────┤
│ GitHub owner   │ `Tomatio13`               │
│ GitHub repo    │ `tech-event-royale`       │
│ branch pattern │ `^main$`                  │
│ build config   │ `infra/cloud-run/cloudbuild.yaml` │
└────────────────┴────────────────────────────┘

## 事前 export

```bash
rtk export PROJECT_ID="your-gcp-project-id"
rtk export REGION="asia-northeast1"
rtk export ENV="dev"
rtk export TEAM_LABEL="tech-event-royale"
```

## `ter-web-main`

```bash
rtk gcloud beta builds triggers create github \
  --project="${PROJECT_ID}" \
  --name="ter-web-main" \
  --repo-name="tech-event-royale" \
  --repo-owner="Tomatio13" \
  --branch-pattern="^main$" \
  --build-config="infra/cloud-run/cloudbuild.yaml" \
  --substitutions="$(tr '\n' ',' < infra/cloud-run/triggers/web.env | sed 's/,$//')" \
  --include-logs-with-status
```

- [ ] included files に `apps/web/**,apps/planner/skills-repo/**,infra/cloud-run/**` を入れる

## `ter-planner-main`

```bash
rtk gcloud beta builds triggers create github \
  --project="${PROJECT_ID}" \
  --name="ter-planner-main" \
  --repo-name="tech-event-royale" \
  --repo-owner="Tomatio13" \
  --branch-pattern="^main$" \
  --build-config="infra/cloud-run/cloudbuild.yaml" \
  --substitutions="$(tr '\n' ',' < infra/cloud-run/triggers/planner.env | sed 's/,$//')" \
  --include-logs-with-status
```

- [ ] included files に `apps/planner/**,infra/cloud-run/**` を入れる

## `ter-insight-main`

```bash
rtk gcloud beta builds triggers create github \
  --project="${PROJECT_ID}" \
  --name="ter-insight-main" \
  --repo-name="tech-event-royale" \
  --repo-owner="Tomatio13" \
  --branch-pattern="^main$" \
  --build-config="infra/cloud-run/cloudbuild.yaml" \
  --substitutions="$(tr '\n' ',' < infra/cloud-run/triggers/insight.env | sed 's/,$//')" \
  --include-logs-with-status
```

- [ ] included files に `apps/insight/**,apps/planner/skills-repo/**,infra/cloud-run/**` を入れる

## `ter-connect-main`

```bash
rtk gcloud beta builds triggers create github \
  --project="${PROJECT_ID}" \
  --name="ter-connect-main" \
  --repo-name="tech-event-royale" \
  --repo-owner="Tomatio13" \
  --branch-pattern="^main$" \
  --build-config="infra/cloud-run/cloudbuild.yaml" \
  --substitutions="$(tr '\n' ',' < infra/cloud-run/triggers/connect.env | sed 's/,$//')" \
  --include-logs-with-status
```

- [ ] included files に `apps/connect/**,apps/planner/skills-repo/**,infra/cloud-run/**` を入れる

## `ter-sync-main`

```bash
rtk gcloud beta builds triggers create github \
  --project="${PROJECT_ID}" \
  --name="ter-sync-main" \
  --repo-name="tech-event-royale" \
  --repo-owner="Tomatio13" \
  --branch-pattern="^main$" \
  --build-config="infra/cloud-run/cloudbuild.yaml" \
  --substitutions="$(tr '\n' ',' < infra/cloud-run/triggers/connpass-sync.env | sed 's/,$//')" \
  --include-logs-with-status
```

- [ ] included files に `jobs/connpass-sync/**,infra/cloud-run/**` を入れる

## `ter-connpass-mcp`

これはこの repo の source で作る。

- [ ] source はこの repo root を使う
- [ ] `infra/cloud-run/dockerfiles/connpass-mcp.Dockerfile` を build-config 側から参照できる
- [ ] Artifact Registry push 先を同じ project に揃える
- [ ] `main` push 時 build trigger を別途作る

## 未実施

- [ ] 実 trigger 作成
- [ ] Console 上の included files 設定
- [ ] 手動起動確認
