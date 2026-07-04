# FABLE5_TODO — apps / infra セキュリティ・改善点チェック

- 作成日: 2026-07-02
- 対象: `apps/`（web / planner / insight / connect）、`infra/`（cloud-run / gce-elasticsearch / triggers / secrets）
- 前提: ハッカソン向け PoC 構成である点は考慮済み。それでも「公開デモ中に実害が出うるもの」を優先度付けした。
- 補足: コード・設定へのシークレット実値のハードコードは横断検索の範囲では**検出されず**、Secret Manager 参照方式（`ter-<name>-<env>`）は適切。`.gitignore` / `.dockerignore` も `.env` を除外できている。

______________________________________________________________________

## 優先度サマリ

| # | 区分 | 項目 | 主対象 |
|---|------|------|--------|
| 1 | 🔴 Critical | `/api/merge-pr` が無認証・リポジトリ無制限 | apps/web |
| 2 | 🔴 Critical | Elasticsearch 無認証で外部公開 | infra/gce |
| 3 | 🔴 Critical | `ter-connpass-mcp` が公開（allow-unauthenticated） | infra/cloud-run |
| 4 | 🔴 Critical | スレッド履歴がグローバル共有・無認証で閲覧/削除 | apps/web |
| 5 | 🟠 High | Insight Workspace が無承認でコマンド実行 | apps/insight |
| 6 | 🟠 High | `/api/chat` にレート制限・入力サイズ制限なし | apps/web |
| 7 | 🟠 High | skill-flags 等の管理系 API が無認証 | apps/web, planner/connect |
| 8 | 🟠 High | HTTP セキュリティヘッダ（CSP 等）未設定 | apps/web |
| 9 | 🟡 Medium | `execFile` による detect.py 実行の入力検証 | apps/web |
| 10 | 🟡 Medium | エラー詳細レスポンスによる内部情報漏えい | apps/web |
| 11 | 🟡 Medium | LibSQL の `file:/tmp/mastra.db` 永続性・共有 | planner/insight/connect |
| 12 | 🟡 Medium | 依存の型安全性・`any` 多用・堅牢性 | 全般 |
| 13 | ⚪ Low | Docker イメージ・運用のハードニング | infra/cloud-run |

______________________________________________________________________

## 🔴 Critical（公開デモ前に必ず対応）

### 1. `/api/merge-pr` が無認証で任意リポジトリの PR をマージできる

- 場所: `apps/web/app/api/merge-pr/route.ts`
- `ter-web` は `--allow-unauthenticated` 公開（`infra/cloud-run/triggers/web.env` の `_ALLOW_UNAUTH=1`）なのに、このエンドポイントに認証・認可が一切ない。
- `parseGitHubPrUrl` は owner/repo を制限しないため、`GITHUB_PERSONAL_ACCESS_TOKEN` がアクセスできる**任意リポジトリの任意 PR** を、URL を知っている誰でも squash マージできる。
- [x] 自リポジトリ（`GITHUB_SKILLS_REPO` / `GITHUB_DEMO_REPO`）への allowlist チェックを追加
- [x] 管理系 API に認証（最低でも共有トークンヘッダ、可能なら IAP / Cloud Run IAM）を導入
- [ ] PAT の scope を対象 repo 限定・最小権限に（`infra/secrets/README.md` の TODO と連動）
- 2026-07-03: `apps/web/app/api/merge-pr/route.ts` に repo allowlist と `x-admin-token` 認証を追加。`apps/web/app/evolution/page.tsx` からは明示入力トークンを送る形へ変更。

### 2. Elasticsearch が無認証（`xpack.security.enabled=false`）で外部ポート公開

