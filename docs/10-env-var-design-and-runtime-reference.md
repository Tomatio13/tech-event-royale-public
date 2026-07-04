# 環境変数設計と参照先マップ

> 対象:
>
> - `01` から `09` の手順を通した
> - `export` した値と runtime env の関係を整理したい
> - どこで何を設計すべきかを後から追えるようにしたい

## この文書の役割

- operator shell で `export` する値を一覧化する
- Cloud Run / Cloud Scheduler / GCE VM が参照する値を分ける
- plain env / secret / deploy 後 URL の責務を分ける
- 「どこに入れ忘れると壊れるか」を把握できるようにする

## 先に結論

- `export` する値は **手元の CLI 作業用**
- Cloud Run service / job が参照する値は **deploy 時の `--set-env-vars` / `--set-secrets`**
- Secret Manager の名前は **固定**
- deploy 後に確定する URL は **次段の service に受け渡す**
- 失敗しやすいのは:
  - Cloud Run URL の取り違え
  - `api/.well-known/...` の card URL 漏れ
- secret 名はあるが consumer 側に注入していないケース
- 管理 API 用 token を `ter-web` に入れ忘れるケース

## 1. まず区別するもの

┌────────────────────┬────────────────────┬────────────────────┐
│ 種別 │ 例 │ 主な利用箇所 │
├────────────────────┼────────────────────┼────────────────────┤
│ shell export │ `PROJECT_ID` │ 手元の gcloud │
│ secret 名 │ `ter-es-url-dev` │ Secret Manager │
│ runtime plain env │ `PLANNER_URL` │ Cloud Run service │
│ runtime secret env │ `ES_NODE` │ Cloud Run service │
│ deploy後 URL │ `INSIGHT_URL` │ 次段 deploy 時 │
└────────────────────┴────────────────────┴────────────────────┘

## 2. 共通 shell export

この層は operator が terminal で持つ。

┌──────────────────┬────────────────────┬────────────────────┬────────────────────┐
│ 変数名 │ 主な定義手順 │ 使う場面 │ 参照先 │
├──────────────────┼────────────────────┼────────────────────┼────────────────────┤
│ `PROJECT_ID` │ 01,06,07,08,09 │ 全 gcloud 共通 │ 手元 CLI │
│ `REGION` │ 01,06,07,08,09 │ Run/Scheduler │ 手元 CLI │
│ `ZONE` │ 01,03 │ GCE 作成 │ 手元 CLI │
│ `ENV` │ 04,06,07 │ secret 名 suffix │ 手元 CLI │
│ `TEAM_LABEL` │ 06,07 │ labels │ 手元 CLI │
│ `REPO` │ 06,07 │ Artifact Registry │ 手元 CLI │
│ `IMAGE_TAG` │ 06,07 │ build/deploy │ 手元 CLI │
│ `AR_BASE` │ 06,07 │ image path │ 手元 CLI │
└──────────────────┴────────────────────┴────────────────────┴────────────────────┘

設計メモ:

- `PROJECT_ID` / `REGION` / `ENV` は最上位の基準値
- `AR_BASE` は `PROJECT_ID` `REGION` `REPO` から導出する
- `IMAGE_TAG` は再現できる名前にする

## 3. Service Account 系 shell export

┌──────────────────┬────────────────────┬────────────────────┬────────────────────┐
│ 変数名 │ 定義手順 │ 値の意味 │ 実際の利用先 │
├──────────────────┼────────────────────┼────────────────────┼────────────────────┤
│ `WEB_SA` │ 05,06,07 │ `ter-web` 実行者 │ `gcloud run deploy`│
│ `PLANNER_SA` │ 05,06,07 │ planner 実行者 │ `gcloud run deploy`│
│ `INSIGHT_SA` │ 05,06,07 │ insight 実行者 │ `gcloud run deploy`│
│ `CONNECT_SA` │ 05,06,07 │ connect 実行者 │ `gcloud run deploy`│
│ `JOB_SA` │ 05,06,07,08 │ sync job 実行者 │ `gcloud run jobs` │
│ `BUILD_SA` │ 05,06 │ build deployer │ Cloud Build/IAM │
│ `SCHEDULER_SA` │ 05,08 │ scheduler runner │ Scheduler auth │
└──────────────────┴────────────────────┴────────────────────┴────────────────────┘

