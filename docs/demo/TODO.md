# TODO — Tech Event Royale

> アクションリスト（優先度順）。設計の全体像は [architecture.md](./architecture.md) を参照。

## 🔴 必須（ピッチ前までに完了）

- [x] **connpass API Key 発行** ✅
  - API Key 入手済み・poc-app/.env に設定
  - `@kajidog/connpass-mcp-server` を Insight Agent に統合
  - ✅ 実データ連携検証完了: connpass_search_events で実際のイベント取得・分析を確認
- [x] **Google Cloud クレジットの有無を確認**（ハッカソン特典）
  - ✅ 確認済み：当初 $300 配布だったが **売り切れ**。クレジットなしで進める前提に変更
  - ⚠️ architecture.md §8.6「クレジット提供があれば実質無料」の前提を見直す必要あり（§8 コスト試算の構成B ¥5,000〜14,000/月 が実費になる）
- [ ] **GCP プロジェクト立ち上げ**（Cloud Run / Agent Platform の最小構成）
  - architecture.md §9 認証設定を適用（Workload Identity + Secret Manager）
  - gcloud 操作は `--quiet` / `--format=json` を付与（CI ハング防止）

## 🟡 検証（設計の前提を固める）

- [x] **kajidog/connpass-mcp-server の導入検証** ✅
  - ✅ `connpass_search_events` で実際の AI 関連イベントを取得（ICASSP2026読み会等）
  - ✅ ES（蓄積データ）と connpass（実データ）の使い分けを確認
- [x] **Mastra パッケージ導入 + embedded docs で現行 API を検証** ✅
  - Agent / Workflow / MCP / A2A のサポート範囲を `node_modules/@mastra/core/dist/docs/` で確認
  - モデル名は `provider-registry.json` で検証（`google/gemini-3.5-flash` 存在確認）
  - ⚠️ A2A サポートは embedded docs に `docs-agents-a2a.md` あり（実装時に要精査）
  - 📁 構築手順は [POC.md](./POC.md) に分離
- [x] **Mastra + Elasticsearch MCP の接続検証**（本番構成・streamable-HTTP）✅
  - 公式 ES MCP Server 0.4.0（`compose.with-mcp.yml`）を導入
  - `MCPClient(@mastra/mcp)` で接続 → `listTools()` → Insight Agent が3ツール連鎖（list_indices→get_mappings→search）を自律実行
  - 📁 [POC.md](./POC.md) §「🎯 E2E 検証結果」／「fetch 版 vs MCP 版 比較」参照
- [x] **A2A（Agent-to-Agent）検証**（PoC 第2段）✅
  - Insight Agent を A2A 公開 → Task Planner（別プロセス :4111）から A2A 委任
  - 全7観点クリア：Agent Card 自動公開・3層連鎖（Planner→Insight→ES MCP）・追加プラグイン不要を実証
  - 📁 [POC2.md](./POC2.md) §7「実施結果」参照
- [x] **UI 層検証**（PoC 第3段・json-render Catalog + Generative UI）✅
  - json-render（`@json-render/core/react` v0.19）で4コンポーネント描画 + Mastra Planner による AI コンポーネント選択を実証
  - 全8観点クリア：自然言語の意図解釈 → コンポーネント選択 → 動的描画
  - 📁 [POC3.md](./POC3.md) §8「実施結果」参照
- [x] **Implementer Agent 検証**（PoC 第4段・Workflow + GitHub MCP + Skills 自己進化）✅
  - Workflow 4 Step（タスク化→SKILL.md生成→PR作成(suspend)→人間承認(resume)→完了）
  - 全9観点クリア：GitHub PR #3 実際に作成・suspend/resume 動作確認
  - 📁 [POC4.md](./POC4.md) §8「実施結果」参照
- [x] **人間承認フロー完全版**（PoC 第5段・通知・レビュー・動的ロード）✅
  - 📁 [POC5.md](./POC5.md) §8「実施結果」参照
  - 全9観点クリア：要望入力→PR→承認→マージ→ロード→実使用の完全ループを実証
- [x] **OpenUI 検証**（PoC 第6段・json-render vs OpenUI 比較）✅
  - `poc-web-openui`（新規）で OpenUI FullScreen + GenUI を実証。既存 Mastra API は変更なし
  - 全7観点クリア：ビルトイン完成品チャットUI・OpenUI Lang タグ生成・OpenAI 互換ストリーミング
  - 📁 [POC6.md](./POC6.md) §8「json-render vs OpenUI 比較」参照
  - 💡 **本番主軸候補**: 見た目クオリティ・ストリーミング・トークン効率で OpenUI が優位
- [ ] **Skills 実効性検証**（PoC 第7段・connpass 実データ + Python Skill + 専用コンポーネント）
  - 📋 計画: [POC7.md](./POC7.md)
  - 目的: SKILL.md 単独は「LLM が知識で代用」で実効性ゼロ → Python コードで確実な計算を Skill 化し、専用コンポーネントで描く。Skill 未使用では描画不可を証明
  - 実装 Skill: `predict-attendance`（線形回帰・主催者向け）/ `detect-conflict`（材料並べるのみ・判定は委ねる・参加者向け）
  - 運用モード: 検証済み Skill の ON/OFF（モードA）主軸。モードB（SKILL.md 単独生成）は時間余れば。モードC（Python 含む生成）は非採用
  - UX: 構造化選択（イベント選択 + 有効 Skill 選択 + 実行）。チャット不要
  - 連動先: architecture.md §3.6.10〜§3.6.13
  - **進捗（POC7.md §5 に沿って消し込み）**:
    - [x] Step1: connpass 実データ取得（O1）— AI系5983件・Findy系111件
    - [x] Step2: predict-attendance Python + 単体テスト（O2）— 11テスト合格・実データ統合テスト済み
    - [x] Step3: detect-conflict Python + 単体テスト（O3）— 21テスト合格・実データ統合テスト済み
    - [x] Step4: 画面での見せ方（O4）— 方針転換: 専用コンポーネント→ビルトイン代用。両SKILL.mdに見せ方指針を追記（PR #9）
    - [x] Step5: Skill → 実行連携（O5・核心）— Mastra Workspace Skills 導入・HTTP API 経由で predicted=397 取得成功
    - [ ] Step6: 構造化選択 UX + ON/OFF 連動（O6/O7）
    - [ ] Step7: Skill 実行可視化（O8・オプション）
    - [ ] Step8: モードB SKILL.md 単独生成デモ（時間余れば）

## 🟢 実装・運用

- [ ] **プロトタイプ開発**（Fetcher job + ES + ランキング画面）
- [ ] **FinOps 基盤設定**（GCP プロジェクト立ち上げ直後に。cost-optimization スキル準拠）
  - Billing Budget で ¥10,000/月 アラート設定
  - BigQuery 請求エクスポート有効化（月次で費目別分析）
  - 全リソースにラベル付与（`env` / `team` / `app`）。Cost Attribution 100% 目標
  - Recommender / Active Assist を月次で精査
- [ ] **継続最適化の運用ルール化**
  - Cloud Run `min instances=0` + CPU 配分の定期見直し
  - Agent Platform モデル使い分け（lite 既定・推論時のみ 3.5-flash）
  - 未使用リソース（VM/ディスク/IP）の月次除去

---

## 進捗メモ

<!-- 完了したら `[x]` にして、日付・メモを追記 -->
