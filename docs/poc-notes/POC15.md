# PoC 第15段 — DevOps 自己改善ループの実動化と Ops 視点画面

> 関連:
> - [architecture.md](./architecture.md)
> - [POC12 Discovery Dashboard 画面の新設](./POC12.md)
> - [POC13 Elasticsearch 保持の Discovery 基盤と Connpass 運営者視点 GUI](./POC13.md)
> - [POC14 Ask AI の実動化とブラウザ内 LLM / A2A Client 化](./POC14.md)
> - 対象 UI: `poc-web-openui`
> - 対象画面: 新規 `/ops`、既存 `/discovery` / `/evolution`
> - 対象データ基盤: `Elasticsearch`
> - 対象 Workflow: `poc-planner/src/mastra/workflows/skill-workflow.ts`

## 1. 目的

architecture.md は **「ユーザー要望 → タスク → PR → CI → デプロイ」** を
DevOps の体形として謳っているが、現状実装は **PR マージで止まっている**。
また、Elasticsearch はスポンサー枠の明確なジャッジ項目でありながら、
現状コードベースでは **1 バイトも使われていない**（`/api/discovery-events` は
connpass 直叩き・メモリキャッシュ）。

本 PoC では次の 3 つを 1 本で繋ぎ、**本物の DevOps 自己改善ループ** を立ち上げる:

1. **Ask AI 入力を ES に蓄積** し、需要をデータで可視化する
2. **高頻度の質問カテゴリを Skill 化** し、Workflow 経由で配信する
3. **運用者視点画面 `/ops`** で、同期状態・Skill 状態・Skill 計算結果を俯瞰する

## 2. 結論

- Discovery の `Ask AI` 入力を **ES `ask_logs` に蓄積** する
- 定期ジョブで **質問カテゴリ別の頻度を集計** する
- 高頻度カテゴリを要望として **`skill-workflow` に渡し、SKILL.md 生成 → PR → 承認 → 配信** する
- 第一弾 Skill は **`density-map`**（Connect Agent 向け）
  - 日 × 地域 のイベント密度を Python で算出し、**過密 / 手薄** を検出する
  - **`/ops` のみ** に表示する（Discovery には載せない）
- Elasticsearch 4 インデックスを敷く
- 新規画面 **`/ops`** を追加する（運用者の皮）

## 3. なぜ今やるか

### 3.1 Agent 進化ダッシュボードが死にかけている

現状 `skill-workflow` の配信先は **ES Agent（poc-app）の skillFlags のみ**。
`poc-connect` の skillFlags は `{}` 空（POC9 の訂正で移動した名残）。
つまり「Workflow で Skill を配信する」デモが **片寄っている**。

Connect Agent に Skill を入れると、Agent 進化ダッシュボードが
**新しい適用先に広がる** ことが画面で示せる。

### 3.2 自己改善ループの入口が手打ち

現状 `/evolution` の要望入力は **ユーザーが手で打つ**。
本 PoC では **Ask AI の実ログが要望になる**。
これが「何を Skill 化するか」をユーザーデータが決める、本物の自己改善になる。

### 3.3 DevOps ループが閉じていない

PR マージで止まり、デプロイも change_log 記録もない。
本 PoC で **change_log を ES に書き**、配信履歴を監査可能にする。

### 3.4 ES が未使用

スポンサーがいるのに 1 バイトも使っていない。
本 PoC で 4 インデックスを敷き、差別化要素にする。

## 4. Discovery は出す、分析チャットは出さない

ピッチ提出物の選定:

| 画面 | 提出 | 理由 |
|---|---|---|
| `/discovery` | ✅ 提出 | リアルタイム性・見栄え。確定 |
| `/ops` | ✅ 提出 | 運用者視点。本 PoC で新設 |
| `/evolution` | ✅ 提出 | Skill 配信デモの土台 |
| `/`（分析チャット）| ❌ 提出 | OpenUI チャット単体は普通すぎる |

## 5. density-map Skill

### 5.1 一言

**イベント密度を俯瞰し、過密 / 手薄を検出する、運用者向け Skill**

### 5.2 なぜ Connect 向きか

