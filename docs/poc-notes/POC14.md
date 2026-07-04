# PoC 第14段 — Ask AI の実動化とブラウザ内 LLM / A2A Client 化

> 関連:
> - [POC12 Discovery Dashboard 画面の新設](./POC12.md)
> - [POC13 Elasticsearch 保持の Discovery 基盤と Connpass 運営者視点 GUI](./POC13.md)
> - 対象 UI: `poc-web-openui`
> - 対象画面: `/discovery`

## 1. 目的

POC12 で `Ask AI` は見た目だけ先に置いたが、現状は **未接続の装飾** である。
次の PoC では、これを実際に動かしつつ、
**ブラウザ内でイベント情報を会話できるローカル AI** として成立するかを検証したい。

そのうえで将来は、ブラウザ内 AI を **A2A (Agent-to-Agent) Client** としても振る舞わせ、
必要な作業だけをサーバ側 A2A サーバへ委譲できる形に伸ばしたい。

## 2. 結論

- PoC14 は **`Ask AI` の実動化** を主目的にする
- 最初の対象画面は **`/discovery` 右カラムの Ask AI**
- 会話対象データは **ブラウザに表示中のイベント一覧**
- 推論の第一候補は **ブラウザ内ローカル推論**
- ただし実装は `Gemma 4 1bit 固定実装` ではなく、
  **モデル差し替え可能な provider 抽象** で作る
- 将来の A2A 委譲を見据えて、
  `local browser` / `server A2A` の 2 モードを最初から設計に入れる

## 3. この PoC で解決したいこと

1. `Ask AI` が実際に使えること
2. サーバに送らず、ブラウザだけでイベント一覧を会話対象にできること
3. connpass 検索 UI と AI 補助が自然につながること
4. 将来の A2A 委譲に備えた I/F を今のうちに固定すること
5. `/discovery` の価値を `検索 + 要約 + 次アクション` まで広げること

## 4. なぜ POC13 より先にやるか

- ハッカソンの見栄えとして、`Ask AI` が死んでいる状態は弱い
- Discovery 画面はすでに目を引くので、次は **会話の実演** を足したい
- ES 保持は重要だが、審査デモの瞬発力では
  **「この画面の中のデータをその場で説明できる」** 方が優先度が高い

## 5. スコープ

### 5.1 In Scope

- `/discovery` の `Ask AI` を実働 UI にする
- 表示中イベントを会話コンテキストとして AI に渡す
- ブラウザ内ローカル推論の PoC を作る
- 会話履歴を右カラム内で保持する
- 「次に見るべきイベント」「なぜ伸びているか」を答えられるようにする
- 将来の A2A 委譲用 I/F を定義する

### 5.2 Out of Scope

- POC13 の ES 同期ジョブ本実装
- organizer 視点 GUI の実装
- 本番品質の認証付き A2A 基盤
- モバイルでの重いモデル常用最適化
- いきなり Gemma 4 1bit のみで成立させることへの固執

## 6. ユーザー体験

### 6.1 期待する操作

1. ユーザーが `/discovery` で検索・絞り込みを行う
2. 右カラム `Ask AI` に質問を入力する
3. AI は **現在表示中のイベントだけ** を前提に答える
4. 必要なら「次に見る候補」「比較理由」「絞り込み提案」を返す
5. 応答は **その場の 1 ターンで完結** し、後追い更新を前提にしない

### 6.2 最初に対応したい質問例

- `今の検索結果で、いちばん注目すべきイベントは？`
- `東京開催だけに絞るなら、どれを見るべき？`
- `更新が新しいイベントを3件に要約して`
- `Google 系と Findy 系の違いを説明して`
- `この結果から次に追加すべき検索語は？`

## 7. 技術方針

### 7.1 会話対象データ

- サーバ再取得結果ではなく、**画面に表示中の `viewModel.results`** を使う
- これにより:
  - フィルタ済み結果と AI 応答がズレない
  - 追加 API がなくてもまず成立する
  - ユーザーが「この画面について聞いている」感が強い

