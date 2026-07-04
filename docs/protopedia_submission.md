# ProtoPedia 投稿用下書き: Tech Event Royale

このドキュメントは、ハッカソン「DevOps × AI Agent Hackathon 2026」に作品 **「Tech Event Royale」** を応募するための ProtoPedia 投稿文面です。

> **投稿時の注意**
>
> - キャッチコピー・システム構成・ストーリーは ProtoPedia の各入力欄へ個別に貼り付けてください
> - 図・見出し画像は [`docs/html/protopedia_submission.md`](./html/protopedia_submission.md) を参照し、ProtoPedia の画像欄へアップロードしてください
> - `(※ …)` のプレースホルダーは投稿前に削除してください

______________________________________________________________________

## 1. 基本情報

### 作品名 (Title)

Tech Event Royale — AI エージェントが指示書 (Skill) を書き換えて自律進化するイベント探索ダッシュボード

### 概要 (Overview)

Tech Event Royale は、大量のITイベント候補の中から、参加者が自分に合うイベントを見つけやすくするための探索ダッシュボードです。イベントデータの可視化に加えて、Ask AI に寄せられた「もっとこう比較したい」という要望を起点に、比較機能や探索体験そのものを継続的に改善していきます。

Gemini Enterprise Agent Platform と A2A による自律的なマルチエージェント設計で**つくり**、Skill生成 → 人間承認 → Cloud Build デプロイの自己改善ループで**まわし**、Cloud Run のスケーラブルな実行基盤で**とどける**——本ハッカソンの3つの軸を意識した設計です。

### キャッチコピー (一言概要)

「もっとこう比べたい」のひと声で、ダッシュボードがあなた好みに育っていく。

### 作品のWebサイトURL (Link)

`https://tech-event-royale.asia-northeast1.run.app/`
*(※ 実際のデプロイ先URLに差し替えてください)*

### 関連リンク (GitHubリポジトリ等)

`https://github.com/Tomatio13/tech-event-royale`
*(※ 実際のリポジトリURLに差し替えてください)*

### カテゴリタグ

- アプリケーション
- データサイエンス / AI / BOT
- ビジュアライズ

### フリータグ

`生成AI`, `AIエージェント`, `Gemini`, `Mastra`, `Elasticsearch`, `DevOps`, `findy_hackathon`, `自己改善`, `A2A`

______________________________________________________________________

## 2. 開発素材 (Developer Materials)

### クラウド

- **Cloud Run** — Webサービスおよびエージェント実行ランタイム
- **Cloud Build** — CI/CD（GitHub Webhook 経由のビルド・テスト・デプロイ）
- **Cloud Scheduler** — 10分ごとのイベントデータ取得トリガー
- **Secret Manager** — APIキー・GitHubトークン等の機密情報管理

### ツール

- **Next.js (React)** — フロントエンド構築
- **OpenUI** — Generative UI ライブラリ。Chat 画面でテーブル・グラフ・地図などを LLM が動的に描画
- **Mastra** — TypeScript 製エージェントフレームワーク（自律エージェントと承認ワークフローの分離）
- **Elasticsearch** — イベント履歴・変更ログの蓄積と BM25 キーワード検索（公式 Elasticsearch MCP Server 経由）
- **Docker** — 各プロセスのコンテナ化とローカル・クラウド共通環境の担保

### API

- **Gemini Enterprise Agent Platform（旧 Vertex AI）** — `gemini-3.5-flash` / `gemini-3.1-flash-lite` を統一 SDK `@google/genai`（`GOOGLE_GENAI_USE_ENTERPRISE=true`）で呼び出すエージェント推論基盤
- **connpass API v2** — イベントデータおよび参加申込者数・参加枠の取得
- **GitHub API** — 実装担当エージェントによるプルリクエスト自動生成

### その他（プロトコル等）

- **Agent-to-Agent (A2A) プロトコル** — Google 主導のエージェント間通信オープン標準
- **Model Context Protocol (MCP)** — 外部データ・ツール接続規格（Elasticsearch MCP、connpass MCP 等）
- **Chrome Prompt API (Gemini Nano)** — ブラウザ内オンデバイス要約・Ask AI 補助

______________________________________________________________________

## 3. システム構成 (System Architecture)

> ※ システム構成画像は [`docs/html/svg/`](./html/svg/) 配下の SVG を ProtoPedia へアップロードしてください。

