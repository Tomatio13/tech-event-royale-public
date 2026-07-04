<h1 align="center">Tech Event Royale</h1>

<p align="center">
  AI エージェントが指示書 (Skill) を書き換えて自律進化する、IT イベント探索ダッシュボード<br/>
  DevOps × AI Agent Hackathon 2026 応募作品
</p>

<p align="center">
  <a href="README.md"><img src="https://img.shields.io/badge/ドキュメント-日本語-white.svg" alt="JA doc"/></a>
  <a href="README_EN.md"><img src="https://img.shields.io/badge/english-document-white.svg" alt="EN doc"/></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-16.2-black.svg" alt="Next.js"/>
  <img src="https://img.shields.io/badge/React-19-149eca.svg" alt="React"/>
  <img src="https://img.shields.io/badge/Mastra-A2A-f55151.svg" alt="Mastra"/>
  <img src="https://img.shields.io/badge/Gemini-3.1_flash_lite-8b5cf6.svg" alt="Gemini"/>
  <img src="https://img.shields.io/badge/Elasticsearch-9.x-fec514.svg" alt="Elasticsearch"/>
  <img src="https://img.shields.io/badge/Cloud_Run-deploy-4285F4.svg" alt="Cloud Run"/>
  <img src="https://img.shields.io/badge/License-ISC-blue.svg" alt="License"/>
</p>

connpass 等の IT イベント参加者数をリアルタイム集計・バトル表示するダッシュボードです。
最大の特徴は、画面上から出た**「もっとこう比べたい」のひと声が、AI エージェントによって新しい機能 (Skill) として実装され、ダッシュボード自身を育てていく**点です。

> 📐 詳細設計は **[docs/architecture.md](docs/architecture.md)** を参照してください。コンセプト・システム構成図・コンポーネント詳細・コスト試算・GCP デプロイ計画まで一気通貫でまとめています。

<!-- デモURL・スクリーンショットは後で差し替え -->
<!-- TODO: デプロイ後に公開URL・スクリーンショットを追加
| スクリーンショット | URL |
|---|---|
| ![Discovery](docs/html/images/discovery.png) | https://tech-event-royale.asia-northeast1.run.app/discovery |
-->

---

## 主役は3つの画面

提出の主役は `/discovery` `/ops` `/evolution` の3画面です（`/` のチャットは裏方）。

| 画面 | 役割 | 見せ場 |
|---|---|---|
| [`/discovery`](apps/web/app/discovery/page.tsx) | イベント発見ダッシュボード | ES 優先のイベント一覧・検索/フィルタ/ソート・Ask AI サイドバー（Chrome Gemini Nano とサーバ A2A を切替）。30 分自動リフレッシュ |
| [`/ops`](apps/web/app/ops/page.tsx) | 運用者向けダッシュボード | データ鮮度・稼働 Skill 状態・密度ヒートマップ・Ask 需要サマリ・改善 PR 配信履歴・FinOps。5 分自動更新 |
| [`/evolution`](apps/web/app/evolution/page.tsx) | Agent 進化ダッシュボード | 要望投入 → Workflow 進捗のリアルタイム表示・承認待ち PR のマージ承認・獲得済み Skill の ON/OFF |

---

## 自己改善ループ（Self-Improving Loop）

ユーザーの自然言語の要望が、新しい Skill（指示書 + Python スクリプト）として実装されるまでの流れです。

```
ユーザー要望 (/evolution)
  ↓  POST /api/workflow/start
Mastra Workflow (apps/planner)
  ├─ 1. task-planner : 要望を分類し、新規 Skill が必要か判定
  ├─ 2. implementer  : SKILL.md (frontmatter + 本文) を生成
  ├─ 3. create-pr    : GitHub API で PR 作成 → suspend() で人間承認待ち
  └─ 4. finalize     : 承認結果を ES change_log に記録（監査可能）
  ↓  人間が「マージして承認」(/api/merge-pr → /api/workflow/resume)
GitHub PR (squash merge)
  ↓  ── ここまでは実装済み ──
  ↓  ── 以下は次段階（Cloud Build trigger で自動化を計画中） ──
Cloud Build (テスト + ビルド)
  ↓
Cloud Run (自動デプロイ)
```

> **現状の達成度**: 「要望 → Skill 生成 → PR 作成 → 人間承認（マージ） → 監査ログ記録」までのループは実装済みで動いています。Cloud Build による自動テスト/デプロイは `docs/architecture.md §11.2` で次段階として計画中です。

---

## システム構成

4 つのアプリが A2A（Agent2Agent）プロトコルで協調し、MCP（Model Context Protocol）でツール（Elasticsearch / connpass）をつなぎます。

```mermaid
flowchart TB
    UI["apps/web (Next.js :3000)<br/>3画面 + BFF API"]

    subgraph Agents["Mastra エージェント群 (A2A)"]
        PLN["apps/planner :4111<br/>Router + Workflow + discovery-ask"]
        INS["apps/insight :4222<br/>ES Agent (predict/detect)"]
        CON["apps/connect :4333<br/>Connect Agent (density-map)"]
    end

    subgraph Tools["MCP ツール"]
        ESMCP["Elasticsearch MCP"]
        CNMCP["connpass MCP"]
    end

    ES[("Elasticsearch<br/>discovery_events_snapshot<br/>change_log / ask_logs")]
    GH["GitHub (skills-repo)"]
    CNP["connpass API v2"]

    UI --> PLN
    PLN -- A2A --> INS
    PLN -- A2A --> CON
    INS -- MCP --> ESMCP
    CON -- MCP --> CNMCP
    ESMCP --> ES
    CNMCP --> CNP
    PLN -- PR 作成/マージ --> GH
    UI -- 直接読み書き --> ES
```

