# cloud-run

Cloud Run service/job の定義とデプロイ順をここで固定する。

## 参照ファイル

- [deploy-commands.md](./deploy-commands.md)
- [iam-roles.md](./iam-roles.md)
- [cloudbuild.yaml](./cloudbuild.yaml)
- [mcp-images.md](./mcp-images.md)
- [preflight.md](./preflight.md)
- [triggers/README.md](./triggers/README.md)

## 補助スクリプト

- [scripts/render-trigger-substitutions.sh](./scripts/render-trigger-substitutions.sh)
- [scripts/preflight-check.sh](./scripts/preflight-check.sh)

## Dockerfile

- [dockerfiles/web.Dockerfile](./dockerfiles/web.Dockerfile)
- [dockerfiles/planner.Dockerfile](./dockerfiles/planner.Dockerfile)
- [dockerfiles/insight.Dockerfile](./dockerfiles/insight.Dockerfile)
- [dockerfiles/connect.Dockerfile](./dockerfiles/connect.Dockerfile)
- [dockerfiles/connpass-sync.Dockerfile](./dockerfiles/connpass-sync.Dockerfile)

## 共通方針

- service は `0.0.0.0:$PORT` で listen する
- 初回は `min instances=0`
- 外部公開が不要な service は ingress / IAM を閉じる
- service 間通信は URL を env で渡す
- sandbox 付き agent は ingress だけでなく egress も管理する

## 共通チェックリスト

- [ ] region を 1 つに決めた
- [ ] Artifact Registry repository を作った
- [x] image naming rule を決めた
- [x] Dockerfile を service/job ごとに用意した
- [x] runtime Service Account を分けた
- [x] CPU / memory / concurrency を暫定値で決めた
- [x] public / private を決めた
- [ ] VPC connector / egress 方針を決めた

## リソース一覧

┌─────────────────────┬─────────┬────────┬──────────────────────┐
│ 名前                │ 種別    │ 公開   │ 用途                 │
├─────────────────────┼─────────┼────────┼──────────────────────┤
│ `ter-web`           │ service │ public │ Next.js UI + BFF     │
│ `ter-planner`       │ service │ private│ Planner / workflow   │
│ `ter-insight`       │ service │ private│ ES Agent             │
│ `ter-connect`       │ service │ private│ Connect Agent        │
│ `ter-es-mcp`        │ service │ private│ Elasticsearch MCP    │
│ `ter-connpass-mcp`  │ service │ private│ connpass MCP         │
│ `ter-connpass-sync` │ job     │ none   │ discovery sync       │
└─────────────────────┴─────────┴────────┴──────────────────────┘

## デプロイ順

- [x] 1. `ter-es-mcp`
- [x] 2. `ter-connpass-mcp`
- [x] 3. `ter-insight`
- [x] 4. `ter-connect`
- [x] 5. `ter-planner`
- [x] 6. `ter-web`
- [x] 7. `ter-connpass-sync`

## `ter-es-mcp`

- [x] 利用 image を確定した
- [x] `ES_URL` を secret から注入した
- [x] `ES_API_KEY` は必要時のみ注入する
- [ ] `/mcp` 応答を確認した

## `ter-connpass-mcp`

- [x] 利用 image を確定した
- [x] `CONNPASS_API_KEY` を secret から注入した
- [x] `MCP_ALLOWED_HOSTS` を Cloud Run URL 群へ設定した
- [x] `MCP_ALLOWED_ORIGINS` を Cloud Run URL 群へ設定した
- [x] `--no-allow-unauthenticated` にした
- [x] `--ingress=internal` にした
- [x] `runtime-connect` に `roles/run.invoker` を付与した
- [ ] `/mcp` 応答を確認した

## `ter-insight`

- [x] image build 方法を確定した
- [x] `ES_MCP_URL` を `ter-es-mcp` に向けた
- [x] `ES_URL` を secret から注入した
- [x] `GOOGLE_API_KEY` を secret から注入した
- [ ] `SKILLS_ROOT` が image 内で存在する
- [ ] `/api/.well-known/es-agent/agent-card.json` を確認した