設計メモ:

- ここは runtime env ではない
- Cloud Run に入るのではなく、Cloud Run の実行主体を決める

## 4. GCE / 外部接続系 shell export

┌──────────────────────┬────────────────────┬────────────────────┬────────────────────┐
│ 変数名 │ 定義手順 │ 値の意味 │ 参照先 │
├──────────────────────┼────────────────────┼────────────────────┼────────────────────┤
│ `STATIC_IP_ADDRESS` │ 03,07 │ ES VM の固定 IP │ 手元 CLI │
│ `ES_URL` │ 04 │ ES 直 URL │ secret 作成用 │
│ `ES_MCP_URL` │ 07 │ ES MCP URL │ insight deploy │
│ `CONNPASS_MCP_URL` │ 07 │ connpass MCP URL │ connect deploy │
│ `INSIGHT_URL` │ 07 │ insight URL │ web/planner deploy │
│ `CONNECT_URL` │ 07 │ connect URL │ web/planner deploy │
│ `PLANNER_URL` │ 07 │ planner URL │ web deploy │
│ `WEB_URL` │ 07,09 │ web URL │ 疎通確認 │
└──────────────────────┴────────────────────┴────────────────────┴────────────────────┘

設計メモ:

- `ES_MCP_URL` は **GCE VM 上の ES MCP** を向く
- `INSIGHT_URL` / `CONNECT_URL` / `PLANNER_URL` / `WEB_URL` は deploy 後に確定する
- ここを拾い直さずに古い値を使うと依存先 mismatch が起きる

## 5. A2A / agent card 用 shell export

┌──────────────────────────┬────────────────────┬────────────────────┬────────────────────┐
│ 変数名 │ 定義手順 │ 値の意味 │ 次の参照先 │
├──────────────────────────┼────────────────────┼────────────────────┼────────────────────┤
│ `ES_AGENT_CARD_URL` │ 07 │ insight card URL │ planner runtime │
│ `CONNECT_AGENT_CARD_URL` │ 07 │ connect card URL │ planner runtime │
│ `RUN_JOB_URI` │ 08 │ Run Jobs API URI │ Scheduler target │
└──────────────────────────┴────────────────────┴────────────────────┴────────────────────┘

重要:

- card URL は root ではなく `.../api/.well-known/...`
- ここを `/.well-known/...` にすると planner が remote agent を解決できない

## 6. Scheduler 系 shell export

┌──────────────────────┬────────────────────┬────────────────────┬────────────────────┐
│ 変数名 │ 定義手順 │ 値の意味 │ 参照先 │
├──────────────────────┼────────────────────┼────────────────────┼────────────────────┤
│ `SCHEDULER_NAME` │ 08,09 │ job 名 │ gcloud scheduler │
│ `SCHEDULER_SCHEDULE` │ 08 │ cron │ scheduler create │
│ `SCHEDULER_TIME_ZONE`│ 08 │ timezone │ scheduler create │
│ `SCHEDULER_SA` │ 08 │ OAuth 実行主体 │ scheduler create │
└──────────────────────┴────────────────────┴────────────────────┴────────────────────┘

## 7. Secret 名と consumer

secret 自体の名前は Cloud Run にそのまま入らない。`--set-secrets` で env 名へ写像される。

┌────────────────────────────┬────────────────────┬────────────────────┬────────────────────┐
│ Secret 名 │ env 名 │ consumer │ 主用途 │
├────────────────────────────┼────────────────────┼────────────────────┼────────────────────┤
│ `ter-es-url-${ENV}` │ `ES_URL` │ insight, sync job │ ES 直アクセス │
│ `ter-es-url-${ENV}` │ `ES_NODE` │ web, planner │ ES 直アクセス │
│ `ter-connpass-api-key-...` │ `CONNPASS_API_KEY` │ web, mcp, sync job │ connpass API │
│ `ter-google-api-key-...` │ `GOOGLE_API_KEY` │ planner系各種 │ dev/暫定 LLM auth │
│ `ter-es-api-key-${ENV}` │ `ES_API_KEY` │ web, insight, sync │ ES auth │
│ `ter-github-pat-${ENV}` │ `GITHUB_PERS...` │ web, planner │ GitHub 操作 │
│ `ter-admin-api-token...` │ `ADMIN_API...` │ web │ 管理 API 認証 │
│ `ter-langfuse-public-...` │ `LANGFUSE_PU...` │ planner系各種 │ observability │
│ `ter-langfuse-secret-...` │ `LANGFUSE_SE...` │ planner系各種 │ observability │
│ `ter-langfuse-baseurl-...` │ `LANGFUSE_BA...` │ planner系各種 │ observability │
└────────────────────────────┴────────────────────┴────────────────────┴────────────────────┘

