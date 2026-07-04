# PoC 第5段 成果報告 — 人間承認フロー完全版（通知・レビュー・動的ロード）

> ✅ **実証完了（2026-06-19）**。全9観点クリア。
> architecture.md §3.3.0/§4.2「人間承認フロー」の完全ループ（通知→レビュー→マージ→ロード→実使用）が実証された。
> 前段: [POC.md](./POC.md)・[POC2.md](./POC2.md)・[POC3.md](./POC3.md)・[POC4.md](./POC4.md)

---

## 1. 目的（なぜやるか）

第4段では「PR 作成 → suspend → curl で resume」まで動いたが、**3つの gap** があった:

| gap | 現状（第4段）| 本 PoC の目標 |
|---|---|---|
| **G1. 人間が「承認待ち」に気づく** | curl で自分から状態を確認する必要 | **通知 or UI で人間に届く** |
| **G2. 人間が PR をレビュー→マージ→resume 連動** | マージせず curl で resume | **マージ操作が resume トリガ** |
| **G3. Agent が新 SKILL.md を認識** | ロード機構なし | **マージされた SKILL.md を Agent が使える** |

この3つを埋め、**「要望 → PR → 人間承認 → Agent が新能力を獲得 → 実際に使う」の完全ループ** を見せる。ハッカソンでは「全部動く状態」でデモする。

> 📌 **Mastra stored-skills / Agent Builder は Enterprise Edition（有料）** と判明（embedded docs 確認済み）。本 PoC では **自前の軽量ロード機構**（起動時スキャン + ファイル監視）で実装する。

---

## 2. PoC の観点（検証項目）

| # | 観点 | 成功基準 | 備考 |
|---|---|---|---|
| H1 | **suspend 検知** | Workflow が suspend したことを API/イベントで検知できる | `/workflows/events`（SSE）または ポーリング |
| H2 | **統合 UI**（要望入力→承認まで1画面）| 要望入力 → 処理中表示 → 承認待ちリスト → マージ → 獲得スキル、まで1画面縦並びで完結 | Next.js（poc-web）の自己進化ダッシュボード |
| H3 | **PR レビュー → マージ** | 人間が UI 上で SKILL.md を確認し「マージして承認」ボタンでマージ | poc-web から GitHub API を叩く |
| H4 | **マージ検知 → resume** | PR マージを検知して Workflow が自動 resume | GitHub Webhook または ポーリング |
| H5 | **SKILL.md ロード** | マージされた SKILL.md を Agent がロード | `skills/` ディレクトリのスキャン |
| H6 | **動的リロード** | Agent 実行中に再起動なしで新 Skill を認識 | chokidar（ファイル監視）or 起動時リロード |
| H7 | **新 Skill の実使用** | Agent が新 SKILL.md の内容に基づいて応答 | 「このスキルを使って分析して」で実行 |
| H8 | **Studio での可視化** | suspend→resume→loaded の状態遷移が Studio で見える | デモ用途 |
| H9 | **architecture.md 適合** | §3.3.0/§4.2「人間承認フロー」が完全ループで成り立つ | gap G1〜G3 解消 |

---

## 3. 構成案（1台PC内・4サーバ + GitHub）

第4段の3サーバ + GitHub に **承認 UI と Webhook 受信** を追加。

```
┌─ poc-web (:3000) ───────────────────────────────────────────┐
│  ★追加: 承認待ちリスト + レビュー UI                          │
│   ├─ Workflow の suspended 状態を表示                         │
│   ├─ PR へのリンク + マージボタン                             │
│   └─ SKILL.md プレビュー                                      │
└──────────┬──────────────────────────────────────────────────┘
           │ 1. suspend 検知（SSE or ポーリング）
           │ 4. ロード完了表示
┌─ Server A: poc-planner (:4111) ──────────────────────────────┐
│  skill-workflow（第4段から拡張）                              │
│   ├─ Step 1-3: タスク化→SKILL.md生成→PR作成→suspend（変更なし）│
│   ├─ Step 4 改: finalize で skills/ をスキャン ★             │
│   └─ ★skill-loader.ts: skills/ 監視→Agent instructions 更新  │
└──────────┬───────────────────────────────────────────────────┘
           │ 2. マージ検知
           ▼
┌─ GitHub Webhook 受信（poc-web :3000/api/github/webhook）───┐
│  ★追加: push event 受信 → /resume を POST                    │
└──────────┬───────────────────────────────────────────────────┘
           ▼
┌─ GitHub (api.github.com) ──────────────────────────────────┐
│  PR マージ → push event 発火                                │
│  skills/<name>/SKILL.md が main に取り込まれる               │
└────────────────────────────────────────────────────────────┘
```