connpass スナップショット 1 枚から算出できる「日 × 地域 の件数」は
LLM が感覚では出せない **正確な集計値** である。
時系列（増加率・トレンド）は ES 蓄積が必要だが、
**今週の密度俯瞰はスナップショットで完結** する。

### 5.3 なぜ運用者向けか

参加者視点の「今週末どこが賑わってるか」は、
**connpass 本家のカレンダー検索で代替可能**（差別化ゼロ）。
運用者視点の **過密 / 手薄検出** は本家にない機能であり、
「サービス化したら必ず運用者が関心を持つ」箇所である。

### 5.4 計算内容（Python）

入力: 期間内の connpass イベント一覧

```python
# 擬似コード
matrix[date][prefecture] = count(events)        # 日 × 都道府県 の件数
hot_cells  = cells where count >= HOT_THRESHOLD  # 過密
cold_cells = cells where count == 0              # 手薄（空白）
```

- `prefecture` は住所 / 会場名から推定（簡易ルール）
- `HOT_THRESHOLD` は Skill 定数（例: 10 件 / 日）
- 出力は matrix + hot/cold リストの JSON

### 5.5 表示先

**`/ops` のみ**。

```
┌─ /ops ──────────────────────────────────────┐
│ 3. 密度ヒートマップ（density-map 実行結果）  │
│        7/16 7/17 7/18 7/19 7/20 7/21 ...     │
│ 東京     ■   ■   □   ■■  ■■■ □        │
│ 神奈川   □   □   □   ■   ■■  □        │
│ 大阪     □   □   □   □   ■   □        │
│                                              │
│ ⚠ 過密: 7/20 東京(15件) は分散推奨          │
│ 💡 手薄: 7/21 は全域で件数少なし            │
└──────────────────────────────────────────────┘
```

## 6. DevOps 自己改善ループ

### 6.1 ループ全体

```
ユーザーが Discovery の Ask AI に質問
        │
        ▼
ES ask_logs 蓄積（query / category / timestamp）
        │  定期ジョブで頻度集計
        ▼
高頻度カテゴリを抽出（例: density 系が多い）
        │
        ▼
skill-workflow 起動（要望 = 「高頻度カテゴリを Skill 化」）
        │
        ▼
SKILL.md 生成 → PR → 人間承認 → マージ → 配信
        │
        ├──→ Connect Agent の Skill が有効化
        │
        └──→ ES change_log に配信履歴を記録
                │
                ▼
/ops: 同期状態(sync_log) + Skill状態 + density-map結果
```

### 6.2 このループの肝

- **「何を Skill 化するか」をユーザーデータが決める**
  手打ち要望ではなく、Ask AI 実ログが要望になる
- **デモ構成の工夫**: density-map は第一弾として事前に仕込んでおき、
  「Ask AI に density 系の質問が多く寄せられたので自動配信しました」と演じられる
- **Agent 進化ダッシュボードの適用先が広がる**:
  ES Agent 向けだけでなく Connect Agent 向け Skill 配信が増える

## 7. Elasticsearch 設計（4 インデックス）

POC13 原案 + `ask_logs` 新設 + `change_log` 実装。

| インデックス | 役割 | POC13 との差 |
|---|---|---|
| `discovery_events_snapshot` | Discovery 表示用イベント一覧 | 原案通り |
| `discovery_sync_log` | 同期状態（時刻 / 成功失敗 / 件数 / 所要時間）| 原案通り |
| `ask_logs` ★ | Ask AI 入力の蓄積・頻度集計 | **本 PoC の中核** |
| `change_log` | Skill 配信履歴（PR / 承認 / 配信先 / 時刻）| architecture.md §3.2.2 原案、これまで未実装 |

### 7.1 `ask_logs` フィールド案

```json
{
  "query": "今週の東京の AI 系イベント、過密じゃない?",
  "category": "density",      // density / trend / conflict / other
  "timestamp": "2026-06-27T10:00:00+09:00",
  "session_id": "sess-xxx"
}
```

- `category` は軽量分類（キーワードベース or 軽量 LLM）

### 7.2 `change_log` フィールド案

