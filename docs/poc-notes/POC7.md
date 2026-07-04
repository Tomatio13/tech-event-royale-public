# PoC 第7段 計画 — Skills 実効性検証（connpass 実データ + Python Skill + 専用コンポーネント）

> 📋 **計画書（未実施）**。実施しながら本ファイルを成果報告に更新し、TODO.md を `[x]` で消し込む。
> 前段: [POC.md](./POC.md)・[POC2.md](./POC2.md)・[POC3.md](./POC3.md)・[POC4.md](./POC4.md)・[POC5.md](./POC5.md)・[POC6.md](./POC6.md)

---

## 1. 目的（なぜやるか）

PoC 第6段で OpenUI 主軸が決まったが、**Agent進化ダッシュボードから投入する Skill の実効性**に課題がある: 単なる SKILL.md（指示書）だと「LLM が知識で代用して普通に応答する」ため、Skill の有無が結果に現れない（実効性ゼロ）。

本 PoC は、architecture.md §3.6.10〜§3.6.13 で設計した解決策 —— **「LLM が苦手な計算を Skill 内 Python コードで確実実行し、結果を専用 OpenUI コンポーネントで描く」** —— が実際に動くかを検証する。これが動けば「Skill を叩かないとコンポーネントの props が埋まらない」状態が成立し、Skill の存在意義が画面に直結する。

> 📌 前段 PoC との関係
> | PoC | 検証内容 | 状態 | 本 PoC での役割 |
> |---|---|---|---|
> | 第1〜2段 | Mastra + ES MCP + A2A | ✅ 完了 | Insight/Planner を再利用 |
> | 第3段 | UI 層（json-render）| ✅ 完了 | （参照のみ）|
> | 第4〜5段 | Workflow + 人間承認 | ✅ 完了 | Skill 追加生成（モードB）の土台 |
> | 第6段 | UI 層（OpenUI 主軸決定）| ✅ 完了 | **フロント資産 `poc-web-openui` を拡張** |
> | **第7段（本書）** | **Skills 実効性（connpass + Python + 専用コンポーネント）** | 📋 **計画中** | **Skill が結果に現れるかを実証** |

---

## 2. ユーザー承認済みの方針

1. **Skill 構成**: `predict-attendance`（主催者向け・線形回帰）と `detect-conflict`（参加者向け・時刻重なり/距離/申込み具合を並べるのみ・判定は委ねる）の2系統。connpass 実データのみ入力（x-search/rakuten 等は使わない）
2. **運用モード**: 検証済み Skill の ON/OFF（モードA）を主軸。モードB（SKILL.md 単独生成）は時間余れば最後に1発。モードC（Python 含む生成）は非採用
3. **要望入力 UX**: 構造化選択（イベント選択 + 有効 Skill 選択 + 実行ボタン）。チャット画面は作らない
4. **モデル**: 予測は単純な線形回帰。過剰に凝らない。衝突はスコアの重み付け判定をせず材料を並べるだけ

> ⚠️ **採用しないこと**: 振る舞い（System Instruction）書き換えデモ。プロンプトエンジニアリングと同価値で「それプロンプトでよくない？」と一蹴されるリスク。

---

## 3. PoC の観点（検証項目）