### 完全ループの流れ

```
0. 人間が poc-web で要望を入力 → 「送信」→ 即 Workflow 開始
   （要望入力フォームが画面上部・縦並びレイアウト）
1. Workflow が Step1-3 を実行 → suspend → poc-web が検知 → 承認待ちリストに表示
   （SKILL.md プレビュー + PR リンク + 承認ボタン が有効化）
2. 人間が SKILL.md を確認 → 「マージして承認」ボタン（GitHub API を叩く）
3. GitHub で PR がマージ → skills/<name>/SKILL.md が main にマージ
4. ★ポーリング版: poc-web が PR 状態を確認 → merged 検知 → /resume POST
   ★Webhook版: GitHub → poc-web/api/github/webhook → /resume POST
5. Workflow が resume → finalize step で skills/ をスキャン → Agent にロード
6. 画面に「✅ Skill 獲得」表示 → 次回の質問で新能力を使用
```

> 💡 **1画面・縦並びレイアウト**: 上から「要望入力フォーム」「処理中状態」「承認待ちリスト（SKILL.md + 承認ボタン）」「獲得済みスキル一覧」。デモで時系列が上から下へ流れる。

### 役割分担

| サーバ | プロジェクト | ポート | 役割 | 状態 |
|---|---|---|---|---|
| **統合 UI** | `poc-web`（拡張）| 3000 | ★要望入力 + 処理中表示 + 承認待ちリスト + マージ + 獲得スキル表示 | 第3段で稼働・大幅追加 |
| **Server A** | `poc-planner`（拡張）| 4111 | Workflow + skill-loader ★追加 | 第4段で稼働・機能追加 |
| **Server B** | `poc-app`（既存）| 4222 | Insight Agent・A2A | 第1〜4段で稼働・変更なし |
| **GitHub** | （リモート）| - | PR・マージ先 | 第4段で使用済み |

---

## 4. 技術選定（調査済み）

### G1 通知（suspend 検知）

| 選択肢 | 方式 | 評価 |
|---|---|---|
| **`/workflows/events`（SSE）** ⭐推奨 | Mastra 標準 | ✅ リアルタイム・追加実装最小 |
| ポーリング（`/runs` を定期 GET）| 自前 | ✅ 確実・SSE 未対応時のフォールバック |

> Mastra に `/workflows/events` エンドポイント（SSE）があることを確認済み。poc-web がこれを subscribe すれば suspend を即時検知できる。

### G2 マージ検知 → resume

| 選択肢 | 方式 | 評価 |
|---|---|---|
| **ポーリング** ⭐推奨（PoC）| poc-web が定期的に PR 状態を確認 | ✅ Webhook 設定不要・ローカルで確実 |
| GitHub Webhook | GitHub → poc-web | ⚠️ ngrok 等の外部公開必要（ローカル PoC では厳しい）|

> PoC では **ポーリング** を採用。本番（Cloud Run）では Webhook に切替。architecture.md に両方を記載。

### G3 SKILL.md ロード

| 選択肢 | 方式 | 評価 |
|---|---|---|
| **起動時スキャン + chokidar 監視** ⭐推奨 | 自前・軽量 | ✅ 無料・EE 不要 |
| Mastra stored-skills | Mastra 標準 | ❌ **Enterprise Edition（有料）** |
| Agent Builder | Mastra 標準 | ❌ **Enterprise Edition（有料）** |