補足:

- 同じ secret `ter-es-url-${ENV}` を `ES_URL` と `ES_NODE` の別名で注入している
- これは consumer 実装の既存差分を吸収するため

## 8. Cloud Run runtime plain env

### `ter-web`

┌────────────────────┬────────────────────┬────────────────────┬────────────────────┐
│ env 名 │ 値の作り方 │ 参照コード │ 主用途 │
├────────────────────┼────────────────────┼────────────────────┼────────────────────┤
│ `PLANNER_URL` │ `PLANNER_URL` │ chat/workflow API │ planner 呼出し │
│ `INSIGHT_URL` │ `INSIGHT_URL` │ skill flags 系 │ insight 呼出し │
│ `CONNECT_URL` │ `CONNECT_URL` │ skill flags 系 │ connect 呼出し │
│ `SKILLS_ROOT` │ `/app/skills-repo` │ chat/ops/evolution │ skill 読み込み │
│ `ADMIN_API_TOKEN` │ secret 注入 │ adminApiAuth.ts │ 管理 API 認証 │
│ `OPENUI_REGEN_...` │ 任意 tuning 値 │ openuiPipeline │ 描画 tuning │
└────────────────────┴────────────────────┴────────────────────┴────────────────────┘

### `ter-planner`

┌────────────────────┬────────────────────┬────────────────────┬────────────────────┐
│ env 名 │ 値の作り方 │ 参照コード │ 主用途 │
├────────────────────┼────────────────────┼────────────────────┼────────────────────┤
│ `ES_AGENT_CARD...` │ `ES_AGENT_CARD...` │ remote-agents │ insight A2A │
│ `CONNECT_AGENT...` │ `CONNECT_AGENT...` │ remote-agents │ connect A2A │
│ `PROVIDER` │ `google` │ model.ts │ LLM provider │
│ `MODEL` │ `gemini-3.1-flash-lite` │ model.ts │ LLM model │
│ `GOOGLE_GENAI...` │ `true` │ model/auth │ enterprise mode │
│ `SKILLS_ROOT` │ `/app/skills-repo` │ workspace.ts │ skill root │
│ `MASTRA_DISAB...` │ `true` │ index.ts │ in-memory化 │
│ `MASTRA_DB_URL` │ 任意 │ index.ts │ storage URL │
└────────────────────┴────────────────────┴────────────────────┴────────────────────┘

補足:

- `ter-connect` は private `ter-connpass-mcp` に対して Google ID token 付き fetch を使う
- そのため `CONNPASS_MCP_URL` は public endpoint 前提ではない

### `ter-insight`

┌────────────────────┬────────────────────┬────────────────────┬────────────────────┐
│ env 名 │ 値の作り方 │ 参照コード │ 主用途 │
├────────────────────┼────────────────────┼────────────────────┼────────────────────┤
│ `ES_MCP_URL` │ `ES_MCP_URL` │ skill/tools │ ES MCP 呼出し │
│ `PROVIDER` │ `google` │ model.ts │ LLM provider │
│ `MODEL` │ `gemini-3.1-flash-lite` │ model.ts │ LLM model │
│ `GOOGLE_GENAI...` │ `true` │ model/auth │ enterprise mode │
│ `SKILLS_ROOT` │ `/app/skills-repo` │ workspace.ts │ skill root │
│ `MASTRA_DISAB...` │ `true` │ index.ts │ in-memory化 │
│ `MASTRA_DB_URL` │ 任意 │ index.ts │ storage URL │
└────────────────────┴────────────────────┴────────────────────┴────────────────────┘

補足:

- `ter-insight` は起動時に `ES_MCP_URL` へ `mcp.listTools()` を実行する
- そのため `ter-insight` が `Ready` なら、少なくとも起動時の `ter-es-mcp` 接続は成功している

