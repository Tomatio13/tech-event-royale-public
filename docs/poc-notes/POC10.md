# PoC 第10段 — humation によるセッション別アバター導入（Phase 1）

> 関連:
> - [POC9 オーケストレータ構成への分割](./POC9.md)
> - [humation — Hand-drawn kawaii avatar engine](https://github.com/endo-yusuke/humation)
> - 前段: POC9（オーケストレータ化・3エージェント分割）

## 1. 目的（なぜやるか）

POC9 で 3 エージェント構成（Router / ES / Connect）が確立した。チャット UI
（`poc-web-openui`・`@openuidev/react-ui` の `FullScreen`）は現状 **単一の発言者**
（`agentName="Tech Event Royale"`）として振る舞い、アシスタントのアイコンは
標準のプレースホルダに依存している。

本 PoC は [humation](https://github.com/endo-yusuke/humation)（手描き風かわいい
アバターアイコンエンジン・**AI/API 不要・決定論的**）を導入し:

- **セッション（スレッド）ごとにランダムで異なるアバター**を表示
- **同一セッション内では常に同一アバター**を維持

することで、デモ映えする UI 体験を最小コストで実証する。humation が「AI/API 不要・
決定論的」である点は、POC8/9 のハルシネーション防止思想（外部呼び出しによる
リスク増大を避ける）と整合する。

> 本ドキュメントは **Phase 1（単一アシスタントアイコンの humation 化）** の計画。
> Phase 2（エージェント別出し分け）はスコープ外。

## 2. 結論（TL;DR）

- **humation 導入**: `@humation/react` + `@humation/assets-humation-1` を依存追加
- **seed = threadId 派生**: `useThreadList((s) => s.selectedThreadId)` から seed を生成
- **同一スレッドは同一アバター**: humation は「同じ seed → 同じアバター」を保証
- **logoUrl 経由で表示**: humation の `<Avatar>` SVG を dataURL 化して `FullScreen`
  の `logoUrl` に渡す（ヘッダー + 吹き出しアイコンが humation 化される）
- **外部 API なし**: アイコン生成のためのネットワーク呼び出し・コスト・ハルシネーション
  リスクは一切増えない

## 3. 背景・調査（実装前に確認した制約）

### 3.1 humation の仕組み

- `<Avatar assets={humation1} seed={...} size={...} />` で決定論的に手描き風 SVG を生成
- **seed → FNV-1a ハッシュ → 部品選択** の完全決定論（同じ seed なら常に同じアバター）
- クライアントサイド完結・`sideEffects: false`・軽量
- パッケージ構成: `@humation/react`（React コンポーネント）/ `@humation/assets-humation-1`
  （アセットセット）/ `@humation/core`（自動依存）

### 3.2 OpenUI（react-ui / react-headless）の制約

`FullScreen` のアシスタントアイコン関連 props（`SharedChatUIProps` より）:

- `logoUrl?: string` — 単一の画像 URL のみ。`<img>` として描画される想定
- `showAssistantLogo?: boolean` — ロゴ表示切替
- `agentName?: string` — 表示名（文字列のみ）

→ **メッセージごとのアイコン出し分けは標準 props では不可**。出し分けが必要な場合は
`assistantMessage` レンダープロップ内でバブルごと自前描画する必要がある（Phase 2 課題）。

### 3.3 スレッドID の取得方法

- `assistantMessage` レンダープロップが受け取るのは `{ message, isStreaming }` のみ
  （threadId は来ない）
- しかし `useThreadList((s) => s.selectedThreadId)` で現在選択中の threadId が
  `string | null` として取得できる（`@openuidev/react-headless` の `ThreadListState`）
- `AssistantMessage` 型は Zod `strip` モードでカスタムフィールドを持てないため、
  メッセージ経由で seed を運ぶことは不可 → フック内で `useThreadList` を直接呼ぶ

## 4. 設計判断（確定事項）

以下は実装前に合意した判断:

1. **セッションの定義 = スレッド(threadId)単位**:
   - 新規スレッド選択 → seed 変化 → アバター切替
   - 同一スレッド → 同一 seed → 同一アバター
   - 既存の `threadStore`（インメモリ・サーバプロセス内 global Map）と整合。
     プロセス生存中は threadId が維持されるため、リロード後も同一アバターが維持される

2. **seed は threadId から派生（そのままではない）**:
   - threadId は `t_<timestamp>` 形式で、そのまま seed にするとハッシュ偏りが出る
   - ソルト付与 + 簡易ハッシュを噻ませてから humation の `seed` に渡す
   - threadId 未選択時（新規チャット直後等）は `crypto.randomUUID()` でフォールバック

3. **表示位置 = `logoUrl` 経由**（`assistantMessage` 内自前描画ではない）:
   - 実装最小・標準バブルのスタイルを再現する手間なし
   - ヘッダー + 吹き出しアイコンが連動して humation 化される
   - Phase 2（エージェント別出し分け）への阻害がない（後から拡張可能）

4. **SVG → dataURL 変換**:
   - `react-dom/server` の `renderToStaticMarkup` で `<Avatar>` を SVG 文字列化
   - `encodeURIComponent` で `data:image/svg+xml,...` 形式の dataURL を生成
   - `useMemo` で threadId ごとに1回のみ計算（再描画コストなし）

## 5. 構成

```
poc-web-openui
   ├─ app/page.tsx                      ← useSessionAvatar() を呼び logoUrl に接続
   ├─ lib/useSessionAvatar.ts (新規)    ← threadId→seed→SVG dataURL を返すフック
   └─ package.json                      ← @humation/react + @humation/assets-humation-1 追加
```

### データフロー

```
useThreadList(selectedThreadId)
        │
        ▼
  seed 派生（ソルト + ハッシュ）
        │
        ▼
  <Avatar assets={humation1} seed={seed} size={128} />
        │  (renderToStaticMarkup)
        ▼
  SVG 文字列 → encodeURIComponent → data:image/svg+xml,...
        │
        ▼
  FullScreen logoUrl={dataUrl}
        │
        ▼
  ヘッダー + 吹き出しアイコンが humation アバターで表示
```

## 6. 実装ステップ

> 進行管理: 各 Step が終わるごとに `[x]` にしていく。

### Step 1: 依存追加

- [ ] `poc-web-openui` で `npm install @humation/react @humation/assets-humation-1`
      （`@humation/core` は自動で入る）

### Step 2: アバター dataURL 生成フック新設

- [ ] `poc-web-openui/lib/useSessionAvatar.ts`（新規）を作成
      - `useThreadList((s) => s.selectedThreadId)` で threadId 取得
      - threadId → ソルト付与 + FNV-1a 風ハッシュで seed 文字列生成
        （threadId 未選択時は `crypto.randomUUID()` でフォールバック）
      - `react-dom/server` の `renderToStaticMarkup` で
        `<Avatar assets={humation1} seed={seed} size={128} />` を SVG 文字列化
      - `encodeURIComponent` + `data:image/svg+xml,...` 形式の dataURL を返す
      - `useMemo` で seed/dataURL をキャッシュ（同一 threadId なら再計算しない）

### Step 3: page.tsx で logoUrl に接続

- [ ] `app/page.tsx` で `useSessionAvatar()` を呼び出し、返った dataURL を
      `FullScreen` の `logoUrl` に渡す
- [ ] `showAssistantLogo` は明示的に `true` に設定（デフォルト挙動の確認のため）

### Step 4: 検証

- [ ] `npm run dev` で起動し、以下を確認:
      1. アバターが表示される（ヘッダー + 吹き出し）
      2. 同一スレッド内でアバターが変わらない
      3. 新規スレッド作成/別スレッド選択でアバターが変わる
      4. ページリロード後も同じ threadId なら同じアバター
- [ ] ハルシネーションデバッグログ等への影響がないことを確認
      （UIのみの変更のため影響筋なしのはず）

## 7. 懸念と対策

| 懸念 | 対策 |
|---|---|
| `logoUrl` が `<img>` で描画され dataURL で動くか未確定 | Step 4 で実機確認。動かない場合は `assistantMessage` 内自前描画に切り替え |
| SVG 文字列化のコスト | `useMemo` で threadId ごとに1回のみ計算。size=128 で軽量 |
| SSR での `useThreadList` エラー | `"use client"` 宣言済みのクライアントフック内で使用。`page.tsx` は既に `"use client"` |
| bundle サイズ増 | humation は assets 除き軽量（`sideEffects: false`）。実装後に確認 |
| `renderToStaticMarkup` の SSR での挙動 | クライアントコンポーネント内で呼ぶため問題ない想定。必要なら `useEffect` 内で生成 |

## 8. 影響範囲

- **新規**: `poc-web-openui/lib/useSessionAvatar.ts`
- **変更**: `poc-web-openui/app/page.tsx`（`logoUrl` / `showAssistantLogo` 追加）、
  `poc-web-openui/package.json`（依存追加）
- **既存動作への影響**: なし（UI 表示のみの追加・バックエンド・MCP・エージェント層は無変更）

## 9. スコープ外（Phase 2 以降）

- **エージェント別出し分け**: Router / ES / Connect の各エージェントに異なるアバターを割り当て、
  「今どのエージェントが答えたか」を視覚化
  - 前提: バックエンド（`route.ts`）が「どのエージェントが答えたか」のメタデータを
    フロントに伝える経路の新設が必要（現在は OpenAI 互換 SSE の `content` のみ）
- **`assistantMessage` 内でのメッセージ単位アイコン制御**
- **humation の `selections` / `colors` による個性付け**
  （今は seed のデフォルト randomly-decided パーツに委ねる）

## 10. 他ドキュメントへの反映

- **本 POC10.md**: 実装ステップ・検証結果・残課題の独立記録
- **POC9.md との関係**: POC9 は「エージェント構造の最適化」、POC10 は「UI 体験の向上」。
  依存関係はなく独立して実施可能。Phase 2 で POC9 のエージェント構成と連動する可能性あり