```json
{
  "change_id": "PR-42",
  "triggered_by_request": "density",   // ask_logs 高頻度カテゴリ
  "summary": "density-map Skill を Connect Agent 向けに配信",
  "target": "poc-connect",             // poc-app / poc-connect
  "skill_name": "density-map",
  "pr_url": "https://...",
  "merged_at": "...",
  "deployed_at": "..."                 // skillFlags 反映時刻
}
```

### 7.3 `discovery_events_snapshot` フィールド案

POC13 §6.2 に準拠:

- `event_id`, `title`, `url`, `catch`, `description_plain`
- `organizer`, `place`, `address`, `prefecture`, `area`
- `started_at`, `updated_at`
- `accepted`, `waiting`, `limit`, `lat`, `lon`
- `tags_inferred`, `snapshot_at`

### 7.4 `discovery_sync_log` フィールド案

```json
{
  "synced_at": "2026-06-27T10:00:00+09:00",
  "status": "success",       // success / failure
  "event_count": 1234,
  "duration_ms": 8420
}
```

## 8. 同期ジョブ

POC13 §7 に準拠。

1. Scheduler / cron / job 起動（30 分周期）
2. connpass API v2 から今月・来月を全件取得
3. 正規化
4. ES `discovery_events_snapshot` へ bulk upsert
5. `discovery_sync_log` に結果記録

### 8.1 Discovery の変更方針

- `poc-web-openui/app/api/discovery-events/route.ts` を **ES 読みに差し替え**
- connpass 直叩きを fallback に残す（ES 死時の安全網）
- 初回表示は ES 即応答
- `fetchedAt` と同期状態を返す

## 9. /ops 画面

### 9.1 一言

**Discovery を運用する人のための、状態と俯瞰の画面**

### 9.2 構成要素（3 つ）

#### 要素 1: データ鮮度カード

```
┌──────────────────────────────────────┐
│ 最終同期: 2026-06-27 10:00 (3分前)   │
│ 件数: 1,234 件                       │
│ 状態: ● success                      │
│ 所要: 8.4s                           │
└──────────────────────────────────────┘
```

- ES `discovery_sync_log` 最新 1 件を読む
- POC13 の `sync_log` そのもの

#### 要素 2: 稼働 Skill 状態

```
┌──────────────────────────────────────┐
│ Connect Agent                        │
│   density-map          [ON]          │
│ ES Agent                             │
│   predict-attendance    [ON]         │
│   detect-conflict       [ON]         │
└──────────────────────────────────────┘
```

- poc-connect / poc-app の `/skill-flags` を読む
- Agent 進化ダッシュボードの Skill ON/OFF UI 転用
- **Connect 向け Skill が増えた** ことがここで見える

#### 要素 3: 密度ヒートマップ

§5.5 参照。density-map Skill の実行結果。

### 9.3 ナビゲーション

`components/AppNav.tsx` に `/ops` を追加:

```
分析チャット(📊) | Discovery(⌕) | Agent進化(🧬) | Ops(🔧)
```

- ピッチでは分析チャットを隠す等の調整も検討（§4）

## 10. density-map の配信先

### 10.1 決定: Connect Agent 向け（a 案）

| 観点 | 内容 |
|---|---|
| ユーザー当初動機 | 「Connect に Skill を入れると Agent 進化ダッシュボードも生きる」に合致 |
| デモ堅牢性 | ES 死んでも connpass 直叩きで密度出る（フォールバック）|
| Agent 進化の広がり | ES Agent 向けだけでなく Connect Agent 向け Skill が増える |
| データ元 | 第一段階は connpass 直叩き、ES snapshot 完成後はそちらを読む |

### 10.2 配信の仕組み（要新規）

現状 `skill-workflow` の配信先は poc-app(ES Agent) の skillFlags にハード寄り。
Connect 向け配信にするには:

- `poc-connect` の `skillFlags`（現状 `{}` 空）を有効化
- Workflow の PR 先 / skillFlags 反映先を **Connect にも**
- `poc-connect` が Skill を読むリポジトリ / パスを確認・調整

## 11. Workflow 改造

### 11.1 現状（skill-workflow.ts）

4 step: `task-planner → implementer → create-skill-pr(suspend) → finalize`