### 7.2 推論 Provider 抽象

`Ask AI` の実装は、最初から provider 切替可能にする。

#### 想定 provider

1. `browserLocal`
   - WebGPU / ブラウザ内ランタイム
   - 表示中イベントをそのままローカル推論

2. `serverA2A`
   - A2A Server に問い合わせ
   - ブラウザは client として振る舞う

### 7.3 モデル戦略

- **目標**:
  - `Gemma 4 1bit` 系をブラウザ内で動かせるか検証する
- **実装原則**:
  - UI / state / provider I/F はモデル非依存にする
- **PoC 成功条件**:
  - まずは `ブラウザ内推論で Discovery の表示結果を会話できる` こと
- **フォールバック条件**:
  - `Gemma 4 1bit` の browser artifact、初回ロード時間、GPU 要件が厳しい場合は、
    browser 対応の軽量モデルで先に配線を完成させる

## 8. アーキテクチャ案

### 8.1 画面内フロー

1. `DiscoveryShell` が現在の検索結果を保持
2. `DiscoverySidebar` 内に `Ask AI` の会話 UI を追加
3. ユーザー入力時に `displayed events -> compact context` を生成
4. provider に `messages + eventContext` を渡す
5. 応答を右カラムに表示

### 8.2 コンテキスト生成

AI にそのまま全文を渡さず、イベントごとに圧縮する。

#### 1イベントあたりの候補項目

- `title`
- `url`
- `organizer`
- `place`
- `area`
- `startDate`
- `accepted`
- `capacity`
- `updatedAt`
- `tags`
- `summary`

#### 圧縮ルール

- 最大イベント件数を決める
- 長い `summary` は先頭だけ使う
- 並び順、検索語、フィルタ状態も一緒に渡す

## 9. UI 方針

### 9.1 Ask AI の右カラムを次の構成にする

- 状態ヘッダ
  - `Local AI`
  - `A2A Ready`
  - `Fallback`
- 会話履歴
- 入力欄
- 例文チップ
- 実行状態
  - `model loading`
  - `warming up`
  - `answering`

### 9.2 最初に必要な表示

- 現在の provider
- 利用中モデル名
- ローカル推論かサーバ委譲か
- 対象イベント件数
- エラー時の理由

## 10. A2A Client 化の見取り図

### 10.1 ローカルだけで完結する質問

- 画面内イベントの要約
- 比較
- 次候補提案
- 検索語提案

### 10.2 将来 A2A に委譲したい質問

- `過去3か月で似たイベントの伸びは？`
- `この主催者の過去イベントと比較して`
- `外部情報を加味して分析して`
- `推薦理由を別エージェントに説明させて`

### 10.3 委譲判定の考え方

- 表示中イベントだけで答えられるか
- サーバ側の履歴データが必要か
- Web 検索や外部 API が必要か
- ローカルモデルの文脈長を超えるか

## 11. 実装ファイル案

```text
poc-web-openui/
  app/
    discovery/
      page.tsx
  components/
    discovery/
      DiscoverySidebar.tsx          # Ask AI 実動化
      DiscoveryAskPanel.tsx         # 新規
      DiscoveryAskMessageList.tsx   # 新規
      DiscoveryAskComposer.tsx      # 新規
  lib/
    discovery/
      ask/
        types.ts                    # 新規
        prompts.ts                  # 新規
        context.ts                  # 新規
        store.ts                    # 新規
        providers/
          browserLocal.ts           # 新規
          serverA2A.ts              # 新規
```

必要に応じて:

- `app/api/discovery-ask/route.ts`
  - A2A 中継や feature flag 用

## 12. フェーズ分割

### Phase 14A: Ask AI の実動化

- 右カラムに会話 UI を追加
- 表示中イベントをコンテキスト化
- ダミー応答ではなく実際に推論する

### Phase 14B: ブラウザ内ローカル推論