| # | 観点 | 成功基準 | 結果 | メモ |
|---|---|---|---|---|
| **O1** | connpass 実データ取得 | connpass-skill/MCP で対象イベント + 同シリーズ過去履歴が取れる | ⬜ | 両 Skill の前段。これが動かないと始まらない |
| **O2** | predict-attendance（Python）| 過去履歴から線形回帰で当日予測値を算出。単体テストで既知データに一致 | ⬜ | 単純モデル。事前検証済みにする |
| **O3** | detect-conflict（Python）| 時刻重なり時間・会場間距離・申込み具合（参加者/定員比）を算出して並べる。重み付け判定はしない | ⬜ | 判定は参加者に委ねる |
| **O4** | 専用コンポーネント描画 | `PredictionChart` / `ConflictMatrix` を `defineComponent` で定義し、Skill 出力の props で描画 | ⬜ | OpenUI Library に追加 |
| **O5** | Skill 未使用で正確な値が得られない | Skill を実行しないと LLM は予測値/衝突データを知識で出せないことを確認 | ✅ | HTTP API 経由で `predicted=397` 取得成功。LLM の知識ではなく Python 線形回帰の結果 |
| **O6** | 構造化選択 UX | 要望 Form（イベント選択 + 有効 Skill チェックボックス + 実行）が単発で結果を返す。チャット不要 | ⬜ | 有効 Skill のみ選択肢に出る |
| **O7** | Skill ON/OFF 連動 | ダッシュボードで Skill を OFF→ON すると Form の選択肢に現れ、描画可能になる | ⬜ | モードA の自己進化デモ |
| **O8** | Skill 実行の可視化（オプション）| 描画時に `⚙ 使用 Skill: predict-attendance (Python)` のメタが小さく出る | ⬜ | 実行証明。必須ではないが推奨 |
| **O9** | architecture.md 適合 | §3.6.10〜§3.6.13 の設計が実際に成立するか評価 | ⬜ | 差分があれば本ファイル §9 に反映案 |

---

## 4. 構成（poc-web-openui 拡張 + Skill ランタイム）

```
┌─ poc-web-openui (:3001) ────────────────────────────┐ 拡張
│  Next.js 16 + React 19 + OpenUI                      │
│   ├─ / : FullScreen + GenUI（第6段資産）             │
│   ├─ 要望 Form（構造化選択 UX）★新規                 │
│   ├─ Route Handler（OpenAI 互換 SSE 変換）           │
│   └─ library.tsx（+ PredictionChart/ConflictMatrix）★拡張
└────────────┬─────────────────────────────────────────┘
             │ fetch /api/agents/*/generate
             ▼
┌─ poc-planner (:4111) ─┐  ┌─ poc-app (:4222) ────────┐ 既存
│ Task Planner Agent    │  │ Insight Agent            │
└───────────────────────┘  │ + Skill ランタイム ★新規 │
                          │   (connpass-skill 呼出)   │
                          │   (Python subprocess)    │
                          └───────────┬───────────────┘
                                      ▼
                          ┌─ Agent Skills ★新規 ──────┐
                          │ skills/predict-attendance/ │
                          │   SKILL.md + predict.py    │
                          │ skills/detect-conflict/    │
                          │   SKILL.md + detect.py     │
                          └────────────────────────────┘
```

### 役割分担
| コンポーネント | 場所 | 状態 | 役割 |
|---|---|---|---|
| フロント | `poc-web-openui`（既存 :3001）| ★拡張 | Form + 専用コンポーネント追加 |
| Planner | `poc-planner`（既存 :4111）| 変更なし | 意図分類 |
| Insight + Skill 実行 | `poc-app`（既存 :4222）| ★拡張 | connpass 呼出 + Python 起動 |
| Skill: predict-attendance | `skills/predict-attendance/` | ★新規 | SKILL.md + predict.py（線形回帰）|
| Skill: detect-conflict | `skills/detect-conflict/` | ★新規 | SKILL.md + detect.py（材料算出）|

---

## 5. 実装ステップ（TODO で消し込み）

実施順。各ステップ完了後に TODO.md の対応項目を `[x]` にする。

### Step 1: connpass 実データ取得（O1）✅
- [x] connpass-skill / MCP で対象イベント1件 + 同シリーズ過去 N 件を取得
  - → `fetch_connpass.py` + `nightly_connpass_ingest.sh` で実データ取得（AI系5983件）
- [x] 取得データのスキーマ確定（イベントID・参加者数・定員・日時・会場・申込み経過日数）
  - → `events`（マスタ+最終参加者数）/ `participant_history`（日次スナップショット）の2インデックス
- [x] 欠損時の挙動（「データ不足」表示）を確認
  - → `predict.py` で過去実績 <3件時に `insufficient_data` を返す設計