- Step3 で GitHub REST API で PR 作成 → suspend
- Step4 finalize はメッセージ返すだけ（デプロイなし・change_log なし）

### 11.2 改造点

1. **要望入力の切替**: 手打ち → ask_logs 集計結果
   - 高頻度カテゴリを要望文字列にして workflow 起動
2. **配信先の拡張**: poc-app だけでなく poc-connect の skillFlags も反映
3. **finalize で change_log 記録**: ES `change_log` に配信履歴を書く
   - `change_id` / `triggered_by_request` / `target` / `skill_name` / `pr_url` / `merged_at` / `deployed_at`
4. **（オプション）デプロイ可視化**: skillFlags 反映時刻を `deployed_at` に
   - Cloud Build 連携は本 PoC 範囲外、skillFlags 反映をもって「デプロイ」と扱う

## 12. 実装ファイル案

```text
poc-web-openui/
  app/
    ops/
      page.tsx                          # 新規 /ops 画面
    api/
      discovery-events/route.ts         # 改造 ES 読みへ
      discovery-ask/route.ts            # 改造 ask_logs 書込追加
      ops-sync-status/route.ts          # 新規 sync_log 読み
      ops-density/route.ts              # 新規 density-map 実行
      ask-frequency/route.ts            # 新規 ask_logs 集計
  components/
    ops/
      OpsPage.tsx                       # 新規
      OpsSyncStatusCard.tsx             # 新規
      OpsSkillFlagsCard.tsx             # 新規
      OpsDensityHeatmap.tsx             # 新規
    AppNav.tsx                          # 改造 /ops 追加
  lib/
    es/
      client.ts                         # 新規 ES クライアント
      indices.ts                        # 新規 4 インデックス mapping

poc-planner/
  src/mastra/workflows/
    skill-workflow.ts                   # 改造 配信先拡張・change_log 記録
  src/mastra/agents/
    task-planner.ts                     # 改造 要望=ask_logs 集計
  scripts/
    ask-frequency.mjs                   # 新規 ask_logs 集計ジョブ

poc-connect/
  src/mastra/
    skill-flags.ts                      # 改造 skillFlags 有効化
    workspace.ts                        # 確認・調整 Skill 読込パス
  skills/
    density-map/                        # 新規（Workflow で配信される第一弾）
      SKILL.md
      scripts/density.py

poc-app/
  src/mastra/
    es-mcp または内蔵 ES アクセス経路    # 確認（4 インデックス CRUD 用）

poc/scripts または新規同期ジョブ
  sync-connpass-to-es.mjs               # 新規 30 分同期ジョブ
```

## 13. フェーズ分割

### Phase 15A: ES 基盤敷設

- [x] 4 インデックスの mapping 確定
- [x] ES クライアント・CRUD ヘルパ
- [x] connpass → ES 同期ジョブ（snapshot + sync_log）
- [x] `/api/discovery-events` を ES 読みへ（connpass 直叩きは fallback）

### Phase 15B: Ask AI ログ蓄積

- [x] `/api/discovery-ask` に ask_logs 書込追加
- [x] category 軽量分類（キーワードベース）
- [x] `/api/ask-frequency` 集計エンドポイント

### Phase 15C: density-map Skill + Connect 配信

- [x] `density-map` SKILL.md + density.py
- [x] `poc-connect` skillFlags 有効化
- [x] density.py 実行経路（connpass 直叩き第一段階）
- [x] `/api/ops-density` から Skill 実行

### Phase 15D: /ops 画面

- [x] `/ops` route + コンポーネント 3 要素
- [x] AppNav に `/ops` 追加
- [x] 要素 1（sync_log）/ 要素 2（skillFlags）/ 要素 3（density）接続
- [x] 補助要素（ask-frequency / change-log）追加

### Phase 15E: Workflow 改造・ループ閉鎖

- [x] 配信先を poc-connect にも拡張（target_agent 入力追加）
- [x] finalize で change_log 記録
- [x] PR 本文に配信先・トリガ元を記載
- [x] Agent 進化ダッシュボードで Connect Skill が見える（skillFlags 表示）
- [ ] 要望入力を ask_logs 集計結果に切替（手動要望入力のまま・次フェーズ）

