# PoC 第9段 — オーケストレータ化（プロセス分割 + モデル分離）

> 関連:
> - [POC8 ハルシネーション調査と対策](./POC8.md)
> - [architecture.md §3.3 AI エージェント層 / §3.4 Mastra + MCP 構成](./architecture.md)
> - 前段: POC7（Skills 実効性検証）・POC8（connpass 生JSON 由来のハルシネーション）

## 1. 目的（なぜやるか）

現状（POC7-8）は **2エージェント構成** で、`poc-app(:4222)` の Insight 1エージェントが
ES MCP + connpass MCP + Skills を全部抱えている。これが以下の問題を生んでいる:

- **POC8 で判明したハルシネーションの根本原因**: connpass の巨大な生JSON が LLM の
  コンテキストを圧迫し、実イベント＋捏造イベントが混在する。
- **関心の混在**: 「過去/蓄積データの分析（ES）」と「リアルタイム取得（connpass）」が
  1エージェントに詰め込まれ、プロンプト肥大化・判断の干渉が起きている。
- **コスト最適化の余地なし**: 全エージェントが同じモデル（flash）を使い、タスクの
  重さに応じたモデル選択ができない。

本 PoC は Insight を **データソース別に分割** し、Planner を **オーケストレータ（Router）化**
することで、これらを一挙に解決する構成を実証する。

## 2. 結論（TL;DR）

- **3プロセス分割**: `poc-app`(ES) / `poc-connect`(connpass+Skills) / `poc-planner`(Router)
- **Planner を Router 化**: 意図分類→A2A で ES or Connect の **1択** 委任→結果統合→OpenUI Lang 生成
- **直列2段呼びを廃止**: `route.ts` は Planner 1本呼びに単純化
- **モデル分離**: Router=flash-lite（軽量）/ ES・Connect=flash（精度優先）でコスト最適化
- **ハルシネーション封じ込め**: connpass 生JSON を Connect 側に局所化

## 3. 構成（Before / After）

### Before（POC7-8）

```
poc-web-openui(:3000)
   └─ /api/chat/route.ts が 直列2段呼び
        ① INSIGHT(:4222)  → ES MCP + connpass MCP + Skills（全部抱える）
        ② PLANNER(:4111)  → Insight のテキストを OpenUI Lang に整形
   ※ Planner は A2A で Insight を子エージェント消費も可能
```

### After（POC9）

```
poc-web-openui(:3000)
   └─ /api/chat ── Planner/Router(:4111) [A2A 親・flash-lite]
                      ├─ A2A → ES Agent(:4222)         [flash]  ── ES MCP(:8080)
                      └─ A2A → Connect Agent(:4333)     [flash]  ── connpass MCP(:3010) + Skills
```

| プロセス | ポート | 役割 | MCP / Skills | 既定モデル |
|---|---|---|---|---|
| poc-planner | 4111 | Router・意図分類・委任・OpenUI整形 | なし（Router 専業） | `gemini-3.1-flash-lite` |
| poc-app (es-agent) | 4222 | ES 構造化クエリ・蓄積データ分析・**predict/detect Skill** | ES MCP + Skills（predict-attendance / detect-conflict・両方とも ES 蓄積データ依存） | `gemini-3.5-flash` |
| poc-connect | 4333 | connpass 取得・整形（Skill なし） | connpass MCP のみ（Skill は ES 側へ移動） | `gemini-3.5-flash` |

## 4. 設計判断（確定事項）

以下は実装前に合意した判断:

1. **Router は ES / Connect の 1択**: 複合クエリ（例: 過去の傾向＋最新イベント）は
   Router が分割して順次委任する。両方同時呼び・マージは行わない。
   - 実装シンプル・コスト予測しやすい・コンテキスト肥大を防ぐ

