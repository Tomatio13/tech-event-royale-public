# PoC 成果報告 — Tech Event Royale

> DevOps × AI Agent Hackathon 2026 向けローカル PoC の成果報告。
> architecture.md の中核仮説「Mastra + 公式 Elasticsearch MCP でツール疎結合」を、
> クラウド課金ゼロ・ローカル PC 内で実証した。

---

## 1. 結論（TL;DR）

| 仮説 | 結果 |
|---|---|
| Mastra Agent がユーザー要望を解釈し、ES を検索して分析回答を生成できる | ✅ **実証完了** |
| 公式 Elasticsearch MCP Server（streamable-HTTP）経由でツール疎結合が成立する | ✅ **実証完了** |
| Gemini 3.5 Flash が ES クエリ DSL を自律生成できる | ✅ **実証完了**（`title^2` 重み付けまで自発）|
| mastra スキルの「embedded docs で現行 API 検証」が有効 | ✅ **有効**（embedded docs の一部は古く実装検証で補完必要）|
| Cloud Run 本番構成への移行パスが見えている | ✅ streamable-HTTP でトランスポート透過 |

**到達点**: architecture.md §3.4.2「ツール疎結合・設定ベースで完結」が、本番と同じ streamable-HTTP MCP 構成で実証完了。connpass MCP / GitHub MCP も同じ `MCPClient` パターンで追加可能な目処が立った。

---

## 2. 実証したアーキテクチャ

```
ブラウザ (Studio UI :4111) ─┐
curl / REST API            ─┤
                            ├──► Mastra Agent (insight)
                            │      └─ tools (from MCPClient.listTools × 2)
                            │           ├─ ES MCP Server (streamable-HTTP :8080/mcp)
                            │           │    │  docker.elastic.co/mcp/elasticsearch:0.4.0
                            │           │    └─ Elasticsearch (:9200・認証なし)
                            │           │          └─ events / participant_history / component_registry
                            │           └─ connpass MCP Server (stdio)
                            │                └─ connpass API（実データ連携）
                            └──► Gemini 3.5 Flash (Express Mode / API Key)
```

- **2経路で動作確認**: Studio UI（人手デバッグ・デモ）と REST API（自動化・本番）
- **ES 本体 + MCP Server** は同一 Docker compose で起動。同一ネットワーク（`es-net`）で `http://elasticsearch:9200` を名前解決
- **Mastra は MCPClient** で `http://localhost:8080/mcp` に接続 → `listTools()` で4ツール取得

---

## 3. E2E 実行結果

### 3.1 リクエストとツール連鎖

**入力**: 「AI系のイベントを教えて。参加者数も含めて。」

**MCP 版のツール連鎖**（Gemini が自律的に3ステップ実行）:

| Step | ツール | 引数 | 役割 |
|---|---|---|---|
| 1 | `elasticsearch_list_indices` | `index_pattern: "*"` | **インデックスを自ら探索** |
| 2 | `elasticsearch_get_mappings` | `index: "events"` | **スキーマを自ら確認** |
| 3 | `elasticsearch_search` | 生成DSL | **クエリを自力生成**（`multi_match` + `title^2` 重み付けまで自発）|

### 3.2 応答（ES データに基づく分析）

Gemini が検索結果を規模別に分類して回答:

| イベント | 主催 | 参加者数 | 分類 |
|---|---|---|---|
| CEDEC 2026 | CESA | 3,200人 | ビッグ（ゲーム・CG・AI）|
| デベロッパーズサミット 2026 Summer | 翔泳社 | 850人 | ビッグ（AI・クラウド・DevOps）|
| Findy Tech Night #42 | Findy | 180人 | 中規模（AI 採用）|
| DevOps × AI Agent Hackathon | Findy | 120人 | 中規模（DevOps・Agent）|
| LLM 基盤勉強会 | techblog | 95人 | 小規模（LLM・インフラ）|