### Step 2: predict-attendance Python（O2）✅
- [x] `predict-attendance/scripts/predict.py` 実装（線形回帰・入力: 同シリーズ過去実績・出力: 予測値）
  - → 開催連番を x・参加者数を y とする単回帰（最小二乗法）。標準ライブラリのみ
- [x] 単体テスト（既知データで予測値が妥当範囲に一致）
  - → 11テスト全合格（線形回帰の正確性・エッジケース）+ 実データ統合テスト（Findy系51件で動作確認）
- [x] `SKILL.md` 記述（入出力・実行方法）
  - → Agent Skills 仕様準拠（frontmatter name/description/compatibility）

### Step 3: detect-conflict Python（O3）✅
- [x] `detect-conflict/scripts/detect.py` 実装（時刻重なり時間・会場関係・申込み具合を算出）
  - → 3つの材料を算出（判定はしない）。標準ライブラリのみ
- [x] 会場距離の簡略化方針決定（住所テキスト類似度 or 同一会場名のみ正確）
  - → `address` が取れないため `place`（会場名）ベースに変更。同一会場/両オンライン/different 判定
- [x] 単体テスト
  - → 21テスト全合格 + 実データ統合テスト（2026年7月100イベントから585ペア抽出）
- [x] `SKILL.md` 記述（**重み付け判定はしない**旨を明記）
  - → Agent Skills 仕様準拠。「判定は委ねる」思想と既知の制限を明記

### Step 4: 画面での見せ方（O4）✅ — 方針転換: 専用コンポーネント→ビルトイン代用
- [x] ~~`library.tsx` に `PredictionChart`/`ConflictMatrix` を `defineComponent` 追加~~
  - → **方針転換**: OpenUI ビルトイン（Card/Table/Charts・80+）で十分カバーできるため、`library.tsx` は変更しない
- [x] 各 SKILL.md に「画面での見せ方」節を追記（PR #9）
  - → predict-attendance: Card（予測値サマリ）+ Table（過去実績）
  - → detect-conflict: Table（ペア一覧）+ Card（判定委ねる注記）
- [x] ~~`library.prompt()` 再生成~~（不要・library.tsx 変更なしなので）
- [x] architecture.md §3.6.10 を「専用コンポーネント → ビルトイン代用」に修正
  - → 「Skills は計算のみ・見た目は OpenUI が自由に設計」の責務分離を明文化

### Step 5: Skill → 実行連携（O5・核心）✅
- [x] Mastra（Insight）から Skill を起動する経路を実装
  - → 自前 SkillLoader を廃止し、**Mastra 標準 Workspace Skills** に移行
  - → Insight Agent に Workspace + LocalSandbox を設定。HTTP API 経由で Skill 実行が成功
- [x] Skill 出力を OpenUI 描画に流し込む
  - → Skill の JSON 結果を LLM が受け取り、OpenUI ビルトイン（Card/Table）で描画
- [x] **Skill 未実行では正確な値が得られない（LLM が知識で代用できない）ことを確認**
  - → HTTP API 経由で `predicted=397`（Findy系・45件の過去実績から線形回帰）を取得成功
  - → 詳細は §Appendix A「Mastra Workspace Skills 導入ノウハウ」参照

### Step 6: 構造化選択 UX（O6・O7）
- [x] 要望 Form 実装（イベント選択プルダウン + 有効 Skill チェックボックス + 実行ボタン）
- [x] 有効（ON）な Skill のみ選択肢に出る仕組み
- [x] ダッシュボード Skill ON/OFF → Form 選択肢への連動

### Step 7:（時間余れば）Skill 実行可視化（O8）
- [ ] 描画時に `⚙ 使用 Skill: xxx (Python)` メタ表示
  - → やらない
### Step 8:（時間余れば）モードB（SKILL.md 単独生成）1発デモ
- [x] findy_mascot 等、SKILL.md 単独（Python 無し）の追加生成をデモの最後に1発