- 場所: `infra/gce-elasticsearch/docker-compose.yml`, `docker-compose.with-mcp.yml`
- 9200（ES）と 8080（ES MCP）を公開し、防御はファイアウォールの送信元制限のみ。Cloud Run（min-instances=0）の egress IP は固定でないため、実運用では広い CIDR を開けがちで実質全開放になりやすい。
- 到達されると**全インデックスの読み書き・削除**が可能。`ask_logs` にはユーザーの質問文が蓄積されており、情報漏えいにもなる。
- [x] ES に Basic 認証 or API key を有効化し `ter-es-api-key-<env>` を使う（README に「後付け可」と記載済み）
- [ ] 可能なら VPC コネクタ + 内部 IP で閉じ、外部 IP を外す
- [x] `ES_REJECT_UNAUTHORIZED=false`（with-mcp.yml）は TLS 導入時に除去
- [ ] ファイアウォールで `0.0.0.0/0` を絶対に開けない（README のチェック項目を実施）
- 2026-07-03: `infra/gce-elasticsearch/docker-compose*.yml` を secure-by-default 化。`xpack.security.enabled=true`、`ELASTIC_PASSWORD` 必須、healthcheck 認証化、9200/8080 の bind を `127.0.0.1` 既定へ変更。

### 3. `ter-connpass-mcp` が `--allow-unauthenticated` で公開

- 場所: `infra/cloud-run/scripts/redeploy-ingress-all.sh`（125行目〜）
- `CONNPASS_API_KEY` を持つ MCP サーバーが誰でも叩ける。URL 発見時に connpass API quota を第三者に消費される（キー自体は漏れないが実質的な悪用・コスト増）。
- [x] `--no-allow-unauthenticated` にし、呼び出し元 `ter-connect` の SA に `run.invoker` を付与
- [x] connect 側 MCPClient に ID トークン付与を実装（`fetchWithGoogleIdToken` 相当を MCP fetch に適用）
- [x] まず `--ingress=internal` にして外部公開を止める
- 補足: `cloudbuild.yaml` の post-deploy guard は planner の公開 invoker を検査しているが、connpass-mcp はこのガード対象外。ガードを connpass-mcp にも広げると良い。
- 2026-07-03: `apps/connect/src/mastra/index.ts` に custom `fetchWithGoogleIdToken` を追加し、`infra/cloud-run/scripts/redeploy-ingress-all.sh` / `deploy-commands.md` で `--no-allow-unauthenticated` と `roles/run.invoker` 付与まで反映。

### 4. スレッド履歴が全ユーザー間でグローバル共有・無認証で閲覧/削除可能

- 場所: `apps/web/lib/threadStore.ts` + `apps/web/app/api/threads/*`
- ストアはプロセス内 `globalThis` の単一 `Map` で、セッション/ユーザーの概念がない。公開サイトでは**他人のチャット履歴を list / get / delete できる**。ID も `t_${Date.now()}` で推測容易。
- [x] セッション ID（HttpOnly cookie）単位でスレッドを分離
- [x] スレッド ID を `crypto.randomUUID()` に変更
- [x] メモリ無制限成長（追記に上限なし）＝ DoS 経路 → 件数/サイズ上限を導入
- 補足: コメント通り本番は Mastra Memory / DB に置き換える前提だが、公開デモ時点で最低限の分離は必要。
- 2026-07-03: `apps/web/lib/threadSession.ts` と `threadStore.ts` を追加更新し、HttpOnly cookie ベースのセッション分離、UUID 化、スレッド件数/メッセージ件数/本文長の上限を実装。

______________________________________________________________________

## 🟠 High（早めに対応）

### 5. Insight の Workspace が LLM に無承認でコマンド実行を許可