### Phase 15F: デモ品質調整

- [x] density-map 事前仕込み（第一弾・Connect 配信済）
- [x] /ops 3 要素の見栄え
- [ ] Ask AI ログから「自動配信」デモシナリオ（次フェーズ）

## 14. 受け入れ条件

- [ ] `/discovery` の初回表示が ES 読みで即時表示される
- [ ] Ask AI の入力が ES `ask_logs` に蓄積される
- [ ] ask_logs から高頻度カテゴリが集計できる
- [ ] skill-workflow が高頻度カテゴリを要望として起動できる
- [ ] density-map Skill が Connect Agent で実行される
- [ ] `/ops` で同期状態・Skill 状態・密度ヒートマップが見える
- [ ] Skill 配信が ES `change_log` に記録される
- [ ] Agent 進化ダッシュボードで Connect 向け Skill が見える
- [ ] ES 死でも density-map は connpass 直叩きで /ops に出る（堅牢性）

## 15. リスクと対策

| リスク | 対策 |
|---|---|
| connpass 全件取得の時間 | 30 分ジョブ化・UI と分離・ES 即応答 |
| ES index 設計が曖昧 | 4 インデックスを最小構成で始める |
| density-map の prefecture 推定精度 | 簡易ルールから始め、精度は割り切る |
| category 分類の品質 | キーワードベースで確実に、LLM は補助 |
| Connect 配信の仕組みが未開拓 | poc-connect skillFlags 有効化を先に確立 |
| ES 死時のフォールバック | density は connpass 直叩き・discovery はモック |
| /ops が広がりすぎる | 3 要素（鮮度 / Skill / 密度）に絞る |

## 16. スコープ外

- Cloud Build / 本格 CI/CD 連携（skillFlags 反映をもって「デプロイ」扱い）
- `/insights`（POC13 §9）のフル実装（Saved Keywords / 時系列比較 / AI 分析コメント）
- density-map の Discovery 反映（参加者視点は connpass 本家と被るため不採用）
- WebGPU / WebLLM 等の代替ローカル runtime（POC14 範囲）
- 分析チャット `/` のピッチ提出（普通すぎるため不採用）

## 17. 成功条件

- **DevOps ループが閉じる**: Ask AI 入力 → 集計 → Skill 化 → 配信 → change_log 記録
- **Agent 進化ダッシュボードが広がる**: Connect 向け Skill 配信が増える
- **ES が差別化要素になる**: 4 インデックスが実使用される
- **/ops が運用者の皮として成立する**: 鮮度 / Skill / 密度が 1 画面で見える
- **デモ堅牢**: ES 死でも density-map は生きる

## 18. 次アクション

- [x] 本 `POC15.md` をレビューして進めるか決める
- [x] 4 インデックスの mapping を確定する
- [x] Phase 15A（ES 基盤敷設）から着手する
- [x] Phase 15A〜15E 実装完了・統合検証済（2026-06-27）

## 19. 実装反映（2026-06-27）

POC15 の Phase 15A〜15E を実装し、実機で検証した。

### 19.1 反映済み

- **ES 4 インデックス敷設**: `discovery_events_snapshot` / `discovery_sync_log` / `ask_logs` / `change_log`
  の mapping を定義（`lib/es/indices.ts`）し、CRUD ヘルパを実装した
- **connpass → ES 同期ジョブ**: `scripts/sync-connpass-to-es.mjs` が
  30 分周期で connpass 全件取得 → snapshot bulk upsert → sync_log 記録。
  検証: 2541 件を 67 秒で投入成功
- **Discovery を ES 読みへ**: `/api/discovery-events` が ES 優先・
  connpass 直叩きは fallback。ES 経由で `source: "es"` で即時応答
- **Ask AI ログ蓄積**: `/api/discovery-ask` が入力を `ask_logs` に書込。
  キーワードベースの category 分類（density/trend/conflict/other）
- **頻度集計**: `/api/ask-frequency` がカテゴリ別頻度と topCategory を返す。
  検証: density 系質問が多く topCategory="density"
