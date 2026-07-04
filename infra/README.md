# infra

GCP デプロイを **チェックリストで前から潰す** ための実行用ディレクトリ。

## 使い方

- 上から順にチェックする
- 値が未確定の箇所は placeholder のまま残し、決まった時点で埋める
- secrets の実値は書かず、**secret 名** と **参照先** だけを書く

## 実行順

- [x] 1. [gce-elasticsearch/README.md](./gce-elasticsearch/README.md) で Elasticsearch on GCE を固める
- [x] 2. [secrets/README.md](./secrets/README.md) で secret 名と用途を確定する
- [x] 3. [env/README.md](./env/README.md) で service/job ごとの環境変数を確定する
- [x] 4. [cloud-run/README.md](./cloud-run/README.md) で Cloud Run service/job の定義を固める
- [x] 5. [scheduler/README.md](./scheduler/README.md) で Job 起動スケジュール案を固める
- [ ] 6. 手動デプロイで疎通確認する
- [ ] 7. Cloud Build trigger を追加する

## 全体チェックリスト

### Phase 0. GCP プロジェクト準備

- [x] GCP project を 1 つ決める
- [x] 課金を有効化する
- [x] Budget Alert を作る
- [x] 必須 API を有効化する
  - [x] Cloud Run Admin API
  - [x] Cloud Build API
  - [x] Artifact Registry API
  - [x] Secret Manager API
  - [x] Cloud Scheduler API
  - [x] IAM Service Account Credentials API
- [x] 共通 label 方針を決める
  - [x] `app=tech-event-royale`
  - [x] `env=dev|prod`
  - [x] `team=<team-name>`

### Phase 1. 外部依存確定

- [x] GCE VM を 1 台作る
- [x] Docker / Docker Compose で Elasticsearch と ES MCP を載せる
- [x] 永続ディスクを付ける
- [ ] connpass API key を取得する
- [x] Gemini 認証方式を 1 本に決める
  - [x] ADC（Application Default Credentials）
  - [ ] API key
- [ ] GitHub token の用途を決める
  - [ ] PR 操作に使う
  - [ ] 読み取りだけに絞る
- [ ] Langfuse を使うか決める

### Phase 2. Secret / Env / SA

- [x] Secret Manager に必要 secret を作る
- [x] Service Account を作る
- [x] Service Account ごとの IAM 権限を付与する
- [x] service/job ごとの env を確定する
- [x] `ter-web` 管理 API 用 secret を確定する

### Phase 3. Cloud Run 配置

- [ ] `ter-connpass-mcp` を deploy する
- [ ] `ter-insight` を deploy する
- [ ] `ter-connect` を deploy する
- [ ] `ter-planner` を deploy する
- [ ] `ter-web` を deploy する
- [ ] `ter-connpass-sync` job を deploy する

### Phase 4. 疎通確認

- [ ] GCE 上の ES MCP `:8080/mcp` 応答を確認する
- [ ] `ter-connpass-mcp` の `/mcp` 応答を確認する
- [ ] GCE 上の Elasticsearch `:9200` 応答を確認する
- [ ] `ter-insight` の agent card を確認する
- [ ] `ter-connect` の agent card を確認する
- [ ] `ter-planner` の `task-planner` を確認する
- [ ] `ter-web` の `/discovery` を確認する
- [ ] `ter-web` の `/ops` を確認する
- [ ] `ter-web` の `/evolution` を確認する
- [ ] `ter-web` の管理 API が `x-admin-token` なしで 401 になることを確認する
- [ ] `ter-connpass-sync` 実行後に ES へ snapshot doc が入ることを確認する

### Phase 5. 自動化

- [ ] Artifact Registry repository を作る
- [ ] build 用 Service Account を作る
- [ ] Cloud Build trigger を作る
- [ ] `main` push で再デプロイできることを確認する

## ディレクトリ一覧

┌──────────────┬────────────────────────┐
│ パス         │ 内容                   │
├──────────────┼────────────────────────┤
│ `cloud-run/` │ service/job 定義       │
│ `gce-elasticsearch/` │ ES on GCE 方針 │
│ `scheduler/` │ Scheduler 設定         │
│ `secrets/`   │ secret 名と参照整理    │
│ `env/`       │ 環境変数テンプレート   │
└──────────────┴────────────────────────┘