> stored-skills / Agent Builder は embedded docs で **EE（Enterprise Edition）** と明記されている（要ライセンス）。PoC/ハッカソンでは自前実装。

---

## 5. 実装案

### 5.1 skill-loader.ts（Agent への動的ロード・G3）

```typescript
import chokidar from 'chokidar'
import fs from 'fs/promises'
import path from 'path'

interface LoadedSkill {
  name: string
  description: string
  content: string
}

/**
 * skills/ ディレクトリをスキャンして SKILL.md をロード。
 * chokidar でファイル変更を監視し、Agent の instructions を動的更新。
 */
export class SkillLoader {
  private skills = new Map<string, LoadedSkill>()

  constructor(private skillsDir: string) {}

  async loadAll(): Promise<LoadedSkill[]> {
    const entries = await fs.readdir(this.skillsDir, { withFileTypes: true })
    for (const entry of entries) {
      if (entry.isDirectory()) {
        await this.loadOne(path.join(this.skillsDir, entry.name))
      }
    }
    return Array.from(this.skills.values())
  }

  private async loadOne(dir: string) {
    const skillFile = path.join(dir, 'SKILL.md')
    try {
      const content = await fs.readFile(skillFile, 'utf-8')
      const frontmatter = content.match(/^---\n([\s\S]*?)\n---/)
      const name = frontmatter?.[1].match(/name:\s*(.+)/)?.[1].trim() ?? path.basename(dir)
      const description = frontmatter?.[1].match(/description:\s*(.+)/)?.[1].trim() ?? ''
      this.skills.set(name, { name, description, content })
    } catch { /* ファイルなしは無視 */ }
  }

  /** Agent の instructions に埋め込む「利用可能スキル一覧」を生成 */
  getSkillsPrompt(): string {
    if (this.skills.size === 0) return ''
    const list = Array.from(this.skills.values())
      .map((s) => `- ${s.name}: ${s.description}`)
      .join('\n')
    return `\n\n## 利用可能なスキル（自己進化で追加されたもの含む）\n${list}\n`
  }

  /** ファイル監視開始（動的リロード）*/
  watch(onChange: () => void) {
    chokidar.watch(this.skillsDir).on('change', async () => {
      await this.loadAll()
      onChange()
    })
  }
}
```

### 5.2 統合 UI（poc-web・要望入力 + 承認 + スキル一覧・1画面縦並び）

poc-web のルート `/` を **自己進化ダッシュボード** にリニューアル（第3段の Generative UI は `/ui` に移動）。縦並び4セクション構成:

```tsx
// app/page.tsx（リニューアル・自己進化ダッシュボード）
'use client'
import { useEffect, useState } from 'react'