### `ter-connect`

┌────────────────────┬────────────────────┬────────────────────┬────────────────────┐
│ env 名 │ 値の作り方 │ 参照コード │ 主用途 │
├────────────────────┼────────────────────┼────────────────────┼────────────────────┤
│ `CONNPASS_MCP_URL` │ `CONNPASS_MCP_URL` │ mcp client │ connpass MCP │
│ `PROVIDER` │ `google` │ model.ts │ LLM provider │
│ `MODEL` │ `gemini-3.1-flash-lite` │ model.ts │ LLM model │
│ `GOOGLE_GENAI...` │ `true` │ model/auth │ enterprise mode │
│ `SKILLS_ROOT` │ `/app/skills-repo` │ workspace.ts │ skill root │
│ `MASTRA_DISAB...` │ `true` │ index.ts │ in-memory化 │
│ `MASTRA_DB_URL` │ 任意 │ index.ts │ storage URL │
└────────────────────┴────────────────────┴────────────────────┴────────────────────┘

### `ter-connpass-mcp`

┌────────────────────┬────────────────────┬────────────────────┬────────────────────┐
│ env 名 │ 値の作り方 │ 参照先 │ 主用途 │
├────────────────────┼────────────────────┼────────────────────┼────────────────────┤
│ `NODE_ENV` │ `production` │ MCP server │ 実行モード │
│ `MCP_HTTP_MODE` │ `true` │ MCP server │ HTTP mode │
│ `MCP_HTTP_PORT` │ `3000` │ MCP server │ listen port │
│ `MCP_ALLOWED_...` │ Cloud Run hosts │ MCP server │ Host 制約 │
│ `MCP_ALLOWED_...` │ Cloud Run origins │ MCP server │ Origin 制約 │
└────────────────────┴────────────────────┴────────────────────┴────────────────────┘

### `ter-connpass-sync`

┌────────────────────┬────────────────────┬────────────────────┬────────────────────┐
│ env 名 │ 値の作り方 │ 参照コード │ 主用途 │
├────────────────────┼────────────────────┼────────────────────┼────────────────────┤
│ `PAST_MONTHS` │ `0` など │ sync script │ 過去範囲 │
│ `FUTURE_MONTHS` │ `2` など │ sync script │ 未来範囲 │
│ `KEYWORD` │ 任意 │ sync script │ 絞り込み │
└────────────────────┴────────────────────┴────────────────────┴────────────────────┘

注意:

- `FUTURE_MONTHS` と `PAST_MONTHS` は今の script 未使用なら、将来仕様と現在実装を揃える余地がある
- ただし deploy 手順では既に運用値として残している

## 9. Cloud Run runtime secret env

┌────────────────────┬────────────────────┬────────────────────┬────────────────────┐
│ env 名 │ consumer │ 参照コード │ 主用途 │
├────────────────────┼────────────────────┼────────────────────┼────────────────────┤
│ `ES_NODE` │ web, planner │ ES client/change │ ES 書込/読込 │
│ `ES_URL` │ insight, sync job │ es-search/sync │ ES 直アクセス │
│ `ES_API_KEY` │ web/insight/sync │ ES client/sync │ ES auth │
│ `CONNPASS_API_KEY` │ web/mcp/sync │ fallback/sync │ connpass API │
│ `GOOGLE_API_KEY` │ planner系各種 │ model auth │ dev/暫定 auth │
│ `GITHUB_PERS...` │ web, planner │ merge/workflow │ GitHub 操作 │
│ `ADMIN_API...` │ web │ adminApiAuth.ts │ 管理 API 認証 │
│ `LANGFUSE_PU...` │ planner系各種 │ index.ts │ observability │
│ `LANGFUSE_SE...` │ planner系各種 │ index.ts │ observability │
│ `LANGFUSE_BA...` │ planner系各種 │ index.ts │ observability │
└────────────────────┴────────────────────┴────────────────────┴────────────────────┘

## 10. どこで設計するか

