# PoC 第8段 — ハルシネーション調査と対策（プロンプトインジェクション対策の後編）

> 関連:
> - [architecture.md §10 セキュリティ設計（プロンプトインジェクション対策）](./architecture.md)
> - [POC7 Skills 実効性検証](./POC7.md)
> - 参考記事:
>   - https://blog.flatt.tech/entry/prompt_injection
>   - https://ai-gallery.jp/dai7-kai-prompt-injection-special-summary/

## 1. 目的（なぜやるか）

プロンプトインジェクション対策（architecture.md §10）とは別軸で、**LLM が実在しないイベントを捏造（ハルシネーション）する現象** が観察された。本 PoC はその原因特定と対策をまとめる。

観察されていた事象:
- poc-app（Insight）側で検索結果が多いと、返却時にデータが空（ゼロ件）になることがある
- その際、poc-planner 側でダミーデータを生成して表示してしまう
- 「20件表示」で捏造し、「5件表示」なら正しく表示される、という条件付きの現象
- 「30件・開始日順」で実行すると、**実イベントと嘘イベントが混在** した

## 2. 結論（TL;DR）

真の原因は **2段構え** だった:

1. **第1段（修正済み）**: `route.ts` の ROLE_PROMPT 末尾に
   `データが不明な場合は架空のサンプル値（CEDEC 2026: 3200 等）で構わない`
   という指示があり、**Insight に捏造を明示的に許可** していた。
2. **第2段（本質・未対策）**: connpass-mcp-server が **詳細過多な生JSON を LLM に直接渡す** 構造。件数が増えるとコンテキストを圧迫し、LLM が実イベント＋捏造イベントを混在生成する。

**当初疑っていた「800字スライス + Planner 再生成」は無関係だった**（ログで否定）。

### 比較: 画面（Insight 経由）vs Codex（connpass-skill 直接）

| 観点 | 画面（Insight 経由） | Codex（connpass-skill 直接）|
|---|---|---|
| 件数 | 10件（指定は30件） | 30件（指定通り）|
| 中身 | **実イベント＋嘘イベントが混在** | **すべて実イベント** |
| 具体 | "JAWS-UG AI-DLC", "Bookathon vol.2", "電子工作ワークショップ" 等（実データに不存在） | すべて connpass API 実データ |

差の核心: **connpass-skill は Python コードが JSON を処理し整形済みテキストを返す** vs **connpass-mcp-server は生JSON を LLM に直接渡す**。「LLM に生JSON を渡さない」構造が正しさの源。

## 3. 調査の経緯（仮説と検証）

### 仮説1（ハズレ）: 800字スライス + Planner 再生成

`route.ts` / `openuiPipeline.ts` の `resolveOpenUiResponse` は、Insight の出力が `isLikelyValidOpenUi` で invalid と判定されると、**Planner に `text.slice(0, 800)` した断片を渡して再生成** する。ここで「800字で切られたデータを Planner が補完＝捏造」と推測した。

**検証**: 構造化ログ（`logs/hallucination-debug.jsonl`）を仕込み、各フェーズの text長・valid判定・preview を記録。

**結果**: 全リクエストで `validation.valid=true`。再生成フェーズ（`regen_prompt_built` / `regen_result`）は **1件も出力されず**。つまり再生成パスに入っていない。`OPENUI_REGEN_SLICE=999999` の「効いたように見えた」も錯覚（偶然多く出力しただけ）。

### 仮説2（一部正・修正済み）: サンプル値許可指示

ログの `preview` に `参加者数トップイベント（サンプル）` とあるのを発見。ROLE_PROMPT 末尾の「架空のサンプル値で構わない」が、データ不足時に Insight に捏造を許可していた。

**対策（`7c6cbae`）**: 同指示を禁止に反転。「データが不明・取得件数が足りない場合は架空の値で埋めない。取得できた事実だけを正直に伝える」。

### 仮説3（本質・未対策）: connpass-mcp-server の詳細過多JSON

仮説2の修正後も「実イベント＋嘘イベント混在」が残った。ログの `insight_received.length` が 265〜1102 文字と小さく、**Insight が connpass を1-2回しか呼んでおらず（stepCount=2-3）、かつ勝手に「最新10件」「一部抜粋」に絞って** いた。

connpass API v2 は「イベント詳細」まで取れるため、1イベントのJSONが巨大。`count=30` で取得すると **数KBのJSON が LLM のコンテキストを圧迫** し、LLM が処理しきれず捏造で補完する構造。Codex の connpass-skill は Python コードで JSON を処理するため同問題が起きない。

## 4. 構成（デバッグログ仕込み）

調査用に追加した構造化ログ（JSON Lines）:

- **`poc-web-openui/lib/debugLogger.ts`**（新規）: `logs/hallucination-debug.jsonl` に追記。`request_id` で同一リクエストの複数フェーズを紐付け
- **ログポイント（5フェーズ）**:
  - `insight_received`: Insight が元々どういう形式/サイズで返したか
  - `validation`: `isLikelyValidOpenUi` の結果（false だと再生成パスへ）
  - `regen_prompt_built`: `dropped_chars`（スライスで落ちた文字数）
  - `regen_result`: Planner が何を返したか
  - `final`: ユーザーに返った最終形

ログ出力先は `poc-web-openui/logs/hallucination-debug.jsonl`（Next.js dev は `poc-web-openui/` を cwd にするため）。`logs/` は gitignore 済み・`start.sh` の truncate 対象外（`.log` のみ対象のため `.jsonl` は巻き込まれない）。

## 5. 実装ステップ（実施済み）

| ステップ | コミット | 内容 |
|---|---|---|
| 1 | `6052227` | デバッグログ（debugLogger + ログポイント4箇所 + スライス環境変数化）追加 |
| 2 | `4c21081` | lib 配下の `.ts` 拡張子付き import を削除（next build が落ちる既存バグのついで修正）|
| 3 | `de6baec` | debugLogger が `logs/` 未作成で黙失敗する問題を修正（mkdir 追加）|
| 4 | `7c6cbae` | **ROLE_PROMPT のサンプル値許可指示を禁止に反転（第1段対策）** |

## 6. 検証結果（ログ解析）

`logs/hallucination-debug.jsonl` から読み取れた事実:

- **全リクエスト `validation.valid=true`**: 再生成パスに1度も入っていない → 仮説1否定
- **`insight_received.length` が 265〜1102 文字**: 20-30件分としては小さすぎる → Insight が最初から少数件しか出力していない
- **`preview` に「（サンプル）」「（最新10件）」「（一部抜粋）」**: Insight が捏造・勝手な絞り込みをしている痕跡
- **`stepCount=2-3`**: connpass を1-2回しか呼んでいない

代表例（`c35327bc`）:
```
insight_received: len=1102, valid=true, stepCount=3
  preview: "connpassイベント（最新10件）"  ← ユーザーは30件指定だが10件に絞っている
validation: valid=true
final: len=1102
```

## 7. 残る課題と対策の方向性

### 即効（PoC 内で対応済み）

- **第1段（サンプル値禁止）**: `7c6cbae` で対応。「（サンプル）」表記の捏造は抑止

### 本質（connpass-mcp-server 改修・別作業で裏進行）

- **C**: connpass-mcp-server に **一覧取得専用ツール**（`search_events_summary` 等）を追加。ID/名前/日付/会場/申込数 のみを返す軽量フォーマット。Codex の connpass-skill 設計を参考に、**「LLM に生JSON を渡さない」構造** を実現する

### 本番運用

- **ダミーデータ差し替え**: ハッカソン本番で connpass 実データをそのまま出すのは NG（API レート・実データの変動リスク）。本番時はダミーデータに差し替える前提で設計

### アーキテクチャ改善（中长期）

- **データ→UI 分離（architecture.md の文脈）**: Insight は構造化データ（JSON）のみ返し、JSON→OpenUI Lang 変換は決定論コード（`buildXxxOpenUi`）が担う。これで LLM の捏造余地を構造的に除去できる。`buildDetectConflictOpenUi` が既にこの理想的パターンの実証済み。ただし「ユーザーの自由な質問に合わせて最適な可視化を選ぶ」は LLM にしかできないため、**テンプレート選択方式**（LLM はテンプレート選択＋キャプション、データ流し込みは決定論）が現実解。

## 8. 他ドキュメントへの反映

- **architecture.md §10**: プロンプトインジェクション対策として文書化済み（直接インジェクション・間接インジェクション）
- **本 PoC8.md**: ハルシネーション（データ捏造）側の調査結果・ログ解析・残課題を独立して記録
- **両者の関係**: インジェクション対策は「外部入力が制御チャネルを乗っ取る」防御、ハルシネーション対策は「LLM が存在しないデータを作る」防御。別軸だが、どちらも「LLM に任せすぎない（決定論で担保する部分を増やす）」という共通方針。

## Appendix: デバッグログの運用

`debugLogger.ts` とログポイントは **原因特定後も残置** する。理由:
- C（connpass-mcp-server 差し替え）時に「同じ問いで捏造が消えたか」を定量的に再確認できる
- 本番ダミーデータ切替時の検証にも使える
- コミット済みでコストゼロ・本番ビルドには影響しない（ログ出力は fire-and-forget）

ログ確認方法:
```bash
# 最新リクエストを request_id ごとにまとめて表示
cat poc-web-openui/logs/hallucination-debug.jsonl | \
  python3 -c "import sys,json; from collections import defaultdict; \
  d=defaultdict(dict); \
  [d[r['request_id']].__setitem__(r['phase'], r) for r in (json.loads(l) for l in sys.stdin)]; \
  [print(f'{rid}: {[(p, x.get(\"length\"), x.get(\"valid\")) for p,x in ps.items()]}') for rid,ps in d.items()]"
```