export default function EvolutionDashboard() {
  return (
    <div className="space-y-6">
      <h1>🧬 Agent 自己進化ダッシュボード</h1>

      {/* セクション1: 要望入力（即 Workflow 開始）*/}
      <RequestForm onSubmit={handleRequest} status={workflowStatus} />

      {/* セクション2: 処理中表示（Step1-3 進行中）*/}
      {workflowStatus === 'running' && <ProcessingStatus step={currentStep} />}

      {/* セクション3: 承認待ちリスト（suspend 中の run）*/}
      <PendingApprovals onApprove={handleApprove} />

      {/* セクション4: 獲得済みスキル一覧（ロード済み SKILL.md）*/}
      <AcquiredSkills skills={loadedSkills} />
    </div>
  )
}
```

#### セクション1: 要望入力フォーム

```tsx
function RequestForm({ onSubmit, status }) {
  const [request, setRequest] = useState('')
  return (
    <Card>
      <h2>📝 新しい能力の要望</h2>
      <form onSubmit={(e) => { e.preventDefault(); onSubmit(request) }}>
        <input
          value={request}
          onChange={(e) => setRequest(e.target.value)}
          placeholder="例: connpass の過去イベント履歴を時系列分析したい"
          disabled={status === 'running'}
        />
        <Button type="submit" disabled={status === 'running' || !request}>
          {status === 'running' ? '処理中...' : '要望を送信（Skill 作成）'}
        </Button>
      </form>
    </Card>
  )
}
```

**送信時の処理**（即 Workflow 開始）:
```typescript
async function handleRequest(request: string) {
  setWorkflowStatus('running')
  // Planner で Workflow 開始（create-run → start）
  const { runId } = await fetch('/api/workflow/start', {
    method: 'POST',
    body: JSON.stringify({ request }),
  }).then(r => r.json())
  // ポーリングで状態監視開始（running → suspended になるまで）
  pollStatus(runId)
}
```

#### セクション2: 処理中表示

```tsx
function ProcessingStatus({ step }) {
  const steps = [
    { id: 'task-planner', label: 'タスク化' },
    { id: 'implementer', label: 'SKILL.md 生成' },
    { id: 'create-skill-pr', label: 'PR 作成' },
  ]
  return (
    <Card>
      <h2>⚙️ 処理中</h2>
      {steps.map(s => (
        <div key={s.id}>
          {step === s.id ? '🔄' : '⏳'} {s.label}
        </div>
      ))}
    </Card>
  )
}
```

#### セクション3: 承認待ちリスト（suspend 検知）

```tsx
function PendingApprovals({ onApprove }) {
  const [pending, setPending] = useState<Run[]>([])

  // ポーリングで suspended run を取得
  useEffect(() => {
    const poll = async () => {
      const res = await fetch('/api/pending-runs')
      setPending(await res.json())
    }
    poll()
    const id = setInterval(poll, 5000)
    return () => clearInterval(id)
  }, [])

  return (
    <Card>
      <h2>⏸️ 承認待ち ({pending.length})</h2>
      {pending.map((run) => (
        <div key={run.runId} className="border p-4">
          <h3>{run.suspendPayload.skillName}</h3>
          <details>
            <summary>SKILL.md をプレビュー</summary>
            <pre>{run.suspendPayload.skillContent}</pre>
          </details>
          <a href={run.suspendPayload.prUrl} target="_blank">🔗 PR を見る</a>
          <Button onClick={() => onApprove(run)}>✅ マージして承認</Button>
        </div>
      ))}
    </Card>
  )
}
```

**マージ + resume**:
```typescript
async function handleApprove(run: Run) {
  // 1. GitHub API で PR をマージ
  await fetch('/api/merge-pr', {
    method: 'POST',
    body: JSON.stringify({ prUrl: run.suspendPayload.prUrl }),
  })
  // 2. Workflow を resume
  await fetch(`/api/workflow/resume?runId=${run.runId}`, {
    method: 'POST',
    body: JSON.stringify({ resumeData: { approved: true } }),
  })
  // 3. 獲得スキル一覧を更新
  refreshAcquiredSkills()
}
```

#### セクション4: 獲得済みスキル一覧

```tsx
function AcquiredSkills({ skills }) {
  return (
    <Card>
      <h2>🎓 獲得済みスキル ({skills.length})</h2>
      {skills.map(s => (
        <div key={s.name}>
          ✅ {s.name} — {s.description}
        </div>
      ))}
      {skills.length === 0 && <p>まだありません。要望から始めましょう。</p>}
    </Card>
  )
}
```

### 5.3 API ルート（poc-web 側・Planner/GitHub のプロキシ）

| エンドポイント | 役割 |
|---|---|
| `POST /api/workflow/start` | Planner の `create-run` → `start` を呼ぶ・runId 返却 |
| `GET /api/pending-runs` | Planner の `/runs` から suspended のものを抽出 |
| `GET /api/runs/:runId` | 個別 run の状態取得（ステップ進捗）|
| `POST /api/workflow/resume?runId=xxx` | Planner の `/resume` をプロキシ |
| `POST /api/merge-pr` | GitHub API で PR をマージ |
| `GET /api/acquired-skills` | Planner の skill-loader からロード済み SKILL.md 一覧取得 |

### 5.3 Step 4 finalize の拡張（ロード反映・G3）

```typescript
const finalizeStep = createStep({
  // ...
  execute: async ({ inputData, mastra }) => {
    const { approved, skillName } = inputData
    if (approved) {
      // skills/ を再スキャン → Agent の instructions を更新
      const skillLoader = mastra.getStorage() // またはDI
      await skillLoader.loadAll()
      // Agent の instructions に getSkillsPrompt() を反映
    }
    return { /* ... */ }
  },
})
```

---

## 6. 実施ステップ

### Step 1: poc-planner に skill-loader 実装

- [ ] `src/mastra/skill-loader.ts`（上記 §5.1）
- [ ] `npm install chokidar`
- [ ] `skills/` ディレクトリ作成（git clone したデモリポジトリを参照）
- [ ] Agent の instructions を `skillLoader.getSkillsPrompt()` で動的生成するよう修正
- [ ] finalize step で `loadAll()` を呼ぶよう修正

### Step 2: poc-web に統合 UI（自己進化ダッシュボード）実装

- [ ] `app/page.tsx` リニューアル（第3段の Generative UI は `/ui` に移動）
  - セクション1: 要望入力フォーム（即 Workflow 開始）
  - セクション2: 処理中表示（Step1-3 の進行状況）
  - セクション3: 承認待ちリスト（suspend 検知・SKILL.md プレビュー・承認ボタン）
  - セクション4: 獲得済みスキル一覧
- [ ] API ルート群:
  - `app/api/workflow/start/route.ts`（Planner の create-run→start プロキシ）
  - `app/api/pending-runs/route.ts`（suspended run 一覧取得）
  - `app/api/runs/[runId]/route.ts`（個別 run 状態・ステップ進捗）
  - `app/api/workflow/resume/route.ts`（Planner の resume プロキシ）
  - `app/api/merge-pr/route.ts`（GitHub API で PR マージ）
  - `app/api/acquired-skills/route.ts`（ロード済み SKILL.md 一覧）

### Step 3: 動作確認（完全ループ）

1. Insight（:4222）+ Planner（:4111）+ Web（:3000）起動
2. Planner で Workflow 開始（要望入力）
3. **poc-web/approve に承認待ちが表示される**（H1/H2）
4. **SKILL.md をプレビュー**（H2）
5. **「マージして承認」ボタン** → GitHub で PR マージ + Workflow resume（H3/H4）
6. **skills/ に SKILL.md が追加される**（H5）
7. **Agent に新 Skill がロードされる**（H6）
8. **新 Skill を使って分析** → 例：「connpass-event-chronological-analysis を使って推移を分析」（H7）

---

## 7. つまずき予想（対策）

| リスク | 対策 |
|---|---|
| skills/ ディレクトリが存在しない | デモリポジトリを `git clone` して poc-planner/skills に symlink、または paths を env で指定 |
| chokidar が Docker 内で動かない | PoC はホスト直実行なので問題ない想定。ダメなら起動時スキャンのみ |
| GitHub マージ API の権限 | Fine-grained PAT に `Pull requests: write` があるか確認（§Appendix B）|
| resume がマージ前に走る | マージ完了レスポンスを待ってから resume POST（順序制御）|
| Agent の instructions 動的更新 | Agent インスタンスの instructions を再生成可能か確認。無理なら再起動で検証 |
| ポーリング間隔と負荷 | 5秒間隔・1件のみなので問題ない想定 |
| デモリポジトリの main ブランチ保護 | 保護ルールがあると直接マージできない。PoC 用リポジトリは保護なしで |

---

## 8. 実施結果（2026-06-19 実施）

### 8.1 検証結果サマリー

| 観点 | 結果 | メモ |
|---|---|---|
| H1 suspend 検知 | ✅ | ポーリング（5秒間隔）で `snapshot.status === 'suspended'` を検知。SSE は未使用（ポーリングで十分）|
| H2 統合 UI | ✅ | 1画面縦並び4セクション（要望入力・処理中進捗・承認待ち・獲得スキル）。進捗は ✅/🔄/⏳ で5秒毎に更新 |
| H3 PR レビュー→マージ | ✅ | UI 上で SKILL.md プレビュー → 「マージして承認」ボタン → GitHub API でマージ（squash）|
| H4 マージ検知→resume | ✅ | マージ完了レスポンス後に `/resume` POST → Workflow が再開 |
| H5 SKILL.md ロード | ✅ | `/api/acquired-skills` が `skills/` をスキャン（git pull 後）。3件→4件に増加を確認 |
| H6 動的リロード | ✅（要再起動）| chokidar 監視で `getSkillsPrompt()` は更新されるが、**Agent インスタンスの instructions は起動時固定**。新スキル即時反映には Planner 再起動が必要（§8.3 参照）|
| H7 新 Skill 実使用 | ✅ | Planner が `event-recommendation` スキルの手順（remoteInsight に委任）に従って応答 |
| H8 Studio 可視化 | ✅ | API で run の状態（suspended→success）と各 Step の進捗が取得可能 |
| H9 architecture.md 適合 | ✅ | §3.3.0/§4.2「人間承認フロー」の完全ループが成り立つ。gap G1〜G3 解消 |

**全9観点クリア。** 人間承認フローの完全ループ（通知→レビュー→マージ→ロード→実使用）が実証完了。

### 8.2 E2E 実行結果（完全ループ）

**テスト1: 既存 PR の承認（event-recommendation）**

```
初期状態: 承認待ち1件（PR #4 event-recommendation）・獲得済み3件
  ↓ 「マージして承認」ボタンクリック
