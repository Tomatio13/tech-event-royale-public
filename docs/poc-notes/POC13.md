# PoC 第13段 — Elasticsearch 保持の Discovery 基盤と Connpass 運営者視点 GUI

> 関連:
> - [architecture.md](./architecture.md)
> - [hackathon_analysis.md](./hackathon_analysis.md)
> - [POC12 Discovery Dashboard 画面の新設](./POC12.md)
> - 対象 UI: `poc-web-openui`
> - 対象データ基盤: `Elasticsearch`, `poc/scripts`, `poc-app`

## 1. 目的

POC12 で `/discovery` の探索 UI は成立したが、現在のデータ取得は
**`poc-web-openui` サーバプロセス内メモリ** に依存している。

この方式には次の弱点がある:

- 新規プロセス起動直後はキャッシュが空
- 再起動で保持が消える
- 複数インスタンスで共有されない
- ハッカソンの `DevOps` / `Observability` の訴求が弱い

本 PoC では、Discovery 用データを **Elasticsearch (ES)** に保持し、
閲覧者向けの `Discovery Dashboard` に加えて、
**Connpass 運営者・分析者視点の GUI** を別画面で追加する。

## 2. 結論

- connpass の今月・来月イベント一覧を **30分ごとに ES へ同期**
- `/discovery` は connpass 直叩きではなく **ES から即時表示**
- 新規に **運営者視点の分析画面** を追加
- その画面では
  - キーワード別人気イベント
  - 時系列の伸び
  - 検索キーワード保存
  - 運営目線の比較

  を扱えるようにする

## 3. なぜ ES 保持が必要か

### 3.1 体感速度

- 初回閲覧で connpass API の全件ページングを待たせたくない
- GUI は常に **すぐに一覧が見える** 状態にしたい

### 3.2 DevOps との接続

- データ取得ジョブ
- 検索 UI
- 可視化
- 保存済みキーワードの運用
- 更新時刻と同期状態の表示

が入ると、単なる検索ページではなく
**運用されるイベント観測基盤** に近づく

### 3.3 AI の絡めどころ

- 人気上昇イベントの要約
- キーワード別の特徴抽出
- 保存済みキーワードの改善提案
- 過去傾向からの「次に伸びそう」推薦

## 4. 想定ユーザを分ける

### 4.1 閲覧者視点

- 今やっている /discovery
- イベントを見つけたい
- 地域、タグ、開催月、主催で探したい

### 4.2 Connpass 運営者・分析者視点

- どのキーワードでイベントが伸びるか見たい
- どの開催地が強いか見たい
- 時系列での伸びを見たい
- 保存した検索条件を継続監視したい

## 5. 新規画面のコンセプト

### 一言

**イベントを探す画面と、イベントを育てる画面を分ける**

### 5.1 `/discovery`

- 閲覧者向け
- 一覧検索
- マップ
- AI 補助

### 5.2 `/insights` または `/ops`

- 運営者向け
- 保存キーワード
- キーワード別ランキング
- 時系列比較
- AI 分析コメント

## 6. ES 側の設計

### 6.1 追加インデックス案

1. `discovery_events_snapshot`
   - 現在の表示用イベント一覧
   - connpass の今月・来月全件を正規化して保持

2. `discovery_keyword_runs`
   - 保存キーワード単位の集計スナップショット
   - 例: `AI`, `DevOps`, `Google Cloud`, `神奈川`

3. `discovery_sync_log`
   - 同期時刻
   - 成功 / 失敗
   - 件数
   - 所要時間

### 6.2 `discovery_events_snapshot` の候補フィールド

- `event_id`
- `title`
- `url`
- `catch`
- `description_plain`
- `organizer`
- `place`
- `address`
- `prefecture`
- `area`
- `started_at`
- `updated_at`
- `accepted`
- `waiting`
- `limit`
- `lat`
- `lon`
- `tags_inferred`
- `snapshot_at`

## 7. データ取得フロー

### 7.1 30分ごと同期

1. Scheduler / cron / job 起動
2. connpass API v2 から今月・来月を全件取得
3. 正規化
4. ES へ bulk upsert
5. sync log 記録