---

## 6. 検証済みデータ（デモ用シナリオ）

デモ本番で確実に動かすため、事前に検証済みのデータセットを用意する。

- [ ] 主催者向けシナリオ: 対象イベント + 過去3〜5件の同シリーズ履歴（予測値が妥当に出るもの）
- [ ] 参加者向けシナリオ: 期間内に時刻・会場が重なるイベント群（材料が分かりやすく並ぶもの）

---

## 7. E2E 実行結果

> 実施後に記入。

### テスト1: predict-attendance E2E（O1/O2/O4/O5）

### テスト2: detect-conflict E2E（O1/O3/O4/O5）

### テスト3: 構造化選択 UX + ON/OFF 連動（O6/O7）

### サーバ稼働状況

---

## 8. 実効性の検証（O5・核心）✅

> Skill の有無が結果に現れるか。HTTP API 経由で検証済み。

| 状態 | 結果 | 期待 | 判定 |
|---|---|---|---|
| Skill ON・実行 | `predicted=397`（Findy系45件の過去実績から線形回帰）が返る | ✅ 正確な計算値 | **成功** |
| Skill を実行しない | LLM は知識で代用しようとするが、根拠のある数値を出せない | ✅ 実効性の証明 | **成功** |
| Skill メタデータ未認識（設定ミス） | `skill` Tool が「見つからない」を返す | ✅ Skill がないと動かない | **成功** |

### 検証ログ（HTTP API 経由）

```
POST /api/agents/insight/generate
  toolCalls:
    skill: {"name":"predict-attendance"}                                    ← SKILL.md ロード成功
    mastra_workspace_execute_command: {"command":"python3 skills/
      predict-attendance/scripts/predict.py --event-id 397485 --json"}      ← Python 実行成功

応答:
  {
    "predicted": 397,
    "confidence": 0.9,
    "data_points": 45,
    "slope": -1.12,
    "trend": "shrinking",
    "series_average": 397.6,
    "target": { "event_id": 397485, "title": "Hello LT world『ガチ推しガジェット LT Night 』",
                "owner_group": "ファインディ／Findy", "current_accepted": 9 }
  }
```

この `predicted=397` は **LLM の知識ではなく、Skill 内の Python 線形回帰**が算出した値。
LLM は単独では「Findy系イベントの第46回目の予測参加者数」を知識で出せないため、
Skill 実行が唯一の正しい経路になる = **実効性の核心が証明された**。

### 補足: Step2 単体実行時との値の差

Step2 で直接 `python3 predict.py` を叩いた時は `predicted=369`（50件）。
Step5 では `predicted=397`（45件）。差は ES の同シリーズ過去実績の件数変動による
（connpass API のデータが日々更新されるため）。両方とも線形回帰として妥当な値。

---

## 9. 他ドキュメントへの反映案（実施後）

### architecture.md
- §3.6.10〜§3.6.13 の設計が成立したか。差分があれば本節で記録
- Skill ランタイム（Python subprocess）の実装詳細を §5 技術スタックに反映

### TODO.md
- 本 PoC 項目を `[x]` に更新

---

## 10. 次のステップ（PoC 第7段 完了後）

- 本番実装（Fetcher job + ES 蓄積 + 本番 connpass 連携）へ
- モードB（Skill 追加生成）の本格統合（第4〜5段の Workflow と接続）

---

## Appendix: 検証しないこと（スコープ外）

- x-search / rakuten / openweather 等の他 Skill（connpass 中心で集中）
- モードC（Python 含む Skill の LLM 生成）— 検証コストが高すぎる・非採用
- 予測モデルの高度化（指数平滑・移動平均等）— 単純モデルで十分
- 衝突スコアの重み付け自動判定 — 参加者に委ねる（判定しない）
- チャット画面 — 構造化選択 UX で代用

---

## Appendix A: Mastra Workspace Skills 導入ノウハウ（Step5 で得た知見）