2. **Skills は実行環境を両プロセスに開放し、帰属は依存データソースで振り分ける**:
   - 既存 `predict-attendance` / `detect-conflict` は **ES の events インデックス（過去実績）
     を主データソース** とするため **ES Agent 側** に配置
     （connpass API は使わない・event_id は ES を引くキーに過ぎない）
   - Connect Agent 側は connpass 取得専業（Skill なし）。将来 connpass 生データ依存の
     Skill が追加されたら Connect 側の skillFlags に載せる
   - 振り分け基準: Skill が依存する **データソース**（ES 蓄積→ES Agent / connpass→Connect）
   - ⚠️ **訂正（2026-06-23）**: 当初 predict/detect を「connpass 依存」と誤認し Connect 側に
     置いたが、両 Skill の Python スクリプトは \`--es-url\` で ES のみを叩くことを確認し ES 側へ移動

3. **旧 Insight は rename して転用**:
   - `poc-app/agents/insight.ts` → `es-agent.ts` に rename し connpass 部分を削除
   - 同一プロセス(:4222)を ES 専用に転用 → start.sh への影響最小

## 5. ルーティング規則（Router の分岐ルール）

Router はユーザー意図を分類し、以下で振り分ける:

| 意図の兆候 | 委任先 | 例 |
|---|---|---|
| 過去 / 蓄積 / 傾向 / 履歴 / 過去のイベント | **ES Agent** | 「過去半年の AI イベント傾向は?」 |
| 参加者予測・イベント重なり（predict/detect Skill・ES 蓄積データ依存） | **ES Agent** | 「参加者数を予測して」「来月のイベント重なりを検出して」 |
| 蓄積分析系 Skill（トレンド/移動平均/異常検知 等・今後追加） | **ES Agent** | 「参加者数の異常値を検出して」（ES 蓄積データ使用） |
| 最新 / 今 / 近日 / リアルタイム / 開催中 | **Connect Agent** | 「最新の connpass イベントを教えて」 |
| 軽い質問 / 挨拶 / 概要 | **Router 自身** | 「こんにちは」「使い方は?」 |

※複合クエリは Router が分割して順次委任（結果は順に返すか、最初のサブクエリで代表させる）。

## 6. 実装ステップ

> 進行管理: 各 Step が終わるごとに `[x]` にしていく。

### Step 1: poc-app を ES Agent 化

- [x] `poc-app/src/mastra/agents/insight.ts` → `es-agent.ts` にリネーム
- [x] プロンプトの connpass セクションを削除（ES MCP のみ残す）
- [x] id を `es-agent` に変更
- [x] `index.ts` の MCPClient から connpass サーバ定義を除去（ES のみに）
- [x] workspace に sandbox を設定し、**predict/detect Skill（ES 蓄積データ依存）を実行できる環境**を用意
- [x] model.ts は据え置き（既存 `resolveModel` を活用）

### Step 2: poc-connect 新設（Connect Agent）

- [x] `poc-connect/` ディレクトリ新規（package.json/tsconfig/.env.example を poc-app から複製）
- [x] `src/mastra/agents/connect-agent.ts`: connpass MCP + Skills（predict/detect）担当
- [x] ES プロンプトセクション削除、connpass・Skills セクション強化
- [x] **「LLM に生JSON を渡さない（軽量フォーマット化）」をプロンプトで明示**（POC8 教訓）
- [x] `src/mastra/index.ts`: connpass MCP のみ接続
- [x] workspace.ts: skills-repo を共有（poc-planner と同じパス参照）

### Step 3: poc-planner を Router 化

- [x] task-planner.ts の instructions を「意図分類→委任先決定」に拡張
- [x] 委任先を `remoteEsAgent` / `remoteConnectAgent` の2択に
- [x] 「過去/蓄積/傾向→ES」「最新/今/リアルタイム→Connect」の分岐ルール明記（§5）
- [x] `agents` プロパティに A2AAgent を2つ（:4222 / :4333）登録
- [x] index.ts は agents 登録のみ（MCP は持たない＝Router専業）

### Step 4: モデル分離の実装

- [x] poc-planner: `.env` / `.env.example` の `MODEL=gemini-3.1-flash-lite`
- [x] poc-app: `MODEL=gemini-3.5-flash`
- [x] poc-connect: `MODEL=gemini-3.5-flash`
- [x] `resolveModel` は変更不要（既に env 参照）の確認

### Step 5: route.ts の単純化

- [x] 直列2段（Insight→Planner再生成）を廃止
- [x] Planner(:4111) の `/api/agents/task-planner/generate` 1本呼びに
- [x] Planner が内部で A2A 分岐→結果統合→OpenUI Lang を返す
- [x] `generateOpenUiWithPlanner` / `resolveOpenUiResponse` の2段パイプラインを簡素化
- [x] **detect-conflict の決定論パス**（`buildDetectConflictOpenUi`）は route.ts に残置
- [x] INSIGHT_URL 参照を PLANNER_URL 中心に整理

### Step 6: 起動・env 整合

- [x] `start.sh` に poc-connect(:4333) を追加
- [x] `stop.sh` に同追加
- [x] `poc-web-openui/.env.local` に `CONNECT_URL` を追加（ドキュメント用）
- [x] 各エージェントの agent-card URL（A2A 用）を env で調整

### Step 7: 検証

- [x] **ハルシネーション消失確認**: POC8 の `logs/hallucination-debug.jsonl` を再利用
- [x] 「30件・開始日順」で実イベントのみ出るか（最新系で実イベント名取得を確認）
- [x] **ルーティング確認**: 過去系の問い→ES、最新系の問い→Connect
- [ ] **コスト比較**: Router=flash-lite の token 数 vs 従来 flash の token 数（※要継続計測）

### Step 8: ドキュメント

- [x] 本 `POC9.md` の §9 残課題に検証結果を追記
- [x] `architecture.md` §3.3/§3.4 に「オーケストレータ構成・3エージェント分割」を反映

## 7. 懸念と対策

| 懸念 | 対策 |
|---|---|
| A2A の suspend/resume と storage | Planner の LibSQL は据え置き（workflow suspend 用） |
| Skills 実行の sandbox | **両プロセス**（poc-app / poc-connect）に sandbox 設定。帰属は Skill の依存データソースで振り分け（ES 蓄積→ES Agent・現状 predict/detect / connpass→Connect・将来追加時） |
| detect-conflict の決定論パス | `buildDetectConflictOpenUi` を route.ts に残置し Planner 経由でも効くようにする |
| 後方互換 | poc-app の旧 Insight は即削除せず rename で転用（検証後に整理） |
| connpass 生JSON のコンテキスト圧迫 | Connect 側プロンプトで「軽量フォーマット化」を強制（POC8 教訓） |

## 8. コスト試算（目安・実装後に実測）

| クエリ種別 | 従来（POC8） | POC9 予定 |
|---|---|---|
| 軽い挨拶 | flash 全文 | **flash-lite のみ**（Router完結）→ 大幅削減 |
| 過去データ分析 | flash（ES+connpassプロンプト混載） | flash-lite（Router分類）+ flash（ES） |
| 最新イベント | flash（同上） | flash-lite + flash（Connect） |

Router 層を軽量モデルに振ることで、分類コストを抑えつつ、重い処理は精度優先モデルに集中させる。

## 9. 検証結果・残課題（Step7 実測）

### 検証環境
- 4プロセス一括起動（`./start.sh`）: poc-app(:4222) / poc-connect(:4333) / poc-planner(:4111) / poc-web-openui(:3000)
- MCP: ES(:8080) / connpass(:3010) は既存起動
- デバッグログ: `poc-web-openui/logs/hallucination-debug.jsonl`

### 結果

| 検証項目 | 結果 | 証拠 |
|---|---|---|
| 4プロセス起動 | ✅ | 全ポート LISTEN・`start.sh` が全件「起動完了」 |
| Router 完結（軽い質問） | ✅ | 「こんにちは」→ OpenUI Lang 直接返却・`planner_received` で valid=True・フォールバック再生成なし |
| ルーティング: 最新系→Connect | ✅ | クエリ実行中に `127.0.0.1:4333` ESTAB コネクション実証（Planner→Connect Agent の A2A） |
| ルーティング: 過去系→ES | ✅ | クエリ実行中に `127.0.0.1:4222` ESTAB コネクション実証（Planner→ES Agent の A2A） |
| ハルシネーション対策 | ✅ | 過去系で「データ見つからない」と正直回答（捏造なし）・最新系で実イベント名（Paper&Hacks #90 等）取得 |

### コスト（実測値・別途継続計測が必要）

- Router（flash-lite）で意図分類が完結することを確認。軽い質問は Router のみで処理され、子エージェントを叩かないため flash-lite 単体で完結する（コスト最小）。
- 定量的な token 数比較は、usage メトリクスを各エージェントで取得する仕組みを入れてから継続計測する（POC9 のスコープ外・次段課題）。

### 残課題

- **コスト定量比較**: Router=flash-lite と従来 flash の token 数・API 料金を継続計測（usage ログ導入が必要）
- **ルーティング精度**: 今回は2クエリで双方向確認。エッジケース（「最近の傾向」等の複合表現）の誤振り分け有無は要追加検証
- **複合クエリの体感**: 順次委任（過去＋最新）の遅延・結果統合の自然さは未検証
- **ES インデックス空**: 過去系が「データ見つからない」になったのは ES の蓄積データ未整備のため。実データ投入後の再検証が残る
- **curl 経由の日本語文字化け**: フロント経由では正常表示を確認済み。curl の SSE パース時のエンコーディング問題で、実装上の問題ではない

## 10. 他ドキュメントへの反映

- **architecture.md §3.3/§3.4**: オーケストレータ構成・3エージェント分割を追記（実装後）
- **本 POC9.md**: 実装ステップ・検証結果・残課題の独立記録
- **POC8.md との関係**: POC8 は「ハルシネーション原因特定」、POC9 は「構造的解消（エージェント分割）」。
  POC8 の即効対策（サンプル値禁止）は POC9 でも維持し、構造対策で二重に担保する。
