# PoC 第11段 — Planner 応答契約の構造化と未取得失敗の抑止

> 関連:
> - [POC9 オーケストレータ構成への分割](./POC9.md)
> - [POC10 humation によるセッション別アバター導入](./POC10.md)
> - 前段: prompt 改善により `未来だから検索不可` の誤答を抑制

## 1. 目的

POC9 の `Planner -> A2A -> UI` 経路では、最終的に `text` だけが `poc-web-openui`
へ返る。そのため:

- 実データ取得を試みたのか
- どの子エージェントが担当したのか
- 再委譲が必要な途中失敗なのか

を UI 側で判定できない。結果として、`担当外です` `未来なので検索できません`
のような **未取得の失敗文** が、そのまま正常応答として画面に出る余地が残る。

本 PoC は、Planner 応答に **構造化メタ情報** を持たせ、UI 側で最低限の検証と
単発リトライを行えるようにする。

## 2. 結論

- `poc-web-openui/app/api/chat/route.ts` で Planner に **JSON envelope** を要求する
- envelope から `status` `delegatedTo` `dataFetchAttempted` `toolCallsCount` を読む
- `needs_reroute` かつ `dataFetchAttempted=false` なら、UI 層で **1回だけ再要求**
- OpenUI 再生成 (`resolveOpenUiResponse`) は従来どおり **生 OpenUI テキスト** を使う
- 再要求後も `needs_reroute` / `toolCallsCount=0` / 進行中メッセージのままなら、
  その応答は **非終端応答** とみなし、最終 UI には出さない
- 非終端応答をブロックした場合は、ユーザー向けには
  `再度検索してください` / `検索結果を正しく取得できませんでした。もう一度検索してください。`
  の軽い文言だけを返す

## 3. 返却契約

Planner のメイン応答は、OpenUI 生文字列ではなく次の JSON を返す:

```json
{
  "status": "ok",
  "delegatedTo": "connect",
  "dataFetchAttempted": true,
  "toolCallsCount": 1,
  "failureReason": "",
  "ui": "root = Stack([...])"
}
```

### フィールド

- `status`: `ok | needs_reroute | no_data | error`
- `delegatedTo`: `connect | es | router | unknown`
- `dataFetchAttempted`: 子エージェントが実取得を試みたか
- `toolCallsCount`: 実行した Tool 呼び出し数
- `failureReason`: 失敗理由。成功時は空文字でよい
- `ui`: OpenUI Lang 本文

## 4. 期待される改善

1. 未取得失敗を UI 側で検知できる
2. prompt が外しても、`needs_reroute` を見て 1 回だけやり直せる
3. debug log に委譲先と取得有無が残り、切り分けが速くなる

## 5. 実装方針

### Step 1: UI ルートで構造化応答を要求

- `callPlanner()` に structured mode を追加
- structured mode では JSON envelope を要求する追加 system prompt を付与

### Step 2: envelope パーサ追加

- `raw text -> JSON parse`
- 失敗時は従来どおり raw text をそのまま扱う

### Step 3: 単発リトライ

- `status=needs_reroute` かつ `dataFetchAttempted=false` のとき
- `Planner` に「未取得の途中失敗を返さず、取得完了か no_data まで進めること」を再要求
- リトライは 1 回のみ

### Step 4: 非終端応答の遮断

- 再試行後も `needs_reroute` のまま
- または `dataFetchAttempted=false`
- または `toolCallsCount=0` かつ
  `データ取得をリクエスト中` `リアルタイムの情報を確認` などの進行中文言を含む

上記は **未完了の中間応答** と判定し、最終 UI に表示しない。

### Step 5: 観測性

- debug log に `status` `delegatedTo` `dataFetchAttempted` `toolCallsCount` を残す

## 6. 実装済み

### 6.1 `poc-web-openui/app/api/chat/route.ts`

- `PlannerStructuredResponse` を追加
- `callPlanner(..., { structured: true })` を追加
- JSON envelope の抽出・パースを追加
- `needs_reroute` かつ未取得時の **単発リトライ** を追加
- `isNonTerminalPlannerResult()` を追加し、
  中間応答を最終結果として通さないようにした
- 中間応答ブロック時は、詳細な内部事情ではなく
  `再度検索してください` の軽い Callout を返すようにした

### 6.2 `poc-web-openui/lib/debugLogger.ts`

- `planner_retry_triggered` を追加
- `planner_nonterminal_blocked` を追加

### 6.3 動作確認で見えたこと

- `needs_reroute` の検知自体は動いていた
- ただし一部ケースでは、再試行後も
  `dataFetchAttempted=false` / `toolCallsCount=0` のまま
  `データ取得をリクエスト中です` のような進行中文言が返ってきた
- そのため、retry だけでは不十分で、
  **非終端応答を UI 側で明示的に遮断する処理** が必要だった

## 7. スコープ外

- `poc-planner` / `poc-connect` / `poc-app` からネイティブ JSON を返す完全契約化
- Planner 内部の deterministic な再委譲コード化
- A2A レベルの typed response 契約
- 回帰テストの追加

## 8. 次段でやること

- `poc-planner` 側でも同じ envelope 契約を一次ソース化する
- `toolCalls` や `appliedFilters` を子エージェントから明示返却させる
- `2026/7月のイベント` `東京で30件を開始日順` などの回帰テストを追加する