Next.js の Web UI と Mastra Agent Runtime を分離し、A2A / MCP / Cloud Run / Cloud Build で Ask AI 要望から探索体験を安全に改善する構成です。**Google Cloud アプリケーション実行プロダクトは Cloud Run、AI 技術は Gemini Enterprise Agent Platform（旧 Vertex AI）** を中核に据えています。

### なぜ「AI エージェント」である必要があるのか

Ask AI に届く要望は「初心者向けと実践向けを比較したい」のような曖昧な自然言語です。これを処理するには、(1) 要望の意図を解釈してタスクに分解する、(2) 既存の Elasticsearch スキーマや過去の変更ログを踏まえて実行可能な仕様に落とす、(3) コード変更のリスクを判断し `SKILL.md` という安全な変更範囲に絞り込む、という3段階の自律判断が必要です。これは固定のif分岐では対応できず、文脈に応じた都度の意思決定が要るため、**オーケストレータ → 分析/収集エージェントという役割分担と、A2A による委任**を採用しています。単なる自動化スクリプトではなく、AI エージェントである必然性はここにあります。

### 3-1. 2層（Tier）構成による役割の分離

本システムは、Next.js で構築された Web UI（1st Tier）と Mastra Agent Runtime（2nd Tier）を完全に分離した疎結合アーキテクチャを採用しています。

- **1st Tier: Web Frontend (Next.js)**
  - `/chat` — **Tech Event Royale Chat**。OpenUI（Generative UI）でイベント比較・ランキング・参加者数の傾向をチャットから動的に描画
  - `/discovery` — イベント発見ダッシュボード + Ask AI
  - `/ops` — 同期状況・Skill 有効化フラグ・ヒートマップ等の監視
  - `/evolution` — 機能拡張ワークフローの進行監視 UI
- **2nd Tier: Mastra Agent Runtime (Gemini 3.5 Flash / Lite)**
  - **オーケストレータ** — 要望の意図分類とサブエージェントへの A2A 委任
  - **分析エージェント** — 過去データ分析、参加者予測・カレンダー衝突検出等の定型スキル実行
  - **収集エージェント** — connpass API からイベント情報を取得・整形

### 3-2. A2A と MCP の疎結合ツール統合

- **A2A による協調**: オーケストレータから分析・収集エージェントへの委任は **A2A プロトコル** で通信。各エージェントの Agent Card を LLM が評価し、適切なエージェントへルーティングします。
- **MCP によるツール連携**: 各エージェントは **Elasticsearch MCP**、**connpass MCP**、**GitHub MCP** 等をツールとしてロードし、データ層や外部 API にアクセスします。

### 3-3. 自己改善パイプライン (Self-Evolution Loop) と安全設計

ユーザーが「初心者向けと実践向けを比較したい」「日程やテーマで自分向きのイベントを絞り込みたい」といった要望を Ask AI に入力すると、以下の DevOps パイプラインが稼働します。

1. **インテント分類と仕様化**: オーケストレータが要望を分析し、実行可能タスクに分解します。
1. **スキル（指示書ファイル）の生成・追加**: ソースコードの直接改変はビルドエラーのリスクがあるため、**修正対象を `SKILL.md` の追加・修正に限定** しています。
1. **Human-in-the-Loop 承認ゲート**: 実装担当エージェントが作成した PR は承認ワークフローで一時停止。管理者が `/evolution` で内容を確認し、**手動マージ後に自動デプロイが再開** されます。
1. **自動デプロイと配信履歴の記録**: マージ後、Cloud Build がビルド・テストを経て Cloud Run へデプロイ。変更内容は Elasticsearch の `change_log` インデックスに記録され、`/ops` 画面で配信履歴として監査できます。

______________________________________________________________________

## 4. ストーリー (Story)

### 4-1. 初めての GCP デプロイ — Google 公式 Agent Skills との協調

実は、私は今回が初めての GCP（Google Cloud）利用でした。Cloud Run や Cloud Build といった環境を前に手探り状態でしたが、その挑戦を支えてくれたのが Google 社が公開している「GCP 関連 Agent Skills（google/skills）」でした。

