# env

service/job ごとの環境変数をここで固定する。

## 参照ドキュメント

- operator shell で `export` する変数一覧:
  - [docs/10-env-var-design-and-runtime-reference.md](../../docs/10-env-var-design-and-runtime-reference.md)
- Cloud Run build / deploy:
  - [docs/07-cloud-run-build-and-deploy.md](../../docs/07-cloud-run-build-and-deploy.md)
- sync job 運用:
  - [docs/08-connpass-sync-job-operations.md](../../docs/08-connpass-sync-job-operations.md)
- 日々の開始 / 停止:
  - [docs/09-daily-operations-start-stop.md](../../docs/09-daily-operations-start-stop.md)

## ルール

- secret 値は書かない
- 変数名、必要性、注入元、備考だけを書く
- `localhost` 前提値は Cloud Run 用 URL に置き換える
- この README は **runtime に注入される env** を扱う
- operator shell の `export` 値は `docs/10` で扱う

## 共通チェックリスト

- [ ] `PORT` を Cloud Run 既定動作に任せる
- [ ] `localhost` / `127.0.0.1` を本番 URL へ置換する
- [ ] secret と plain env を分離する
- [ ] 未使用 env を入れない

## `ter-web`

┌────────────────────────────────┬──────────┬────────────────────┬──────────────────────┐
│ 変数名 │ 必須 │ 注入元 │ 備考 │
├────────────────────────────────┼──────────┼────────────────────┼──────────────────────┤
│ `PLANNER_URL` │ yes │ plain env │ `ter-planner` URL │
│ `INSIGHT_URL` │ yes │ plain env │ `ter-insight` URL │
│ `CONNECT_URL` │ yes │ plain env │ `ter-connect` URL │
│ `ES_NODE` │ yes │ secret │ GCE ES endpoint │
│ `ES_API_KEY` │ maybe │ secret │ client auth 用 │
│ `CONNPASS_API_KEY` │ maybe │ secret │ fallback fetch 用 │
│ `GITHUB_PERSONAL_ACCESS_TOKEN` │ maybe │ secret │ merge API 用 │
│ `ADMIN_API_TOKEN` │ yes │ secret │ 管理 API 保護 │
│ `SKILLS_ROOT` │ yes │ plain env │ image 内 path │
│ `OPENUI_REGEN_SLICE` │ no │ plain env │ tuning 用 │
└────────────────────────────────┴──────────┴────────────────────┴──────────────────────┘

- [ ] `PLANNER_URL` を Cloud Run URL にした
- [ ] `INSIGHT_URL` を Cloud Run URL にした
- [ ] `CONNECT_URL` を Cloud Run URL にした
- [ ] `ADMIN_API_TOKEN` を `ter-admin-api-token-<env>` から注入した
- [ ] `SKILLS_ROOT` が image 内で存在する

## `ter-planner`

┌────────────────────────────────┬──────────┬────────────────────┬──────────────────────┐
│ 変数名 │ 必須 │ 注入元 │ 備考 │
├────────────────────────────────┼──────────┼────────────────────┼──────────────────────┤
│ `ES_AGENT_CARD_URL` │ yes │ plain env │ `ter-insight` card │
│ `CONNECT_AGENT_CARD_URL` │ yes │ plain env │ `ter-connect` card │
│ `ES_NODE` │ yes │ secret │ change_log 書込用 │
│ `GOOGLE_API_KEY` │ no │ secret │ dev/暫定のみ │
│ `GOOGLE_GENAI_USE_ENTERPRISE` │ yes │ plain env │ ADC 前提 │
│ `PROVIDER` │ yes │ plain env │ `google` │
│ `MODEL` │ yes │ plain env │ `gemini-3.1-flash-lite` │
│ `GITHUB_PERSONAL_ACCESS_TOKEN` │ maybe │ secret │ workflow 用 │
│ `SKILLS_ROOT` │ yes │ plain env │ image 内 path │
│ `LANGFUSE_PUBLIC_KEY` │ no │ secret │ observability │
│ `LANGFUSE_SECRET_KEY` │ no │ secret │ observability │
│ `LANGFUSE_BASEURL` │ no │ secret │ observability │
└────────────────────────────────┴──────────┴────────────────────┴──────────────────────┘

- [ ] `ES_AGENT_CARD_URL` が `/.well-known/es-agent/agent-card.json` を指す
- [ ] `CONNECT_AGENT_CARD_URL` が `/.well-known/connect-agent/agent-card.json` を指す
- [ ] Gemini 認証方式は ADC を標準にした
- [ ] API key は dev/暫定用途に限定した