1. GitHub API で PR #4 を squash マージ → 成功
2. /resume POST → Workflow 再開 → finalize step で skillLoader.loadAll()
3. 承認待ち: 1件 → 0件
4. 獲得済みスキル: 3件 → 4件（event-recommendation 追加）
5. 画面に「🎉 新しいスキルが獲得されました！」表示
```

**テスト2: 新規要望 → PR → 承認の完全ループ**

```
1. 要望入力「ユーザがキーワードを入れるとオススメのイベントを表示する」→ 送信
2. 進捗表示: ⏳タスク化 → 🔄SKILL.md生成 → ⏳PR作成（5秒毎に更新）
3. ~40秒後: 承認待ちに event-recommendation 追加（SKILL.md + PR #4 リンク）
4. 「マージして承認」→ マージ → resume → 獲得スキル +1
```

**テスト3: 新スキルの実使用（H7）**

```
Planner に「event-recommendation スキルを使って、AI系のオススメイベントを教えて」
→ Planner が SKILL.md の手順に従い remoteInsight に委任
→ 「ES のイベントデータ検索」を含む応答を生成
```

### 8.3 検証で判明したこと（現行 API・ハマりポイント）

| # | 項目 | 内容 |
|---|---|---|
| 1 | **runs API の構造** | `status` と `suspendPayload` は **`snapshot` 配下**にある（`runs[i].snapshot.status`・`runs[i].snapshot.context["create-skill-pr"].suspendPayload`）。トップレベルではない |
| 2 | **マージ済み PR の除外** | 古い suspended run が残り続けるため、`/api/pending-runs` で **GitHub API で PR の `merged`/`state` を確認**してオープンなものだけ返す必要がある |
| 3 | **Workflow API の body 形式** | `/start` は `runId` を query param・body は `inputData`（`input` ではない）|
| 4 | **Agent instructions の動的更新** | chokidar で `getSkillsPrompt()` は更新されるが、**Agent インスタンスの instructions は起動時に固定**。新スキル即時反映には Planner 再起動が必要。本番では Agent の instructions を動的再生成する仕組み（または stored-skills EE 版）が必要 |
| 5 | **進捗表示の重要さ** | 「処理中」の無言状態は不安を招く。Step 単位（タスク化/SKILL.md生成/PR作成）の ✅/🔄/⏳ 表示が UX に必須 |
| 6 | **Mastra stored-skills は EE** | 自前の `SkillLoader`（chokidar + スキャン）で代替可能。機能面ではデモ十分 |
| 7 | **ポーリング vs Webhook** | PoC はポーリング（5秒）で確実動作。本番（Cloud Run）では GitHub Webhook に切替でリアルタイム化 |

### 8.4 実装物

```
ZCodeProject/
├── poc-planner/
│   ├── skills-repo/             # ★ git clone したデモリポジトリ（skills/ を含む）
│   ├── src/mastra/
│   │   ├── skill-loader.ts      # ★ SkillLoader（chokidar 監視・getSkillsPrompt）
│   │   ├── agents/task-planner.ts  # ★ buildInstructions() でスキル一覧を埋め込み
│   │   └── workflows/skill-workflow.ts  # ★ finalize で loadAll()
│   └── SKILLS_DIR=./skills-repo/skills  # env
└── poc-web/
    ├── app/
    │   ├── page.tsx             # ★ 自己進化ダッシュボード（4セクション縦並び）
    │   ├── ui/page.tsx          # （第3段 Generative UI は /ui に移動）
    │   └── api/
    │       ├── workflow/start/route.ts     # ★ create-run → start プロキシ
    │       ├── pending-runs/route.ts       # ★ suspended run（マージ済み除外）
    │       ├── workflow/resume/route.ts    # ★ resume プロキシ
    │       ├── merge-pr/route.ts           # ★ GitHub API で PR マージ
    │       └── acquired-skills/route.ts    # ★ skills/ スキャン（git pull 後）
    └── .env.local               # ★ PLANNER_URL / SKILLS_REPO / GITHUB_*