┌──────────────────────┬────────────────────┬────────────────────┬────────────────────┐
│ 項目 │ 決める場所 │ 固める時点 │ 例 │
├──────────────────────┼────────────────────┼────────────────────┼────────────────────┤
│ project/region │ 01 │ 最初 │ `PROJECT_ID` │
│ GCE ES endpoint │ 03,04 │ VM 作成後 │ `STATIC_IP...` │
│ secret 名 │ 04 │ secret 作成前 │ `ter-es-url-dev` │
│ SA 名 │ 05 │ IAM 設計時 │ `runtime-web` │
│ image/tag │ 06 │ build 前 │ `IMAGE_TAG` │
│ service 間 URL │ 07 │ deploy 後 │ `PLANNER_URL` │
│ job / scheduler 値 │ 08 │ 運用設計時 │ `SCHEDULER_NAME` │
│ daily operation 値 │ 09 │ 日次運用時 │ `WEB_URL` │
└──────────────────────┴────────────────────┴────────────────────┴────────────────────┘

## 11. 今回よく壊れた点

- `CONNECT_AGENT_CARD_URL` / `ES_AGENT_CARD_URL` を `/.well-known/...` にしてしまう
- Cloud Run URL を `...-an.a.run.app` と `...asia-northeast1.run.app` で混在させる
- secret は作ったが `--set-secrets` で consumer に渡していない
- `runtime-web` に `ter-insight` / `ter-connect` invoke 権限を付け忘れる
- `ADMIN_API_TOKEN` を `ter-web` に注入せず `/api/workflow/start` と `/api/merge-pr` が常時 401 になる
- `MCP_ALLOWED_HOSTS` / `MCP_ALLOWED_ORIGINS` に実際の Cloud Run host を入れていない
- `GOOGLE_API_KEY` を入れずに `gemini-3.1-flash-lite` を使う

## 12. 運用チェックリスト

- [ ] shell export と runtime env を混同していない
- [ ] secret 名と env 名の写像を確認した
- [ ] deploy 後 URL を次段に受け渡した
- [ ] `api/.well-known/...` の card URL を使った
- [ ] consumer 側 SA の IAM も確認した

## 13. 現在値を一括で拾うシェル

現在の設定値をあとから棚卸ししたい時は、このシェルを使う。

- [collect-current-runtime-state.sh](../infra/cloud-run/scripts/collect-current-runtime-state.sh)

### 13.1 何を拾うか

- Cloud Run service
  - URL
  - image
  - service account
  - env
  - IAM policy
- Cloud Run job
  - image
  - service account
  - env
  - IAM policy
- Cloud Scheduler
  - schedule
  - timezone
  - target URI
  - auth service account
- Service Account 一覧
- Secret 一覧
- 再利用用 `export` 群

### 13.2 基本実行

```bash
infra/cloud-run/scripts/collect-current-runtime-state.sh \
  --project "tech-event-royale-dev" \
  --region "asia-northeast1"
```

### 13.3 secret の実値も含める

既定では secret の中身は出さない。

```bash
infra/cloud-run/scripts/collect-current-runtime-state.sh \
  --project "tech-event-royale-dev" \
  --region "asia-northeast1" \
  --env "dev" \
  --include-secret-values
```

注意:

- `--include-secret-values` は扱いに注意する
- 画面共有中や、そのまま commit する場所への出力は避ける

### 13.4 出力先

既定出力:

- `tmp/runtime-state-<timestamp>/exports.sh`
- `tmp/runtime-state-<timestamp>/report.md`
- `tmp/runtime-state-<timestamp>/raw/*.json`

任意の出力先を指定する場合:

```bash
infra/cloud-run/scripts/collect-current-runtime-state.sh \
  --project "tech-event-royale-dev" \
  --region "asia-northeast1" \
  --output-dir "./tmp/runtime-state-manual"
```

### 13.5 各出力の使い分け

┌──────────────────┬────────────────────┬────────────────────┐
│ ファイル │ 用途 │ 主な中身 │
├──────────────────┼────────────────────┼────────────────────┤
│ `exports.sh` │ 再実行用 │ `export` 一覧 │
│ `report.md` │ 人間向け確認 │ URL/SA/secret参照 │
│ `raw/*.json` │ 詳細調査 │ gcloud 生出力 │
└──────────────────┴────────────────────┴────────────────────┘

### 13.6 使うタイミング

- 大きめの deploy の直後
- 障害を直して値が変わった直後
- `docs/10` や `infra/env` を見直す前
- 他人に引き継ぐ前

### 13.7 補足

- `ENV` は未指定なら `ter-web` の label から推定する
