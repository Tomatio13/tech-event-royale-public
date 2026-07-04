# secrets

Secret の **実値は書かず**、名前・用途・参照先だけを管理する。

## 作業チェックリスト

- [x] Secret naming rule を決める
  - [x] 形式は `ter-<name>-<env>` に統一する
- [ ] 全 secret を Secret Manager に作る
- [ ] Cloud Run service/job から参照できるようにする
- [ ] 参照権限を最小権限で付ける

## Secret 一覧

┌──────────────────────────────┬──────────────────────┬──────────────────────────┐
│ Secret 名                    │ 用途                 │ 主な参照先               │
├──────────────────────────────┼──────────────────────┼──────────────────────────┤
│ `ter-connpass-api-key-<env>` │ connpass API v2      │ `ter-connpass-mcp`, job  │
│ `ter-es-url-<env>`           │ GCE ES endpoint      │ 全 service, job          │
│ `ter-es-api-key-<env>`       │ ES credential        │ 必要時のみ               │
│ `ter-google-api-key-<env>`   │ Gemini API key案     │ planner, insight, connect│
│ `ter-github-pat-<env>`       │ GitHub 操作          │ web, planner             │
│ `ter-langfuse-public-<env>`  │ Langfuse 公開鍵      │ planner, insight, connect│
│ `ter-langfuse-secret-<env>`  │ Langfuse 秘密鍵      │ planner, insight, connect│
│ `ter-langfuse-baseurl-<env>` │ Langfuse URL         │ planner, insight, connect│
└──────────────────────────────┴──────────────────────┴──────────────────────────┘

## Secret ごとの確認

### `ter-connpass-api-key-<env>`

- [ ] connpass API v2 の key を登録した
- [ ] `ter-connpass-mcp` から参照できる
- [ ] `ter-connpass-sync` job から参照できる

### `ter-es-url-<env>`

- [ ] GCE 上の Elasticsearch endpoint を登録した
- [ ] `http://...` または `https://...` 形式である
- [ ] `ter-web` `ter-insight` `ter-es-mcp` `ter-connpass-sync` から参照できる

### `ter-es-api-key-<env>`

- [ ] Elasticsearch 認証を使う場合は必ず作成した
- [ ] index 作成権限がある
- [ ] read/write 権限範囲を確認した
- [ ] `ter-web` など ES 直結サービスへ安全に注入する経路を確認した

### `ter-google-api-key-<env>`

- [x] API key 方式を採る場合のみ作る
- [x] ADC 採用時は **未使用** と明記する

### `ter-github-pat-<env>`

- [ ] scope を最小化した
- [ ] 対象 repo を限定した

## IAM チェック

- [ ] `runtime-web` に必要 secret accessor を付与
- [ ] `runtime-planner` に必要 secret accessor を付与
- [ ] `runtime-insight` に必要 secret accessor を付与
- [ ] `runtime-connect` に必要 secret accessor を付与
- [ ] `runtime-job` に必要 secret accessor を付与
- [ ] `build-deployer` に必要 secret accessor を付与