- **density-map Skill**: `density-map/SKILL.md` + `density.py`（標準ライブラリのみ）。
  connpass 直叩き or ES snapshot から日×地域の密度マトリクスを算出し
  過密/手薄を検出。検証: 14日・675件で hot 24 セル検出
- **Connect 配信**: `poc-connect` の skillFlags に `density-map` を追加（既定 ON）。
  Connect Agent プロンプトに density-map 実行手順を追記
- **`/ops` 画面**: 5 要素（データ鮮度 / Skill 状態 / 密度ヒートマップ /
  Ask AI 需要サマリ / 配信履歴）。5 分自動更新。AppNav に `/ops` 追加
- **Workflow 拡張**: `skill-workflow.ts` が `target_agent`（poc-app/poc-connect）
  と `triggered_by` を入力に取り、PR 本文に配信先を明記。
  finalize が承認時に ES `change_log` に配信履歴を記録（DevOps ループ閉鎖）

### 19.2 まだ未達（次フェーズ）

- **要望の自動化**: skill-workflow の起動要望は手動入力のまま。
  ask_logs 集計結果から「高頻度カテゴリ → 自動 Skill 化」を繋ぐ
  起動ジョブは未実装（Phase 15F で検討）
- **change_log 配信履歴**: 実データ0件（Workflow 未実行のため）。
  デモ前に Workflow を1回回して履歴を作る必要あり
- **density.py の prefecture 推定精度**: "unknown" が残る場合あり。
  簡易ルールのため、必要なら住所正規化を強化

### 19.3 検証結果サマリ

| 検証項目 | 結果 |
|---|---|
| connpass → ES 同期ジョブ | ✅ 2541件・67秒・sync_log 成功 |
| `/api/discovery-events` ES 経由 | ✅ `source: "es"`・1000件即時応答 |
| ask_logs 蓄積・分類 | ✅ density/trend/other 正確に分類 |
| `/api/ask-frequency` | ✅ topCategory="density" |
| density.py 実行 | ✅ 14日675件・hot 24セル |
| `/ops` 画面全要素描画 | ✅ HTTP 200・5要素すべて表示 |
| Workflow build（poc-planner）| ✅ Build successful |
| Next.js build / lint | ✅ 通過（既存警告のみ）|

### 19.4 実装との対応表

| 項目 | 実体 | 状態 |
|---|---|---|
| ES クライアント | `lib/es/client.ts` | 実装済 |
| 4 インデックス定義 | `lib/es/indices.ts` | 実装済 |
| snapshot 読込 | `lib/es/snapshot.ts` | 実装済 |
| connpass → snapshot | `lib/es/connpass-to-snapshot.ts` | 実装済 |
| 同期ジョブ | `scripts/sync-connpass-to-es.mjs` | 実装済 |
| ask_logs 書込・集計 | `lib/es/ask-logs.ts` | 実装済 |
| change_log（Web 側）| `lib/es/change-log.ts` | 実装済 |
| change_log（Planner 側）| `poc-planner/src/mastra/es/change-log.ts` | 実装済 |
| Discovery ES 化 | `app/api/discovery-events/route.ts` | 実装済 |
| Ask AI ログ蓄積 | `app/api/discovery-ask/route.ts` | 実装済 |
| ask-frequency API | `app/api/ask-frequency/route.ts` | 実装済 |
| ops-density API | `app/api/ops-density/route.ts` | 実装済 |
| ops-sync-status API | `app/api/ops-sync-status/route.ts` | 実装済 |
| ops-skill-flags API | `app/api/ops-skill-flags/route.ts` | 実装済 |
| ops-change-log API | `app/api/ops-change-log/route.ts` | 実装済 |
| /ops 画面 | `app/ops/page.tsx` + `components/ops/*` | 実装済 |
| density-map Skill | `skills-repo/skills/density-map/*` | 実装済 |
| Connect skillFlags 有効化 | `poc-connect/src/mastra/skill-flags.ts` | 実装済 |
| Workflow 拡張 | `poc-planner/src/mastra/workflows/skill-workflow.ts` | 実装済 |
| 要望の自動化 | （ask_logs → workflow 起動）| 未実装 |