AI エージェントにこの Skills をロードさせ、対話しながら環境構築を進めることで、初心者の私でも自動デプロイパイプラインの構築に成功しました。AI エージェントはアプリを進化させるだけでなく、開発者の不慣れな挑戦を支える相棒になり得ることを実感した開発プロセスでした。

### 4-2. なぜ「ITイベント」をテーマにしたのか

ハッカソン期間中も、CEDEC やデベロッパーズサミット、そしてこの「DevOps × AI Agent ハッカソン」のピッチなど、多くの魅力的な IT イベントが開催されています。私が「ITイベントの観測」をテーマに選んだのは、単なる集計ツールを作りたかったからではありません。

IT イベントは、**「人」のスキルや知識が惜しみなく共有される場所** です。Findy 様や connpass 様など、素晴らしいコミュニティを提供してくれているプラットフォームに対して、心からのリスペクトがあります。

一方で、参加者の立場から見ると、魅力的なイベントが多いほど「自分に本当に合う1件」を見つけるのが難しくなります。比較したい軸は人によって違います。

- 日程 / テーマ / 難易度 / 登壇内容 / コミュニティの空気感
- 「もっとこう比較したい」という声を Ask AI に載せ、その要望から探索体験自体を進化させる

イベントの人気度を観測するだけでなく、**参加者の比較ニーズに応え続けるダッシュボード** を作りたいと考えました。この熱気あるデータを AI エージェントの力でより価値ある形で可視化し、技術コミュニティをさらに盛り上げたいという思いからスタートしました。

### 4-3. 実運用を見据えた非機能要件（コスト・拡張性・運用保守性）

一見一般的な Web ダッシュボードに見えるシステムの内部で、AI エージェントを中心に据えつつ、コスト・拡張性・運用保守性をクリアする設計を目指しました。

#### ① コスト — オンデバイス LLM × 適材適所ルーティング × ゼロスケール

- **ブラウザ内 LLM**: ユーザー向け要約・Ask AI は **Chrome Prompt API (Gemini Nano)** でオンデバイス処理。サーバー側の API コールとトークン消費を抑えつつ、低レイテンシな応答を実現しました。
- **Gemini の適材適所ルーティング**: 軽い会話は `Gemini 3.1 Flash-Lite`、データ分析や API 連携は `Gemini 3.5 Flash` と、オーケストレータが用途に応じて切り替えます。
- **Cloud Run ゼロスケール × オートスケール**: エージェント実行基盤を Cloud Run に配置し、`min instances=0` でアイドル時の実行コストを抑えつつ、アクセス増加時は自動でスケールアウトするため、追加のインフラ構築なしにスケーラブルな環境でユーザーへ届けられます。

#### ② 拡張性 — 標準プロトコル（A2A × MCP × OpenUI Lang）による疎結合

- **A2A**: 新エージェントは Agent Card を公開するだけで、オーケストレータが自動検知して作業を割り振ります。既存コードの変更は不要です。
- **MCP**: Elasticsearch や connpass に加え、Slack や Notion 等も MCP サーバーを追加するだけで接続できます。エージェント側ロジックの変更は最小限です。
- **OpenUI Lang**: `/chat` の描画は独自フォーマットではなく **OpenUI**（thesysdev 提唱の「Generative UI の標準」）に統一しています。コンポーネントライブラリを増やすだけで LLM が生成できる UI の種類を増やせ、JSON Spec 比で最大67%のトークン削減効果もあります。

#### ③ 運用・保守性 — Agent Skills による隔離と人間レビュー

- **コード安全性の隔離**: AI による自律拡張の範囲を **`Agent Skills`（`SKILL.md` 等）のみに限定**。本体ロジックは無傷のまま、エージェント機能だけを安全に拡張できます。
- **Human-in-the-Loop**: Skills の追加・変更は承認ワークフローで一時停止。`/evolution` または GitHub で人間がレビュー・マージするまで本番適用されず、意図しない本番反映をプロセス上で防止します。

### 4-4. 技術的挑戦 — Elasticsearch でエージェントに「正しい記憶」を渡す

ユーザーが「参加者数の推移は？」「過去のイベントと比べてどうか？」と尋ねた際、AI がうろ覚えで答えてしまっては実用になりません。

公式 **Elasticsearch MCP Server** を経由して `events` / `participant_history` インデックスを BM25 キーワード検索し、分析エージェントが過去実績データをミリ秒単位で取得した上で `predict-attendance` / `detect-conflict` の Skill（Python 計算）に渡します。LLM の推測ではなく検索結果と計算結果に基づいて答えるため、ハルシネーションの少ない回答を可能にしました。