- browser local provider を追加
- モデルロード状態を UI 表示
- 初回ロードと再利用の体感を確認

### Phase 14C: A2A Client の入口

- provider 切替 I/F を固定
- `serverA2A` の stub を追加
- 将来の委譲条件をコードに置く

## 13. TODO

> 進行管理用。実施時に `[x]` へ更新する。

### Step 1: Ask AI の UI 実体化

- [x] `DiscoverySidebar` から静的ダミー文言を外す
- [x] `DiscoveryAskPanel` を追加する
- [x] 会話履歴と入力欄を追加する
- [x] 検索結果件数を表示する

### Step 2: コンテキスト生成

- [x] `viewModel.results` から AI 用コンテキストを作る
- [x] 長文要約の切り詰めルールを実装する
- [x] 検索語、フィルタ、並び順も一緒に渡す

### Step 3: provider 抽象

- [x] `AskProvider` interface を定義する
- [x] `browserLocal` provider を追加する
- [x] `serverA2A` provider の型だけ先に定義する
- [x] provider 切替 state を用意する

### Step 4: ブラウザ内モデル実験

- [x] 対応ランタイム候補を 1 つに絞る
- [ ] Discovery 画面でロード時間を計測する
- [x] 初回ロード中の UX を用意する
- [x] 失敗時フォールバックを入れる

### Step 5: デモ品質調整

- [x] 例文チップを追加する
- [x] `次に見る候補` の回答フォーマットを整える
- [x] タイトル URL を活かした回答を出せるようにする
- [ ] 右カラム単体でもデモできる見た目に整える

### Step 6: LOCAL / A2A の役割分離

- [x] `serverA2A` の送信 payload を固定する
- [x] `serverA2A` を実 API / route に接続する
- [x] `A2A に回す質問` の条件をコード化する
- [x] `LOCAL` と `A2A` の回答差を比較できるようにする

## 14. リスク

### 14.1 モデルサイズ

- `Gemma 4 1bit` がブラウザ内でそのまま軽快に動くとは限らない
- 初回ロードが長いとデモ体験を壊す

### 14.2 ブラウザ依存

- WebGPU 利用可否が環境に依存する
- GPU メモリ不足時の代替経路が必要

### 14.3 コンテキスト量

- 検索結果件数が多いと、全件をそのまま渡せない
- 圧縮戦略を最初から入れる必要がある

### 14.4 PoC13 との接続

- 将来 ES ベースに変わっても、
  `Ask AI が参照するのは現在表示結果` という原則は維持したい

## 15. 成功条件

- `/discovery` の `Ask AI` が実際に応答する
- 応答内容が **現在表示中イベント** と整合する
- `次に見るべき候補` を自然に返せる
- browser local / server A2A の将来拡張が壊れない構造になっている

## 16. 次アクション

- まずは `Phase 14A` を実装する
- その時点では `Gemma 4 1bit 固定` ではなく、**provider 抽象 + 右カラム会話 UI** を先に完成させる
- そのうえで `browserLocal` の実ランタイムを差し込み、
  実機で `初回ロード時間` と `応答品質` を測る

## 17. 2026-06-25 時点の実装反映

POC14 の骨格は、すでに `/discovery` に着地している。
現時点の `browserLocal` は **Chrome Built-in AI Prompt API が使える環境では
ブラウザ内 LLM (Large Language Model) を呼び出し**、
非対応環境では表示中イベントを使ったルールベース解析へフォールバックする。

### 17.1 反映済み

- `DiscoverySidebar` から `DiscoveryAskPanel` を呼び出し、
  右カラムの `Ask AI` を実働化した
- provider 切替 UI を追加し、
  `browserLocal` / `serverA2A` を切り替えられる
- `viewModel.results` をそのまま会話対象に渡し、
  画面に見えているイベントだけを説明対象にした
- 会話履歴、入力欄、例文チップ、ローディング表示を追加した
- assistant 回答を Markdown 描画に切り替え、
  `**強調**` をそのまま読ませず見やすくした