| アプリ | 役割 | 技術 |
|---|---|---|
| `apps/web` (:3000) | フロント + BFF API | Next.js 16 / React 19 / OpenUI / Humation (Leaflet) / Zustand / Zod |
| `apps/planner` (:4111) | Router + Workflow + discovery-ask | Mastra / @ai-sdk/google / LibSQL (suspend/resume 永続化) |
| `apps/insight` (:4222) | 蓄積データ分析（ES 依存 Skill） | Mastra / **Elasticsearch MCP** |
| `apps/connect` (:4333) | リアルタイム取得（connpass 依存 Skill） | Mastra / **connpass MCP** |

**LLM モデル**: Gemini (`gemini-3.1-flash-lite` を Router 用に使用、`PROVIDER` で `openai-compatible` にも切替可)。
**A2A と MCP の使い分け**: Agent↔Agent は A2A、Agent↔Tool は MCP（詳細は `docs/architecture.md §3`）。

---

## 技術スタック

| 層 | 技术 |
|---|---|
| フロント | Next.js 16.2 / React 19 / OpenUI (Generative UI) / Humation / Tailwind 4 / Zustand |
| エージェント | Mastra (Workflow suspend/resume, A2A) / @ai-sdk/google / Agent Skills |
| LLM | Gemini (`gemini-3.1-flash-lite`) / Chrome Prompt API (Gemini Nano) |
| データ | Elasticsearch 9.x (BM25、5 インデックス) / LibSQL (Workflow 状態) |
| 連携 | connpass API v2 / GitHub REST API (PR 自動化) / OpenWeather |
| プロトコル | A2A (Agent2Agent) / MCP (Model Context Protocol) |
| インフラ | Cloud Run / Cloud Build / GCE (ES 用) / Secret Manager / Cloud Scheduler |
| 観測 | Langfuse |

---

## セットアップ

### 前提

- Node.js >= 22.13
- npm（モノレポ構成ではないため各アプリで個別 install）
- Elasticsearch が `localhost:9200` で起動していること（[docs/03](docs/03-gce-elasticsearch-setup.md) または `infra/gce-elasticsearch/`）
- (Skill 配信を試す場合) GitHub Personal Access Token と対象リポジトリ

### 1. 依存関係のインストール

```bash
# 各アプリで個別に install
cd apps/web       && npm install && cd ../..
cd apps/planner   && npm install && cd ../..
cd apps/insight   && npm install && cd ../..
cd apps/connect   && npm install && cd ../..
```

### 2. Skills リポジトリの取得（別管理）

`apps/planner/skills-repo` は別リポジトリで管理しています。クローン後に取得してください。

```bash
git clone https://github.com/Tomatio13/hackthon_agent_skills.git apps/planner/skills-repo
```

> Skills（`predict-attendance` / `detect-conflict` / `density-map` / `event-day-plan` / `strict-event-search`）は、このリポジトリから参照されます。

### 3. 環境変数の設定

`apps/web/.env.example` を参考に `apps/web/.env.local` を作成します。

```bash
cp apps/web/.env.example apps/web/.env.local
# .env.local に ES_URL / CONNPASS_API_KEY / ADMIN_API_TOKEN 等を設定
```

planner / insight / connect もそれぞれ `.env` を作成します（`GOOGLE_API_KEY` / `ES_MCP_URL` / `CONNPASS_MCP_URL` 等、詳細は `docs/10-env-var-design-and-runtime-reference.md`）。

### 4. 起動・停止

```bash
bash scripts/dev/start.sh   # insight → connect → planner → web の順に起動
bash scripts/dev/stop.sh    # 全プロセス停止
```

起動後:
- Discovery: http://localhost:3000/discovery
- Ops:       http://localhost:3000/ops
- Evolution: http://localhost:3000/evolution

### 検証

```bash
cd apps/web     && npm run lint && npm run build -- --webpack && cd ../..
cd apps/planner && npx tsc --noEmit && cd ../..
cd apps/insight && npx tsc --noEmit && cd ../..
cd apps/connect && npx tsc --noEmit && cd ../..
```

---

## ディレクトリ構成

```
apps/
├── web/        Next.js フロント + BFF API（3画面の主役）
├── planner/    Mastra Router + Workflow（A2A ハブ・自己改善ループ）
├── insight/    ES Agent（蓄積データ分析・predict/detect）
└── connect/    Connect Agent（リアルタイム取得・density-map）
jobs/
└── connpass-sync/   connpass → Elasticsearch 定期同期（Python）
scripts/
├── dev/        start.sh / stop.sh
├── data/       ES シード・検証スクリプト
└── package-handoff.sh
infra/
├── cloud-run/  Dockerfile / cloudbuild.yaml / triggers / scripts
└── gce-elasticsearch/   Elasticsearch 構築
docs/
├── architecture.md          ★ 主資料（コンセプト・構成図・詳細設計）
├── 01-10 連番手順           GCP セットアップ手順（gcloud → Cloud Run）
├── api/                     connpass API / Agent Skills 仕様
├── demo/                    ハッカソン分析・改善計画
└── poc-notes/               過去の PoC 設計ノート（POC.md〜POC15.md）
```

> 📚 **深く読むなら**: [docs/architecture.md](docs/architecture.md)（1330 行・Mermaid 図多数）がコンセプトから GCP デプロイまでを一気通貫で解説しています。GCP 構築は [docs/01](docs/01-gcloud-first-setup.md) から [docs/10](docs/10-env-var-design-and-runtime-reference.md) の連番手順を参照してください。

---

## ライセンス

本リポジトリのコードは ISC ライセンスです（各 `apps/*/package.json` 参照）。