- 場所: `apps/insight/src/mastra/workspace.ts`（`EXECUTE_COMMAND: { requireApproval: false }` + `LocalSandbox`）
- `LocalSandbox` は隔離が弱い。ES に蓄積された**外部由来データ（connpass イベントの説明文等）がプロンプトに混入**するため、プロンプトインジェクション → 任意コマンド実行（コンテナ内 RCE）の経路が成立しうる。SA 権限や環境変数の `GOOGLE_API_KEY` 等の窃取に繋がる。
- [x] 実行可能コマンドを allowlist（`python3 skills/**/scripts/*.py` のみ等）に制限
- [x] 本番デプロイでは `requireApproval: true` もしくは制限付きサンドボックスに変更
- [x] サンドボックスからの外向き通信（egress）を絞る
- 2026-07-03: `apps/insight/src/mastra/workspace.ts` と `apps/connect/src/mastra/workspace.ts` を更新し、`production` では `execute_command` が承認必須になるよう変更。ローカルで従来挙動が必要な場合は `ALLOW_UNSAFE_WORKSPACE_COMMANDS=true` で明示 opt-in できる。
- 2026-07-03: `apps/insight/src/mastra/commandPolicy.ts` / `apps/connect/src/mastra/commandPolicy.ts` を追加し、`mastra_workspace_execute_command` は許可済み Python スクリプト以外だと承認必須になるよう変更。
- 2026-07-03: `infra/cloud-run/cloudbuild.yaml` / `deploy-commands.md` / `triggers/*.env` / `scripts/redeploy-ingress-all.sh` に VPC connector と VPC egress の配線を追加し、`ter-insight` / `ter-connect` / `ter-planner` を VPC 経由で deploy できるようにした。

### 6. `/api/chat` にレート制限・入力サイズ制限がない

- 場所: `apps/web/app/api/chat/route.ts`
- 無認証公開のまま、リクエストを Planner（LLM）へ転送。長大な入力や連打で **LLM コスト増・DoS** になりうる。`req.json()` にサイズ上限なし。
- [x] リクエストボディのサイズ上限、`messages` 件数上限、1メッセージ長上限を導入
- [x] IP or セッション単位の簡易レート制限を追加
- [x] `execFile`（detect.py）へのフォールバックはタイムアウト 20s あるが同時実行数の上限も検討
- 2026-07-03: `apps/web/lib/chatSafety.ts` を追加し、`/api/chat` に 64KB body 上限、12 message 上限、1 message 4000 文字上限、IP+session 単位 20 req/min の簡易レート制限を実装。
- 2026-07-03: `apps/web/lib/detectConflictLimiter.ts` を追加し、direct `detect.py` フォールバックは同時 2 実行まで、1.5 秒で slot を取れない場合はスキップするよう変更。

### 7. skill-flags / workflow resume 等の管理系 API が無認証

- 場所: `apps/web/app/api/skill-flags/route.ts`, `skill-flags/reset/route.ts`, `apps/web/app/api/workflow/**`、および `apps/connect` `apps/insight` の `skill-flags-routes.ts`（`requiresAuth: false`）
- 誰でも Skill の ON/OFF 切替やリセット、workflow の resume（PR 承認相当）を叩ける。#1 の merge-pr と組み合わさると自己進化ループを外部から操作できる。
- [x] `workflow/start` に `x-admin-token` 認証を付与
- [x] `skill-flags` / `reset` / `workflow/resume` など残りの変更系 POST に認証を付与
- [x] Mastra 側 `requiresAuth: true` + Cloud Run IAM で内部呼び出しに限定（web からは ID トークン付与済みなので整合する）
- 2026-07-03: `apps/web/app/api/workflow/start/route.ts` に `requireAdminApiToken(request)` を追加。`apps/web/app/evolution/page.tsx` では admin token 未入力時に Skill 作成を開始できないよう変更。
- 2026-07-03: `apps/web/app/api/skill-flags*/route.ts` と `workflow/resume/route.ts` に `x-admin-token` 認証を追加し、`apps/insight` / `apps/connect` の `skill-flags-routes.ts` は `production` で `requiresAuth` を有効化するよう変更。

### 8. HTTP セキュリティヘッダ（CSP / X-Frame-Options 等）が未設定

- 場所: `apps/web/next.config.ts`（`headers()` 未設定）
- OpenUI を動的レンダリングする性質上、CSP 未設定は XSS リスクを増やす。クリックジャッキング対策（`X-Frame-Options` / `frame-ancestors`）もない。
- [x] `next.config.ts` に `headers()` を追加：`Content-Security-Policy` / `X-Frame-Options: DENY` / `X-Content-Type-Options: nosniff` / `Referrer-Policy`
- [x] `/api/chat` の SSE レスポンスに適切な `X-Content-Type-Options` を付与
- 2026-07-03: `apps/web/next.config.ts` に全体ヘッダを追加し、`/api/chat` SSE にも `X-Content-Type-Options: nosniff` を明示。