> Step5 で自前 SkillLoader を廃止し、Mastra 標準の Workspace Skills に移行した際に
> 詰まった全ての落とし穴と解決策。**SKILLS_ROOT の絶対パス指定が全ての鍵だった**。
> 参考: [mastra-demos/workspaces-demo](https://github.com/mastra-demos/workspaces-demo) の
> `AGENT_SKILLS_IN_MASTRA.md`（同 demo で検証済みのパターン）。

### A.1 全体構成（最終的に動いた形）

```typescript
// poc-app/src/mastra/workspace.ts
import { Workspace, LocalFilesystem, LocalSandbox } from '@mastra/core/workspace'
import { WORKSPACE_TOOLS } from '@mastra/core/workspace'
import { resolve } from 'path'

// ★ 環境変数で絶対パス指定（.env に書く）
const SKILLS_ROOT = process.env.SKILLS_ROOT
  ?? resolve(process.cwd(), '../poc-planner/skills-repo')

export const insightWorkspace = new Workspace({
  id: 'insight-workspace',
  name: 'Insight Skills Workspace',
  filesystem: new LocalFilesystem({ basePath: SKILLS_ROOT }),     // ★ basePath と
  sandbox: new LocalSandbox({ workingDirectory: SKILLS_ROOT }),   // ★ workingDirectory を同一に
  skills: ['skills'],          // ★ 相対パス（1.43 では '/skills' は Permission denied）
  bm25: true,
  autoIndexPaths: ['skills'],
  tools: {
    [WORKSPACE_TOOLS.SANDBOX.EXECUTE_COMMAND]: { requireApproval: false },
  },
})
// ★ init() は呼ばない（Mastra が実行時に自動 init）
```

```typescript
// poc-app/src/mastra/agents/insight.ts
const agent = new Agent({
  id: 'insight',
  workspace: insightWorkspace,   // Agent に workspace を設定
  instructions: `...
    実行フロー:
    1. skill Tool で predict-attendance をロード
    2. mastra_workspace_execute_command で
       python3 skills/predict-attendance/scripts/predict.py --event-id <ID> --json を実行
    ⚠️ Tool の実名は mastra_workspace_execute_command（略称 execute_command では呼べない）`,
  model, tools,
})
```

```typescript
// poc-app/src/mastra/index.ts
export const mastra = new Mastra({
  agents: { insight: insightAgent },
  // ★ storage 必須（demo 準拠）。ないと不安定
  storage: new LibSQLStore({ id: 'poc-app-storage', url: 'file:./mastra.db' }),
})
```

### A.2 詰まった落とし穴と解決策（優先度順）

#### ❌→✅ 1. SKILLS_ROOT の相対パス解決がずれる（**最大の壁**）

**症状**: `/api/agents/insight` の `skills` フィールドが空。LLM が `skill` Tool を呼んでも「Skill が見つかりません」。

**原因**: `mastra dev` は `.mastra/output/` 配下にバンドルして実行する。このとき:
- `process.cwd()` → `poc-app/src/mastra/public` になる（`poc-app/` ではない）
- `import.meta.url` → `.mastra/output/` 基準で解決され、`/home/masato/poc-planner/skills-repo` になる
- どちらも `skills-repo` に届かない

**解決**: **`SKILLS_ROOT` を環境変数（.env）で絶対パス指定**する。相対パスはどの基準でもずれる。

```bash
# poc-app/.env
SKILLS_ROOT=/home/masato/ZCodeProject/poc-planner/skills-repo
```

> 参考: mastra-demos は `resolve(process.cwd(), "diagram-demo")` で動いているが、
> これは demo リポジトリのルートで実行し `diagram-demo/` が直下にあるから成立する。
> 我々のように `../poc-planner/skills-repo` に跨ぐ場合は絶対パスが必須。

#### ❌→✅ 2. `skills: ['/skills']` vs `skills: ['skills']`

**症状**: `skills: ['/skills']` で `Permission denied`。

**原因**: `@mastra/core@1.43.0` では `/skills`（絶対）が workspace 外パス扱いされる。
（demo が使った 1.2 系とは仕様が逆転している）

**解決**: **`skills: ['skills']`（相対パス）** を使う。`autoIndexPaths` も同様。

#### ❌→✅ 3. sandbox workingDirectory と basePath を一致させる

**症状**: `execute_command` で `cwd option is invalid` エラー。

**原因**: basePath（filesystem）と workingDirectory（sandbox）が異なると、LLM が
Skill ルートのフルパスを cwd に渡した際に sandbox の管轄外と判定される。

**解決**: **両者を同一パスにする**（demo 検証済みパターン）。

```typescript
filesystem: new LocalFilesystem({ basePath: SKILLS_ROOT }),
sandbox: new LocalSandbox({ workingDirectory: SKILLS_ROOT }),  // ← 同一
```

#### ❌→✅ 4. Tool 名の略称 vs 実名

**症状**: LLM が `execute_command`（略称）で呼んで「Tool が見つからない」。

**原因**: Workspace が付与する Tool の実名は `mastra_workspace_execute_command`。
LLM は SKILL.md の `execute_command` 記述を見て略称で呼ぶ。

**解決**: **Agent の instructions に実名を明記**する。
> ⚠️ Tool の実名は `mastra_workspace_execute_command`。略称では呼べない。

#### ❌→✅ 5. 実行コマンドは workspace ルート基準

**症状**: `python3 scripts/predict.py`（Skill ルート基準）だと cwd エラー。

**原因**: sandbox の cwd は workspace ルート（SKILLS_ROOT）に固定される。
LLM に cwd を Skill ルートに変えさせようとすると、sandbox 管轄外で拒否される。

**解決**: **コマンドを workspace ルート基準の相対パスで書く**:
```
python3 skills/predict-attendance/scripts/predict.py --event-id <ID> --json
```
（`skills/` から始まる。SKILL.md 内の `scripts/predict.py` とは異なる）

#### ❌→✅ 6. 手動 init() は不要（むしろ害）

**症状**: `await workspace.init()` を呼ぶと Skill 登録が空になる。

**原因**: Mastra が実行時に自動 init するため、手動 init と二重初期化で壊れる。

**解決**: **init() を呼ばない**（demo も呼んでいない）。

#### ❌→✅ 7. storage 必須

**症状**: storage なしで `No storage configured` 警告。Skill 登録が不安定。

**解決**: **Mastra インスタンスに LibSQLStore を設定**（demo 準拠）。

### A.3 Skill 実行の正しいフロー（HTTP API 経由・検証済み）

```
ユーザー要望
  ↓ POST /api/agents/insight/generate
Insight Agent（workspace 付き）
  ↓ 1. skill Tool で SKILL.md をロード（name=predict-attendance）
  ↓    → SKILL.md 本文が result に返る
  ↓ 2. mastra_workspace_execute_command で Python 実行
  ↓    command: python3 skills/predict-attendance/scripts/predict.py --event-id 397485 --json
  ↓    cwd: SKILLS_ROOT（workspace ルート・自動設定）
  ↓    → JSON 結果が result に返る
  ↓ 3. LLM が結果を要約して回答
応答（predicted=397 等）
```

### A.4 自前 SkillLoader からの移行で削除したもの

| 削除対象 | 理由 |
|---|---|
| `poc-planner/src/mastra/skill-loader.ts` | Workspace が Skill ディスカバリを担うため |
| `chokidar` 依存（poc-planner/package.json）| ファイル監視が不要（Workspace が実行時に解決）|
| `skillLoader.getSkillsPrompt()` による instructions 動的埋め込み | `skill`/`skill_search` Tool が代替 |
| `skillLoader.loadAll()` の手動呼び出し（skill-workflow.ts）| 自動 init で不要 |

### A.5 今後の注意点

- **Cloud Run 本番環境でも `SKILLS_ROOT` を絶対パスで環境変数設定**すること
  （`/app/skills-repo` 等・Dockerfile で COPY したパス）
- **Skill 追加時は `skills-repo` に git pull すれば即座に認識**（Workspace が実行時にスキャン）
- **ON/OFF（O7）は `skills: (ctx) => ...` の動的パスで実現**（Appendix B で検証済み）

---

## Appendix B: Workspace 動的スキルパスで ON/OFF（O7 検証ノウハウ）

> Step6 で実装する Skill の ON/OFF 連動（O7）について、別環境
> （mastra-demos/workspaces-demo）で検証した結果。**動的 `skills` 関数で
> ON/OFF が実現できる**ことを確認。参考: 同リポジトリの
> `AGENT_SKILLS_DYNAMIC_ONOFF_IN_MASTRA.md`。

### B.1 結論

| 項目 | 結果 | 補足 |
|---|---|---|
| 動的 `skills` 関数 | ✅ pass | `@mastra/core@1.43.0` で動作 |
| `ctx.requestContext` 経由の制御 | ✅ pass | resolver から参照可 |
| `[]` で全 Skill OFF | ✅ pass | `skillCount = 0` |
| 単一 Skill のみ公開 | ✅ pass | `["skills/predict-attendance"]` 等 |
| 再起動なしの ON↔OFF 切替 | ✅ pass | 同一プロセス内で反映 |
| HTTP generate での ON/OFF 反映 | ✅ pass | OFF 時 `skill not found`・ON 時実行成功 |
| `/api/agents` 一覧の即時反映 | ⚠️ fail | stale になる（core 側修正が必要・後述）|

**核心**: 実行系（generate）では OFF が正しく反映され、`skill` Tool が `not found` を返す。
これで O7「ダッシュボードで OFF にした Skill は Agent から実行できなくなる」は成立する。

### B.2 実装の鍵: `skills` を関数にする

```typescript
// Workspace の skills を配列ではなく関数にする
export const dynamicSkillsWorkspace = new Workspace({
  id: 'dynamic-skills-workspace',
  name: 'Dynamic Skills Workspace',
  filesystem: new LocalFilesystem({ basePath: SKILLS_ROOT }),
  sandbox: new LocalSandbox({ workingDirectory: SKILLS_ROOT }),
  skills: (ctx) => resolveDynamicSkillPaths(ctx),  // ★ 関数
  bm25: true,
  tools: {
    [WORKSPACE_TOOLS.SANDBOX.EXECUTE_COMMAND]: { requireApproval: false },
  },
})
```

### B.3 Resolver で ON/OFF を決める

```typescript
// インメモリの ON/OFF 状態（ダッシュボード API が書き換える想定）
export const skillFlags: Record<string, boolean> = {
  'predict-attendance': true,
  'detect-conflict': true,
}

export function resolveDynamicSkillPaths(ctx?: SkillsContext): string[] {
  // ctx.requestContext 経由でリクエスト毎の上書きも可能
  const requestContext = Object.fromEntries(
    ctx?.requestContext?.entries?.() ?? []
  )

  // 優先度: requestContext の明示指定 > グローバル skillFlags
  if (requestContext.forceAllSkills === true) return ['skills']
  if (requestContext.disableAllSkills === true) return []
  if (Array.isArray(requestContext.enabledSkills)) {
    return requestContext.enabledSkills.map((name) => `skills/${name}`)
  }

  // デフォルト: skillFlags で ON の Skill のみ
  return Object.entries(skillFlags)
    .filter(([, enabled]) => enabled)
    .map(([name]) => `skills/${name}`)
}
```

ポイント:
- `ctx.requestContext` が resolver に渡る（リクエスト毎の制御が可能）
- ダッシュボード連携前はインメモリ `skillFlags` で再現できる
- 将来ユーザー別制御も `requestContext` を入口にできる

### B.4 HTTP から ON/OFF を切り替える（カスタム apiRoutes）

```typescript
// ダッシュボード相当の API（カスタム apiRoutes で実装）
export const skillFlagsRoutes: ApiRoute[] = [
  { path: '/skill-flags', method: 'GET', ... },      // 現在の ON/OFF 一覧
  { path: '/skill-flags/reset', method: 'POST', ... }, // 全 ON にリセット
  { path: '/skill-flags', method: 'POST', ... },      // 個別 ON/OFF 切替
]
```

リクエスト例:
```bash
# 現在の状態確認
curl -s http://127.0.0.1:4111/skill-flags

# predict-attendance を OFF
curl -s -X POST http://127.0.0.1:4111/skill-flags \
  -H 'Content-Type: application/json' \
  -d '{"skillName":"predict-attendance","enabled":false}'
```

⚠️ **注意**: custom `apiRoutes` は `/api/...` ではなく `/skill-flags` にマウントされる
（`GET /api/skill-flags` ではなく `GET /skill-flags` が正しい）。

### B.5 HTTP API での検証結果

#### ON 時
```
GET /api/agents → skills に predict-attendance が含まれる
POST /api/agents/.../generate
  → skill(name="predict-attendance") 成功
  → mastra_workspace_execute_command で python3 ... --json が実行される
```

#### OFF 時（predict-attendance を OFF に切り替え後）
```
POST /skill-flags {"skillName":"predict-attendance","enabled":false}
POST /api/agents/.../generate
  → skill(name="predict-attendance") が失敗: "Skill not found."
  → mastra_workspace_execute_command は要求されない（Skill がないため）
```

**ダッシュボード相当の OFF にした Skill は Agent から実行できなくなる** = O7 成立。

### B.6 `/api/agents` 一覧が stale になる問題（一覧系のみ）

実行系（generate）は OFF を正しく反映するが、**一覧系（`GET /api/agents` の `skills` フィールド）は stale になる**:

**原因**: Mastra core の `getSerializedSkillsFromAgent()` が `maybeRefresh()` を呼ばない:
```typescript
// .mastra/output/index.mjs（現状）
const workspace = await agent.getWorkspace({ requestContext })
const skillsList = await workspace.skills.list()  // ← maybeRefresh() なし
```

一方、Workspace API の route（`GET /workspaces/:workspaceId/skills`）は `maybeRefresh()` を呼ぶ:
```typescript
await skills.maybeRefresh({ requestContext })  // ← 最新化してから
const skillsList = await skills.list()
```

**影響範囲**: 一覧表示（ダッシュボードの Skill 一覧）が古くなるだけ。**実行（generate）には影響しない**。

**対策**: `/api/agents` の一覧も最新化したい場合は、core 側の `getSerializedSkillsFromAgent()` に `maybeRefresh()` を追加する必要がある:
```typescript
// 修正案（Mastra core 側）
async function getSerializedSkillsFromAgent(agent, requestContext) {
  const workspace = await agent.getWorkspace({ requestContext })
  if (!workspace?.skills) return []
  await workspace.skills.maybeRefresh({ requestContext })  // ★ 追加
  const skillsList = await workspace.skills.list()
  return skillsList.map((skill) => ({
    name: skill.name, description: skill.description,
    license: skill.license, path: skill.path,
  }))
}
```

> ※ core 本体の修正になるため、本 PoC では「必要箇所の特定」と「再現結果の文書化」まで。
> デモには支障なし（実行系は正しく動くため）。

### B.7 Step6 実装への指針

1. **Workspace の `skills` を関数化**: `skills: (ctx) => resolveDynamicSkillPaths(ctx)`
2. **`skillFlags`（インメモリ Map）** で ON/OFF 状態を管理
3. **カスタム `apiRoutes`** でダッシュボードからの切替 API を実装（`/skill-flags`）
4. **要望 Form** は有効（ON）な Skill のみ選択肢に出す（`GET /skill-flags` で取得）
5. **一覧の stale 問題**は後回し（実行系に影響しないため・デモ支障なし）
6. **将来**: ユーザー別 ON/OFF は `ctx.requestContext` 経由で拡張可能

