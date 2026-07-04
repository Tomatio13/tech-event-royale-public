# triggers

Cloud Build trigger を **service ごとに分けて** 作る。

## 方針

- 1 trigger = 1 resource
- `main` push で自動 build/deploy
- path filter で不要 rebuild を避ける
- `ter-es-mcp` は外部 image なので trigger 不要

## trigger 一覧

┌──────────────────────┬─────────────────────┬────────────────────┬────────────────────┐
│ trigger 名           │ 対象                │ source             │ 備考               │
├──────────────────────┼─────────────────────┼────────────────────┼────────────────────┤
│ `ter-web-main`       │ `ter-web`           │ この repo          │ root context build │
│ `ter-planner-main`   │ `ter-planner`       │ この repo          │ root context build │
│ `ter-insight-main`   │ `ter-insight`       │ この repo          │ root context build │
│ `ter-connect-main`   │ `ter-connect`       │ この repo          │ root context build │
│ `ter-sync-main`      │ `ter-connpass-sync` │ この repo          │ Cloud Run Job      │
│ `ter-connpass-mcp`   │ `ter-connpass-mcp`  │ 外部 repo/local    │ 別 repo trigger    │
└──────────────────────┴─────────────────────┴────────────────────┴────────────────────┘

## この repo 用 substitutions

- [web.env](./web.env)
- [planner.env](./planner.env)
- [insight.env](./insight.env)
- [connect.env](./connect.env)
- [connpass-sync.env](./connpass-sync.env)
- [create-commands.md](./create-commands.md)

## 補助スクリプト

- [../scripts/render-trigger-substitutions.sh](../scripts/render-trigger-substitutions.sh)

## trigger 作成手順

1. [ ] GitHub App 連携済み repository を選ぶ
2. [ ] branch を `^main$` に固定する
3. [ ] config を `infra/cloud-run/cloudbuild.yaml` に固定する
4. [ ] substitutions file の内容を trigger に転記する
5. [ ] included files を設定する
6. [ ] dry run 相当で 1 回手動発火する

## included files 推奨

┌──────────────────────┬────────────────────────────────────────────┐
│ trigger              │ included files                             │
├──────────────────────┼────────────────────────────────────────────┤
│ `ter-web-main`       │ `apps/web/**`,`apps/planner/skills-repo/**`,`infra/cloud-run/**` │
│ `ter-planner-main`   │ `apps/planner/**`,`infra/cloud-run/**`     │
│ `ter-insight-main`   │ `apps/insight/**`,`apps/planner/skills-repo/**`,`infra/cloud-run/**` │
│ `ter-connect-main`   │ `apps/connect/**`,`apps/planner/skills-repo/**`,`infra/cloud-run/**` │
│ `ter-sync-main`      │ `jobs/connpass-sync/**`,`infra/cloud-run/**` │
└──────────────────────┴────────────────────────────────────────────┘

## gcloud 雛形

```bash
rtk gcloud beta builds triggers create github \
  --project="${PROJECT_ID}" \
  --name="ter-web-main" \
  --repo-name="<repo-name>" \
  --repo-owner="<github-owner>" \
  --branch-pattern="^main$" \
  --build-config="infra/cloud-run/cloudbuild.yaml" \
  --include-logs-with-status
```

## 未実施

- [ ] trigger 実作成
- [ ] path filter 実投入
- [ ] 1 回目の手動起動