______________________________________________________________________

## 🟡 Medium

### 9. `execFile` による detect.py 実行の入力検証

- 場所: `apps/web/app/api/chat/route.ts`（`tryDirectDetectConflict` → `execFileAsync("python3", args, ...)`）
- 引数はプロンプトから正規表現抽出しており `execFile`（shell 非経由）なので直接のコマンドインジェクションは低リスク。ただし `--ym` / `--prefecture` 等の値検証が弱く、想定外引数の混入余地がある。
- [ ] 抽出値をホワイトリスト/フォーマット検証（`\d{6}` 済みだが prefecture 等も厳格化）
- [ ] 実行スクリプトパスを固定し、外部からのパス指定を受け付けない

### 10. エラー詳細レスポンスによる内部情報漏えい

- 場所: `apps/web/app/api/skill-flags/route.ts` ほか（`err.message` をそのまま JSON で返却）、`apps/web/app/api/chat/route.ts`（stream 内 `⚠️ エラー: ${err.message}` をクライアントへ）
- 内部 URL・スタック情報などが露出しうる。
- [ ] クライアントには汎用メッセージ、詳細は `console.error` のみに
- [ ] `merge-pr` の `detail: mergeData` 返却も内部情報を含むため要マスキング

### 11. LibSQL の `file:/tmp/mastra.db` 永続性・マルチインスタンス整合

- 場所: `apps/planner|insight|connect/src/mastra/index.ts`
- `/tmp` は Cloud Run で揮発。suspend/resume 状態（skill-workflow の PR 承認待ち）がインスタンス再起動やスケールで消える/不整合になる。セキュリティというより信頼性の問題だが、承認フローの取りこぼしにつながる。
- [ ] 本番は共有 DB（Cloud SQL / managed libSQL 等）に置換、または concurrency=1 + min-instances=1 を明示（現状 insight/connect は concurrency=1 だが min=0）

### 12. 型安全性・堅牢性

- `any` 多用（`skill-workflow.ts` の `as any`、`es-search.ts` の `json: any`、`threadStore.ts` の `globalThis as any`）。
- `JSON.parse(jsonMatch[0])`（`skill-workflow.ts` 80行目）は try/catch なしで、LLM 応答が壊れると Workflow が例外終了。
- [ ] LLM 応答パースを try/catch + zod 検証で保護
- [ ] 外部 API レスポンス（GitHub / ES）を型付け（unknown → 検証）

______________________________________________________________________

## ⚪ Low（ハードニング / 運用）

### 13. Docker・運用のハードニング

- 全 Dockerfile が `node:22-bookworm-slim` で **root 実行**（`USER` 未指定）。
- [ ] `USER node`（非 root）でランタイム実行
- [ ] イメージタグは `SHORT_SHA` 固定で良好。ベースイメージも digest 固定を検討
- [ ] `HEALTHCHECK` を Dockerfile / Cloud Run のヘルスチェックに明示
- [ ] `apps/web/skill-usage.json` は gitignore 済みだが、リポジトリ追跡状態（`git status` に出る）を確認し不要なら除外

### その他 良かった点（維持）

- サービス間呼び出しはメタデータサーバーの ID トークンで認証（`lib/gcp/idToken.ts`, `planner/.../id-token-fetch.ts`）— 適切。
- Secret 実値をコードに書かず Secret Manager 参照（`--set-secrets`）— 適切。
- `cloudbuild.yaml` の post-deploy guard で planner の公開 invoker を検査 — 良い仕組み（対象を connpass-mcp へ拡張推奨）。
- ES 到達不可時に例外を握りつぶしてフォールバック（`isEsReachable`, `recordAskLog`）— 可用性配慮として妥当。

______________________________________________________________________

## 推奨対応順序

1. #1 merge-pr の認可（最小工数・最大効果）
1. #4 スレッド履歴のセッション分離
1. #7 管理系 API の認証
1. #2 / #3 インフラ側の公開範囲・ES 認証
1. #5 サンドボックス制限、#6 レート制限、#8 セキュリティヘッダ
1. Medium / Low を順次