## `ter-insight`

┌──────────────────────┬──────────┬────────────┬────────────────────┐
│ 変数名 │ 必須 │ 注入元 │ 備考 │
├──────────────────────┼──────────┼────────────┼────────────────────┤
│ `ES_MCP_URL` │ yes │ plain env │ `ter-es-mcp` URL │
│ `ES_URL` │ yes │ secret │ GCE ES 直アクセス │
│ `ES_API_KEY` │ maybe │ secret │ direct auth 用 │
│ `GOOGLE_API_KEY` │ no │ secret │ dev/暫定のみ │
│ `GOOGLE_GENAI_USE_ENTERPRISE`│ yes │ plain env │ ADC 前提 │
│ `PROVIDER` │ yes │ plain env │ `google` │
│ `MODEL` │ yes │ plain env │ `gemini-3.1-flash-lite` │
│ `SKILLS_ROOT` │ yes │ plain env │ image 内 path │
│ `LANGFUSE_PUBLIC_KEY`│ no │ secret │ observability │
│ `LANGFUSE_SECRET_KEY`│ no │ secret │ observability │
│ `LANGFUSE_BASEURL` │ no │ secret │ observability │
└──────────────────────┴──────────┴────────────┴────────────────────┘

## `ter-connect`

┌──────────────────────┬──────────┬────────────┬──────────────────────┐
│ 変数名 │ 必須 │ 注入元 │ 備考 │
├──────────────────────┼──────────┼────────────┼──────────────────────┤
│ `CONNPASS_MCP_URL` │ yes │ plain env │ private `ter-connpass-mcp` │
│ `GOOGLE_API_KEY` │ no │ secret │ dev/暫定のみ │
│ `GOOGLE_GENAI_USE_ENTERPRISE`│ yes │ plain env │ ADC 前提 │
│ `PROVIDER` │ yes │ plain env │ `google` │
│ `MODEL` │ yes │ plain env │ `gemini-3.1-flash-lite` │
│ `SKILLS_ROOT` │ yes │ plain env │ image 内 path │
│ `LANGFUSE_PUBLIC_KEY`│ no │ secret │ observability │
│ `LANGFUSE_SECRET_KEY`│ no │ secret │ observability │
│ `LANGFUSE_BASEURL` │ no │ secret │ observability │
└──────────────────────┴──────────┴────────────┴──────────────────────┘

- [ ] `runtime-connect` に `ter-connpass-mcp` の `roles/run.invoker` を付けた
- [ ] private Cloud Run 呼び出しの ID token 付与実装と整合している

## `ter-es-mcp`

┌──────────────┬──────────┬────────────┬────────────────────┐
│ 変数名 │ 必須 │ 注入元 │ 備考 │
├──────────────┼──────────┼────────────┼────────────────────┤
│ `ES_URL` │ yes │ secret │ GCE ES endpoint │
│ `ES_API_KEY` │ maybe │ secret │ ES auth │
└──────────────┴──────────┴────────────┴────────────────────┘

## `ter-connpass-mcp`

┌────────────────────┬──────────┬────────────┬────────────────────┐
│ 変数名 │ 必須 │ 注入元 │ 備考 │
├────────────────────┼──────────┼────────────┼────────────────────┤
│ `CONNPASS_API_KEY` │ yes │ secret │ connpass API key │
└────────────────────┴──────────┴────────────┴────────────────────┘

## `ter-connpass-sync`

┌────────────────────┬──────────┬────────────┬────────────────────────┐
│ 変数名 │ 必須 │ 注入元 │ 備考 │
├────────────────────┼──────────┼────────────┼────────────────────────┤
│ `CONNPASS_API_KEY` │ yes │ secret │ connpass API key │
│ `ES_URL` │ yes │ secret │ GCE ES endpoint │
│ `ES_API_KEY` │ maybe │ secret │ ES auth │
│ `PAST_MONTHS` │ no │ plain env │ 既定 `0` │
│ `FUTURE_MONTHS` │ no │ plain env │ 既定 `2` │
│ `KEYWORD` │ no │ plain env │ keyword_or 絞り込み │
└────────────────────┴──────────┴────────────┴────────────────────────┘

- [ ] `PAST_MONTHS=0` を定期用にした
- [ ] 初回バックフィル値を別途記録した