### 3.3 fetch 版 vs MCP 版 比較

同じ質問で2構成を比較。**MCP 版は Gemini が ES を「自分のデータベース」として探索**できる点が本質的に違う。

| 観点 | fetch版（`es-search.ts`）| **MCP版（公式 ES MCP）** |
|---|---|---|
| ツール数 | 1個（検索のみ）| **4個**（list_indices / get_mappings / search / get_shards）|
| ツール連鎖 | 1回 | **3回**（探索→スキーマ確認→検索）|
| クエリ設計 | ツール内に固定 | **Gemini が DSL を自由生成**（`title^2` 重み付けも自発）|
| 新インデックス対応 | ツール改修必要 | **list_indices で自動発見**（スキーマレス）|
| input トークン | 667 | 3844（探索ステップ分増加・lite なら微小）|
| architecture.md §3.4.2 適合 | △ 部分実装 | ✅ **「公式 MCP で疎結合」完全実証** |

> ✅ **結論**: 接続性を考えると MCP が正解。SSE は非推奨・streamable-HTTP 推奨。

### 3.4 Studio UI からの対話検証（人手）

`npm run dev` → `http://localhost:4111` のブラウザ UI から Insight Agent に直接メッセージ送信し、以下を確認:

- ✅ メッセージ送信 → Gemini が ES MCP ツールを呼び出し → データ分析応答
- ✅ Studio 上で **ツール呼び出し履歴**（ツール名・引数）が可視化される
- ✅ エージェントの instructions / model / tools 構成が Studio から一覧できる

> 💡 CLI（curl）と Studio UI の **2経路で同一 Agent が動作**。デバッグ・デモは Studio UI、自動化・本番 API は `/api/agents/insight/generate` と使い分け。

---

## 4. 検証で判明した現行 API（mastra スキル準拠）

mastra スキルの「内部知識を信用するな・embedded docs で検証」ルールに従い、`node_modules/@mastra/core/dist/docs/` で確認。**embedded docs の一部（MCPClient）が古く、実装検証で正解を確定**した。

| 項目 | 初版想定 | **現行（実装検証済み）** |
|---|---|---|
| Agent import | `@mastra/core` | `@mastra/core/agent` |
| Mastra import | `@mastra/core` | `@mastra/core/mastra` |
| Agent 必須項目 | `name`/`instructions`/`model` | **`id`** / `name` / `instructions` / `model` |
| Tool の execute | `execute: async ({ context }) =>` | **`execute: async inputData =>`**（引数そのものが入力）|
| Tool import | `@mastra/core` | `@mastra/core/tools` |
| **MCPClient import** | `@mastra/core/mcp`（embedded docs 記載・**古い**）| ⚠️ **`@mastra/mcp`**（`@mastra/core/mcp` は Server 公開側のみ）|
| **MCP ツール取得** | （未記載）| **`await mcp.listTools()`** → Agent の `tools` に渡す。ツール名は `サーバ名_ツール名`（`elasticsearch_search`）で名前空間化 |
| モデル名形式 | `"google/gemini-3.5-flash"` | ✅ 同じ（provider/model-name 形式で正解）|
| Google provider npm | （言及なし）| **`@ai-sdk/google` を手動 install**（scaffold に入らない）|
| **`@mastra/mcp` npm** | （言及なし）| **`@mastra/mcp` を手動 install**（scaffold に入らない）|
| Google API Key 環境変数 | `GOOGLE_API_KEY` | ✅ 正解（`provider-registry.json` で確認）|

> ⚠️ **Zod は v4**。Standard JSON Schema 対応ライブラリなら Valibot / ArkType も可。

---

## 5. 実装物（成果物一覧）

### 5.1 ディレクトリ構成