- 引用リンクを返せるようにし、
  回答から元イベントへ戻れるようにした
- `browserLocal` に `loading-model` / `warming-up` / `fallback-active` を持つ
  runtime snapshot を追加した
- `runtimeLocalAnswer()` と `fallbackLocalAnswer()` を分離し、
  実モデル backend を差し込む入口を確保した
- 実ランタイム候補は **Chrome Built-in AI Prompt API** を第一候補に固定し、
  利用可能環境ではブラウザ内セッション生成と回答取得まで進むようにした
- Prompt API の生回答をそのまま出さず、
  `結論` / `根拠` / `次の検索語候補` の形に整形する層を追加した
- `serverA2A` 用に `/api/discovery-ask` を追加し、
  表示中イベントを含む payload をサーバ側 route へ送る形にした
- `serverA2A` route 側でも表示中イベントを使って、
  要約 / 比較 / 検索語提案を返せるようにした
- `browserLocal` 選択中でも、
  過去比較 / 外部補強 / 主催者履歴比較 / 表示件数過多の質問は
  `serverA2A` に自動委譲する条件を追加した
- 同じ質問を `LOCAL` と `A2A` に同時送信し、
  回答差分を右カラム内で並べて見比べる UI を追加した
- `poc-planner` に Discovery Ask 専用の plain-text agent を追加し、
  `serverA2A` はその agent を通して実際の A2A 経路へ委譲するようにした
- `/api/discovery-events` を追加し、
  `CONNPASS_API_KEY` がある場合は connpass API v2 を取得し、
  ない場合はモックへフォールバックするようにした

### 17.2 まだ未達

- WebGPU / ONNX / WebLLM などを使った **代替ローカル runtime** は未接続
- `serverA2A` は `poc-planner` の Discovery Ask agent まで接続済みだが、
  実運用向けの評価・監視・再試行設計は未整備
- モデルロード計測、失敗時リトライ、能力差評価は未着手
- Prompt API 非対応ブラウザでは fallback のまま

## 18. 実装との対応表

┌──────────────┬────────────────────────┬────────┐
│ 項目         │ 実体                   │ 状態   │
├──────────────┼────────────────────────┼────────┤
│ Ask AI 本体  │ `DiscoveryAskPanel`    │ 実装済 │
│ provider 抽象│ `ask/types.ts`         │ 実装済 │
│ local 解析   │ `browserLocal.ts`      │ 実装済 │
│ A2A route    │ `serverA2A.ts`         │ 実装済 │
│ A2A API      │ `discovery-ask`        │ 実装済 │
│ A2A agent    │ `poc-planner`          │ 実装済 │
│ 結果取得 API │ `discovery-events`     │ 実装済 │
│ Prompt API   │ Chrome Built-in AI     │ 実装済 │
│ 代替 runtime │ WebGPU/WebLLM 接続     │ 未実装 │
│ ロード計測   │ perf 計測              │ 未実装 │
└──────────────┴────────────────────────┴────────┘

## 19. 現在のアーキテクチャ

### 19.1 UI フロー

1. `DiscoveryShell` が `/api/discovery-events` からイベント一覧を取得する
2. `buildDiscoveryViewModel` が検索語、フィルタ、並び順で表示結果を作る
3. `DiscoverySidebar` が **表示後の `results`** を `Ask AI` に渡す
4. `DiscoveryAskPanel` が provider を選び、質問と context を `answer()` に渡す
5. provider がテキスト回答と citation を返し、右カラムへ描画する

### 19.2 local provider の実態

- `browserLocal` はまず Prompt API 利用可否を判定し、
  使える場合は表示中イベントの圧縮コンテキストを渡してブラウザ内推論する
- Prompt API が使えない場合は、
  `更新`, `満員`, `比較`, `検索語提案` などの質問タイプで分岐する fallback に戻る