## `ter-connect`

- [x] image build 方法を確定した
- [x] `CONNPASS_MCP_URL` を `ter-connpass-mcp` に向けた
- [x] private `ter-connpass-mcp` に ID token 付きで接続する
- [x] `GOOGLE_API_KEY` を secret から注入した
- [ ] `SKILLS_ROOT` が image 内で存在する
- [ ] `/api/.well-known/connect-agent/agent-card.json` を確認した

## `ter-planner`

- [x] image build 方法を確定した
- [x] `ES_AGENT_CARD_URL` を `ter-insight` に向けた
- [x] `CONNECT_AGENT_CARD_URL` を `ter-connect` に向けた
- [x] `ES_NODE` を secret から注入した
- [x] `GOOGLE_API_KEY` を secret から注入した
- [ ] `SKILLS_ROOT` が image 内で存在する
- [ ] `task-planner` generate を確認した

## `ter-web`

- [x] image build 方法を確定した
- [x] `PLANNER_URL` を `ter-planner` に向けた
- [x] `INSIGHT_URL` を `ter-insight` に向けた
- [x] `CONNECT_URL` を `ter-connect` に向けた
- [x] `ES_NODE` を公開 ES endpoint に向けた
- [ ] `/discovery` が表示される
- [ ] `/ops` が表示される
- [ ] `/evolution` が表示される

## `ter-connpass-sync`

- [x] job 用 image build 方法を確定した
- [x] `CONNPASS_API_KEY` を secret から注入した
- [x] `ES_URL` を公開 ES endpoint に向けた
- [ ] 手動実行で成功した
- [ ] ES に `discovery_events_snapshot` が入った
- [ ] ES に `discovery_sync_log` が入った

## ランタイム Service Account

┌──────────────────┬──────────────────────────┐
│ SA 名            │ 主用途                   │
├──────────────────┼──────────────────────────┤
│ `runtime-web`    │ `ter-web`                │
│ `runtime-planner`│ `ter-planner`            │
│ `runtime-insight`│ `ter-insight`            │
│ `runtime-connect`│ `ter-connect`            │
│ `runtime-job`    │ `ter-connpass-sync`      │
│ `build-deployer` │ Cloud Build deploy 用    │
└──────────────────┴──────────────────────────┘

## IAM 最低確認

- [ ] runtime SA に Secret Manager Secret Accessor を付けた
- [ ] build SA に Cloud Run Admin を付けた
- [ ] build SA に Service Account User を付けた
- [ ] private service の invoker を呼び出し元 SA へ限定した

## egress 最低確認

- [ ] `ter-insight` / `ter-connect` / `ter-planner` の egress 方針を決めた
- [ ] 必要なら `--vpc-connector` を deploy 経路へ入れた
- [ ] `all-traffic` の場合は NAT / firewall / Private Google Access を確認した
- [ ] public IP 依存の先が残っていないか確認した

## 復旧メモ

- A2A agent card は root ではなく `apiPrefix=/api` 配下で公開される
- `ES_AGENT_CARD_URL` と `CONNECT_AGENT_CARD_URL` は `.../api/.well-known/...` を使う
- `ter-planner` / `ter-insight` / `ter-connect` は `GOOGLE_API_KEY` secret が必須
- `ter-connpass-mcp` は Cloud Run 経由で呼ばれるため `MCP_ALLOWED_HOSTS` / `MCP_ALLOWED_ORIGINS` に Cloud Run URL 群を入れる
- `ter-connpass-mcp` は private service として運用し、`runtime-connect` だけに `roles/run.invoker` を付与する
- `ter-connect` は metadata server 由来の Google ID token を付けて `ter-connpass-mcp` を呼ぶ
- service 間 URL は `run.googleapis.com/urls` から `*.asia-northeast1.run.app` を優先して使う