*(※ kNN ベクトル検索とのハイブリッド化は設計時に検討した拡張案で、現時点の実装は BM25 のみです。)*

### 4-5. 今後の課題・展望

ここまで書いたのは、コア体験（探索 → Ask AI 要望 → Skill 生成 → 人間承認 → デプロイ）の一巡を実証できた範囲の話です。中でも次の3点は、実用に向けて優先度が高いと思っているものです。

- Skill の構造化選択 UX: 検証済みの Skill（`predict-attendance` / `detect-conflict`）は API 経由で呼べることまでは確認できましたが、画面上で「有効な Skill を選んで実行する」UI と ON/OFF の連動はまだ作れていません。
- 可観測性: Billing Budget のコストアラート以外、ログやトレースをちゃんと追える仕組みがまだありません。障害が起きたときに「どのエージェントのどの処理で失敗したか」を探すのに時間がかかりそうです。Cloud Logging や Cloud Trace、Cloud Monitoring のアラートを組み合わせれば実現できそうだなと思っています。
- `/requests`（要望バックログ画面）: Ask AI に寄せられた要望をチケット化し、似た要望の重複を検知して1つのタスクへ束ねられたら、要望が増えても PR レビュー負荷が増えにくくなりそうです。反映後にその比較軸がどれだけ使われたか（投資対効果）も見られると、次の優先度判断にも使えると思います。

ここに書いたのは、今の自分から見て「こういう案があったらいいよね」という構想止まりの話で、まだ何も実装はできていません。次に手を動かすときの備忘として残しておきます。

### 4-6. さいごに

「Tech Event Royale」は、AI エージェントが指示書を書き換え、ダッシュボードが自律進化していく体験ができる作品です。

裏側では「AI を本番運用で安全に動かし、ユーザー要望から比較体験を改善し続ける DevOps の仕組み」を詰め込んでいます。GCP 初心者だった私が AI と協調して作り上げられたように、参加者の「もっとこう比較したい」という声を受けてダッシュボードが少しずつ成長していく体験を、ぜひお試しください。

本ハッカソンの3つの動詞になぞらえるなら、Gemini Enterprise Agent Platform と A2A による自律的なマルチエージェント設計で**つくり**、Skill 生成 → Human-in-the-Loop 承認 → Cloud Build デプロイの自己改善ループで**まわし**、Cloud Run のスケーラブルな実行基盤で**とどける**——そんな一気通貫の体験を目指しました。

### 4-7. OSS・コミュニティへの謝辞

本システムは、多くの OSS およびコミュニティの成果物の上に成り立っています。深く感謝申し上げます。

- **Google GCP Agent Skills** ([github.com/google/skills](https://github.com/google/skills)): GCP 初挑戦での Cloud Run デプロイとパイプライン構築を支えてくれた OSS。
- **connpass MCP Server** ([github.com/kajidog/connpass-mcp-server](https://github.com/kajidog/connpass-mcp-server)): connpass API データをエージェントが扱える形で橋渡ししてくれた MCP サーバー。
- **Elasticsearch MCP Server** ([github.com/elastic/mcp-server-elasticsearch](https://github.com/elastic/mcp-server-elasticsearch)): イベント時系列データと UI コンポーネント履歴の RAG 検索を支える MCP ツール。
- **Mastra** ([github.com/mastra-ai/mastra](https://github.com/mastra-ai/mastra)): 自律型エージェントと一時停止可能なワークフロー（承認ゲート）の構築基盤。
- **OpenUI** ([github.com/thesysdev/openui](https://github.com/thesysdev/openui) / @thesysdev 社): Generative UI の標準仕様「OpenUI Lang」と React ランタイムを提供してくれた OSS。`/chat` 画面のテーブル・グラフ・地図描画は、すべてこの基盤の上に成り立っています。
- **MCP** (@Anthropic 社): エージェントと外部データ・ツールを標準規格で接続するプロトコル。
- **A2A プロトコル** (@Google 社): サブエージェント間の能力公開と自律協調のためのオープン標準。
- **Next.js (React)** / **Elasticsearch**: UX と検索基盤を支える Web 技術。