### 7.2 GUI 側

- `/discovery`
  - ES だけを見る
- `/insights`
  - ES の集計結果と時系列を読む

## 8. Discovery の変更方針

### 現在

- Next.js route が connpass API を直接叩く
- 30分メモリキャッシュ

### 変更後

- Next.js route は ES を読むだけ
- 初回表示は ES 即応答
- connpass 同期は別ジョブ

### メリット

- 初回表示が速い
- ブラウザリフレッシュに強い
- プロセス再起動でも保持される
- データの鮮度と可用性を分けて考えられる

## 9. Connpass 運営者視点 GUI 案

### 9.1 Saved Keywords

- キーワードを保存
- 例:
  - `AI`
  - `DevOps`
  - `SRE`
  - `Google Cloud`
  - `神奈川`

### 9.2 Keyword Trend

- キーワードごとの件数推移
- 参加者数合計推移
- 平均満員率

### 9.3 Top Events by Keyword

- キーワード別の注目イベント一覧
- 更新の新しい順
- 参加者増の大きい順

### 9.4 Area x Keyword

- 地域別に、どのキーワードが強いか
- 東京 / 神奈川 / 大阪 など

### 9.5 AI Summary

- 「今週の AI 系イベントは、東京より神奈川の伸びが強い」
- 「`Google Cloud` は少数だが満員率が高い」
- 「`SRE` は更新数が少ないが参加者密度が高い」

## 10. AI の役割

### 10.1 閲覧者向け

- 検索結果要約
- 次に見るべきイベント推薦

### 10.2 運営者向け

- 保存キーワードごとの分析コメント
- 伸びた要因の要約
- 次に監視すべきキーワード提案

### 10.3 DevOps 的な見せ方

- 「取得ジョブが回る」
- 「検索条件が保存される」
- 「分析結果が更新される」
- 「AI が運用コメントを出す」

この流れがあると、AI を単なるチャットではなく
**運用支援エージェント** として見せやすい

## 11. ルーティング案

- `/discovery`
  - 閲覧者向け
- `/insights`
  - 分析者 / 運営者向け
- `/evolution`
  - 自己改善フロー

## 12. 実装ステップ

### Step 1: ES スキーマ追加

- [ ] `discovery_events_snapshot` の mapping を決める
- [ ] `discovery_sync_log` の mapping を決める

### Step 2: 同期ジョブ追加

- [ ] 今月・来月の全件取得 job を作る
- [ ] 30分周期で実行できるようにする
- [ ] 成功 / 失敗ログを ES に残す

### Step 3: `/discovery` を ES 読みへ変更

- [ ] `poc-web-openui/app/api/discovery-events/route.ts` を ES 読みに差し替える
- [ ] connpass 直叩きを外す
- [ ] `fetchedAt` と同期状態を返す

### Step 4: `/insights` 画面のモック作成

- [ ] 新規 route を追加
- [ ] Saved Keywords 一覧
- [ ] キーワード別ランキング
- [ ] エリア別比較カード

### Step 5: AI 分析導線

- [ ] `/insights` のデータを元に AI 要約を出す
- [ ] キーワード別のコメント欄を作る

## 13. 受け入れ条件

- [ ] `/discovery` の初回表示が ES 読みで即時表示される
- [ ] 再起動しても discovery データが残る
- [ ] 今月・来月イベントを全件保持できる
- [ ] `/insights` で運営者視点の分析が見える
- [ ] AI が単なる検索補助でなく運用コメントを返せる

## 14. リスク

- connpass API 全件取得の時間
  - 対策: 30分ジョブ化、UI と分離

- ES の index 設計が曖昧
  - 対策: snapshot と log を最小構成で始める

- 運営者 GUI が広がりすぎる
  - 対策: まずは saved keywords + trend + top events に絞る

## 15. 次アクション

- [ ] 本 `POC13.md` をレビューして、`/insights` という route 名で進めるか決める
- [ ] ES snapshot index の field を確定する
- [ ] connpass 同期 job の実装を始める