```
ZCodeProject/
├── architecture.md             # 設計書
├── TODO.md                     # アクションリスト
├── POC.md                      # 本ドキュメント
├── poc/
│   └── scripts/
│       └── seed-es.sh          # ES サンプルデータ投入スクリプト
└── poc-app/                    # Mastra プロジェクト（実物）
    ├── .env                    # GOOGLE_API_KEY / ES_URL / ES_MCP_URL
    ├── .env.example
    ├── package.json            # @mastra/core 1.43 / @mastra/mcp / @ai-sdk/google / zod4
    ├── tsconfig.json           # ES2022 / module:ES2022 / types:["node"]
    └── src/mastra/
        ├── index.ts            # MCPClient で ES MCP 接続 → listTools → Mastra
        ├── agents/insight.ts   # Insight Agent（factory・tools 注入・gemini-3.5-flash）
        └── tools/es-search.ts  # （比較用残置）fetch 版・現用は MCP 版

/home/masato/Docker/elasticseach/
├── compose.yml                 # 既存：ES 単体
└── compose.with-mcp.yml        # 新規：ES + MCP Server（streamable-HTTP）
```

> 💡 scaffold が `poc/` 既存を嫌ったため `poc-app/` に作成。`poc/scripts/`（ES シード）と `poc-app/`（Mastra）の2階層。後で統合してもよい。

### 5.2 Mastra 側コアコード

**`src/mastra/index.ts`**（MCP 接続の本体）:

```typescript
import { Mastra } from '@mastra/core/mastra'
import { MCPClient } from '@mastra/mcp'   // ⚠️ @mastra/core/mcp ではない
import { insightAgentFactory } from './agents/insight'

const mcp = new MCPClient({
  servers: {
    elasticsearch: {
      url: new URL(process.env.ES_MCP_URL ?? 'http://localhost:8080/mcp'),
      timeout: 30000,
    },
  },
})

const esMcpTools = await mcp.listTools()    // → { elasticsearch_list_indices, ... }
const insightAgent = insightAgentFactory(esMcpTools)

export const mastra = new Mastra({
  agents: { insight: insightAgent },
})
```

**`src/mastra/agents/insight.ts`**（factory 形式で循環参照回避）:

```typescript
import { Agent } from '@mastra/core/agent'
import type { Tool } from '@mastra/core/tools'

export const insightAgentFactory = (tools: Record<string, Tool>) =>
  new Agent({
    id: 'insight',
    name: 'Insight Agent (MCP)',
    instructions: `あなたは IT イベントの参加者数アナリストです。
提供された Elasticsearch ツールで検索し、参加者数の比較・トレンド・
Findy 主催イベントとビッグイベントの対比を簡潔に答える。
検索手順: list_indices → get_mappings(events) → search(events)。
回答には具体的なイベント名と参加者数(accepted)を含めること。`,
    model: 'google/gemini-3.5-flash',
    tools,
  })
```

### 5.3 Docker 側（ES + MCP 統合 compose）

`compose.with-mcp.yml` の設計判断:

| 設計 | 理由 |
|---|---|
| streamable-HTTP（`command: http`）| SSE は非推奨。エンドポイント `/mcp`・ヘルス `/ping` |
| 同一 compose に ES 再定義 | 単独完結・既存 `compose.yml` と衝突回避（別ファイル）|
| 同一ネットワーク（`es-net`）| MCP から `http://elasticsearch:9200` で名前解決 |
| `ES_API_KEY` 系は省略 | ES が認証なし。本番（Elastic Cloud）で追加 |
| `depends_on` + healthcheck | ES 起動後に MCP を上げる（起動順制御）|

起動:
```bash
cd /home/masato/Docker/elasticseach
sudo docker compose -f compose.yml down                  # 既存 ES 停止
sudo docker compose -f compose.with-mcp.yml up -d        # 統合版起動
curl http://localhost:8080/ping                           # → Ready
```

> ⚠️ **deprecated 注意**: ES MCP Server v0.4.0 は deprecated（重大セキュリティ修正のみ）。後継は Elastic Agent Builder MCP endpoint（有料・architecture.md §3.4.6 で非採用）。**PoC・ハッカソン3ヶ月なら ES 9.4.2 固定で回避可**。