- fallback 応答は `accepted`, `capacity`, `delta30m`, `updatedAtSortKey` を使って構成する
- つまり今は **Prompt API 対応 Chrome では実モデル経路があり**、
  それ以外では **会話 UI + ルールベース fallback** で成立している

### 19.3 serverA2A provider の実態

- `serverA2A` はブラウザから `/api/discovery-ask` へ
  `prompt + DiscoveryAskContext` を POST する
- route 側は、まず `poc-planner` の `discovery-ask` agent を呼び、
  A2A で実エージェントへ委譲させる
- `browserLocal` 選択中でも、
  過去推移 / 外部情報 / 主催者履歴 / 大量件数の質問は
  `serverA2A` へ自動で切り替える
- `poc-planner` 側で失敗した場合だけ、
  route 内の fallback responder に戻す

## 20. Phase 14D の具体化

### 20.1 目的

- `browserLocal` をルールベースから **実モデル backend** に置き換える
- ただし UI と provider I/F はそのまま維持する

### 20.2 最初の実装方針

1. `browserLocal.ts` の `answer()` 内部を 2 層化する
2. 既存の rule-based responder を `fallbackLocalAnswer()` として残す
3. 新規に `runtimeLocalAnswer()` を追加し、
   モデルロード成功時だけそちらを使う
4. モデルロード失敗時は自動で fallback へ戻す

### 20.3 先に固定したい state

- `idle`
- `loading-model`
- `warming-up`
- `ready`
- `fallback-active`
- `error`

この state は UI 表示文言にも、そのまま使う。

## 21. 実ランタイム候補の選び方

### 21.1 選定基準

- Next.js client component から扱いやすいこと
- ブラウザ内実行ができること
- モデル配布方法が明確であること
- 初回ロード失敗時に fallback できること
- ハッカソン用デモ PC で再現しやすいこと

### 21.2 比較観点

┌────────────┬──────────────┬──────────────┬────────────┐
│ 候補       │ 長所         │ 懸念         │ 優先度     │
├────────────┼──────────────┼──────────────┼────────────┤
│ WebLLM     │ LLM 向き     │ 初回が重い   │ 高         │
│ ONNX Web   │ 選択肢が多い │ 配線が長い   │ 中         │
│ Transformers│ 実験しやすい│ 体積に注意   │ 中         │
└────────────┴──────────────┴──────────────┴────────────┘

- PoC14 では、**最短で 1 つに絞って接続すること** を優先する
- `Gemma 4 1bit` は最終目標候補だが、
  最初の接続成功条件として固定しない

## 22. A2A Client 化の実装入口

### 22.1 `serverA2A` が受け取るべき payload

- `prompt`
- `context.query`
- `context.activeFilters`
- `context.sort`
- `context.events`
- `context.source`

### 22.2 委譲条件の最初のルール

- 過去推移や履歴比較が必要
- 外部情報の補強が必要
- 表示件数が多く local context を圧迫する
- ローカルモデルで答えが不安定

### 22.3 今の stub の意味

- UI 側から見た契約を先に固定する
- provider 差し替えでコンポーネントを壊さない
- 将来 `app/api/discovery-ask/route.ts` を足しても、
  `DiscoveryAskPanel` の責務を増やしすぎない

## 23. 次に着手する順序

1. `browserLocal` の state を `loading-model` まで持てるようにする
2. 実ランタイム候補を 1 つに固定する
3. `runtimeLocalAnswer()` と `fallbackLocalAnswer()` の二段構えにする
4. 初回ロード時間と 2 回目以降の体感を記録する
5. その後で `LOCAL` と `A2A` の回答差を見ながら委譲条件を調整する

## 24. PoC14 の成功条件を更新

- 現行の成功条件に加え、
  **rule-based fallback 付きで実モデル接続の土台があること**
- `Ask AI` が壊れずに、
  `local` / `A2A` の役割差を UI 上で説明できること
- 実モデルが失敗しても、
  Discovery デモ全体は継続できること