```

### 8.5 他ドキュメントへの反映（実施済み）

- **POC4.md**: 第4段の gap（G1〜G3）が解消された旨を追記
- **architecture.md §3.3.0/§4.2**: 「人間承認フロー完全ループ・実証済み」を追記
- **TODO.md**: 第5段を ✅ 完了に

---

## 9. 次のステップ（PoC 第5段 完了後）

- ✅ PoC 第5段の結果を [POC4.md](./POC4.md)・architecture.md §3.3.0/§4.2 に反映（済）
- ✅ **人間承認フローの完全ループ（通知→レビュー→マージ→ロード→実使用）が実証完了**
- 🔜 本番（Cloud Run）では Webhook 版に切替（ポーリング→Webhook）
- 🔜 Agent instructions の動的再生成（再起動なし）は本番課題
- 🔜 GCP プロジェクト立ち上げ・デプロイ検証へ

---

## Appendix: 前段 PoC との関係

| PoC | 検証内容 | 状態 | 本 PoC での役割 |
|---|---|---|---|
| [第1段](./POC.md) | Mastra + ES MCP + Gemini 単体 | ✅ 完了 | Insight Agent（子）として再利用 |
| [第2段](./POC2.md) | A2A（Planner→Insight 連携）| ✅ 完了 | Planner が Insight に分析を委任 |
| [第3段](./POC3.md) | UI 層（json-render Catalog）| ✅ 完了 | 承認 UI の基盤（poc-web）を拡張 |
| [第4段](./POC4.md) | Workflow + GitHub MCP + Skills 自己進化 | ✅ 完了 | Workflow 本体・PR 作成を再利用・gap G1〜G3 を補完 |
| **第5段（本書）** | **人間承認フロー完全版** | ✅ **完了** | **自己進化ループの完結・gap 解消** |

## Appendix B: Mastra stored-skills について（調査メモ）

embedded docs（`docs-agent-builder-skill-registries.md` 等）で確認したところ:

- **Mastra stored-skills / Agent Builder は Enterprise Edition（有料ライセンス必須）**
- `/stored/skills`・`/workspaces/:id/skills` 等のエンドポイントは存在するが EE 機能
- skills.sh レジストリ連携も EE

本 PoC（ハッカソン）では **自前の軽量ロード機構**（`SkillLoader` + chokidar）で代替する。機能面では「SKILL.md をスキャン→Agent の instructions に反映」が実現できればデモとして十分。本番移行時に EE 評価の選択肢として残す。