---

## 6. PoC → 本番への切り替えポイント

PoC 実装は、以下を差し替えるだけで本番（architecture.md）に接続できる構成。

| PoC（現状）| 本番 |
|---|---|
| Gemini Express Mode（API Key）| **Agent Platform + ADC + `GOOGLE_GENAI_USE_ENTERPRISE=true`** |
| ローカル Docker ES（認証なし）| **Elastic Cloud**（`ES_API_KEY` 追加）|
| ローカル Node (`npm run dev`) | **Cloud Run service**（§3.1・`0.0.0.0:$PORT` リッスン）|
| connpass MCP 未接続 | API Key 到着後に `MCPClient` で追加（TODO.md）|
| GitHub MCP 未接続 | DevOps 層実装時に `MCPClient` で追加 |
| MCP トランスポート | ✅ **streamable-HTTP のまま**（Cloud Run service 間で通信可）|

> 💡 MCP 版はトランスポートが HTTP のため、Cloud Run 移行時も **MCP Server を別 service に切り出し可能**。stdio 版だと Mastra コンテナに同居必要だった点で、HTTP 版が本番に有利。

---

## 7. つまずきポイント（再現防止）

| 症状 | 原因 | 対処 |
|---|---|---|
| `Cannot find module '@mastra/core'` | CommonJS / `type: module` 忘れ | `package.json` に `"type": "module"`・tsconfig `module: ES2022` |
| `Property 'tools' does not exist on type Agent` | API 変更・記憶ベースのコード | embedded docs で現行シグネチャ確認 |
| `MCPClient` import エラー | embedded docs が古い（`@mastra/core/mcp`）| **`@mastra/mcp`** から import（`@mastra/core/mcp` は Server 公開側）|
| `@mastra/mcp` / `@ai-sdk/google` 未導入 | scaffold に入らない | 手動 `npm install` |
| モデル名エラー | 記憶でモデル名を書いた | `provider-registry.json` で検証 |
| ES に繋がらない | Docker down / ポート違い / 起動順 | healthcheck 待ち・`curl :9200` で確認 |
| Gemini 401/403 | API Key 未設定・Express Mode 未対応 | `.env` の `GOOGLE_API_KEY`・モデルが Express 対応か確認 |
| `tsc` で `Cannot find name 'process'` | tsconfig の types 未設定 | `"types": ["node"]` 追加 |
| Docker socket 権限エラー | `masato` ユーザが docker グループ外 | sudo で起動、または npm 版 MCP（stdio）で回避 |

---

## 8. 検証環境（前提）

| 項目 | 状態 |
|---|---|
| OS | Linux (tower) |
| Docker / Compose | Docker 29.5.3 / Compose v5.1.4 |
| Node.js | v24.15.0（npm 11 / pnpm 11 / bun 1.3）|
| Elasticsearch | 9.4.2 Docker single-node（認証なし・:9200）|
| ES MCP Server | 0.4.0 Docker（streamable-HTTP @ :8080/mcp）|
| Mastra | @mastra/core 1.43 / mastra CLI 1.13 / TS6 / Zod4 |
| Gemini | 3.5 Flash（AI Studio Express Mode・API Key）|
| gcloud CLI | ❌ 未導入（PoC では不要・GCP 立ち上げ時に導入）|
| gh CLI | 2.45.0 |

> 📌 PoC では **クラウド課金ゼロ**。Gemini は AI Studio の API キー、ES はローカル Docker を使用。

---

## 9. 次のステップ

PoC の核心（Mastra + ES MCP + Gemini）・A2A 連携・Generative UI は実証完了。残る検証:

- ✅ **A2A（Agent-to-Agent）検証** — PoC 第2段で完了（[POC2.md](./POC2.md)）。3層連鎖（Planner→Insight→ES MCP）を確認
- ✅ **UI 層（json-render Catalog）検証** — PoC 第3段で完了（[POC3.md](./POC3.md)）。自然言語の意図解釈 → AI コンポーネント選択 → 動的描画を実証
- ✅ **Implementer Agent + Workflow 検証** — PoC 第4段で完了（[POC4.md](./POC4.md)）。suspend/resume・GitHub PR 作成・Skills 自己進化を実証
- ✅ **人間承認フロー完全版** — PoC 第5段で完了（[POC5.md](./POC5.md)）。通知→レビュー→マージ→ロード→実使用の完全ループを実証
- ✅ **connpass MCP 追加** — API Key 到着・統合完了。`connpass_search_events` で実際のイベント取得・分析を確認（実データ連携）
- 🔜 **GCP プロジェクト立ち上げ**（Cloud Run / Agent Platform・§6 切替ポイント参照）

---

## 🏁 PoC 最終成果まとめ（全5段 + connpass 実データ連携）

### 実証した8本柱（architecture.md の中核技術）

| # | 技術 | PoC | 実証内容 |
|---|---|---|---|
| 1 | **Agent**（Mastra）| 第1段 | Insight Agent が自律的にツール連鎖（list_indices→get_mappings→search）|
| 2 | **MCP**（ES + connpass）| 第1段 + 実データ | 公式 MCP Server 経由でツール疎結合。connpass 実データも取得 |
| 3 | **A2A** | 第2段 | Planner→Insight の Agent 間委任（追加プラグイン不要・Agent Card 自動公開）|
| 4 | **Generative UI**（json-render）| 第3段 | 自然言語の意図解釈 → AI がコンポーネント選択 → 動的描画 |
| 5 | **Workflow**（suspend/resume）| 第4段 | 多段プロセス・一時停止・再開（LibSQL storage）|
| 6 | **Skills 自己進化** | 第4段 | Agent が SKILL.md を自ら生成・PR 作成（GitHub 連携）|
| 7 | **人間承認フロー** | 第5段 | 通知→レビュー→マージ→ロード→実使用の完全ループ |
| 8 | **実データ連携**（connpass）| 実データ | connpass API から実際のイベントを取得・分析 |

### 3サーバ + GitHub の最終構成

```
poc-web (:3000)      Next.js + json-render Catalog + 自己進化ダッシュボード
  ├─ Generative UI（/ui）: 自然言語 → AI がコンポーネント選択 → 描画
  └─ 自己進化（/）: 要望 → PR → 承認 → マージ → 獲得スキル

poc-planner (:4111)  Mastra: Task Planner + Workflow + skill-loader
  ├─ A2A で Insight に委任
  ├─ skill-workflow（suspend/resume・GitHub PR 作成）
  └─ SkillLoader（chokidar 監視・skills/ スキャン）

poc-app (:4222)      Mastra: Insight Agent
  ├─ ES MCP (streamable-HTTP :8080) → Elasticsearch (:9200)
  └─ connpass MCP (stdio) → connpass API（実データ）

GitHub               デモリポジトリ（PR 作成・マージ・SKILL.md 管理）
```

### デモ可能なシナリオ（ハッカソン）

1. **「AI系イベントを分析して」** → Insight が connpass + ES の両方から取得・Findy 敗北度分析
2. **「参加者推移をヒートマップで」** → AI がコンポーネントを選択 → ヒートマップ描画（Generative UI）
3. **「イベント推薦機能を追加したい」** → Workflow が SKILL.md 生成 → PR → 承認 → Agent が新能力を獲得・使用
4. **「event-recommendation を使って分析」** → 獲得した新スキルを Agent が実使用

詳細は各 PoC レポート（[POC.md](./POC.md)・[POC2.md](./POC2.md)・[POC3.md](./POC3.md)・[POC4.md](./POC4.md)・[POC5.md](./POC5.md)）と [TODO.md](./TODO.md)・[architecture.md](./architecture.md) 参照。
