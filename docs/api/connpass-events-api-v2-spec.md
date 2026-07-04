# connpass API v2 イベント一覧API 仕様書

## 対象

- 対象画面: `https://connpass.com/about/api/v2/#tag/イベント/operation/connpass_event_event_api_v2_views_event_search`
- OpenAPI定義: `https://connpass.com/about/api/v2/openapi.json`
- operationId: `connpass_event_event_api_v2_views_event_search`

## 概要

- connpass のイベント一覧を検索して取得する API。
- エンドポイントは `GET /api/v2/events/`。
- 検索条件はクエリ文字列で指定する。
- 同一パラメータの複数指定は `name=value1&name=value2` または `name=value1,value2` を使用できる。

## 認証と利用条件

- すべての API エンドポイントで API キー認証が必須。
- HTTP ヘッダー `X-API-Key` に API キーを設定する。
- 公式説明では API キーごとに「1秒間に1リクエストまで」のアクセス制限がある。
- 認証失敗時は `401 Unauthorized`。
- レート制限超過時は `429 Too Many Requests`。

## エンドポイント

```http
GET https://connpass.com/api/v2/events/
```

## リクエストヘッダー

- `X-API-Key: <your-api-key>`

## クエリパラメータ

### 絞り込み条件

- `event_id`
  - 型: integer の配列
  - 用途: イベント ID で検索
  - 例: `364`, `364,365`
- `keyword`
  - 型: string の配列
  - 用途: タイトル、キャッチ、概要、住所を AND 条件の部分一致で検索
- `keyword_or`
  - 型: string の配列
  - 用途: タイトル、キャッチ、概要、住所を OR 条件の部分一致で検索
- `ym`
  - 型: string の配列
  - 形式: `yyyymm`
  - 用途: 指定年月に開催されるイベントを検索
- `ymd`
  - 型: string の配列
  - 形式: `yyyymmdd`
  - 用途: 指定年月日に開催されるイベントを検索
- `publish_ym`
  - 型: string の配列
  - 形式: `yyyymm`
  - 用途: 指定年月に公開されたイベントを検索
- `publish_ymd`
  - 型: string の配列
  - 形式: `yyyymmdd`
  - 用途: 指定年月日に公開されたイベントを検索
- `nickname`
  - 型: string の配列
  - 用途: 指定ユーザーが参加しているイベントを検索
- `owner_nickname`
  - 型: string の配列
  - 用途: 指定ユーザーが管理しているイベントを検索
- `group_id`
  - 型: integer の配列
  - 用途: グループ ID にひもづくイベントを検索
  - 例: `https://connpass.com/series/1/` の場合は `1`
- `subdomain`
  - 型: string の配列
  - 用途: グループのサブドメインにひもづくイベントを検索
  - 例: `https://bpstudy.connpass.com/` の場合は `bpstudy`
- `prefecture`
  - 型: string の配列
  - 用途: 都道府県またはオンライン開催で絞り込み

### ページングと並び順

- `order`
  - 型: integer
  - デフォルト: `1`
  - 値:
    - `1`: 更新日時順
    - `2`: 開催日時順
    - `3`: 新着順
- `start`
  - 型: integer
  - デフォルト: `1`
  - 最小値: `1`
  - 用途: 何件目から返すか
- `count`
  - 型: integer
  - デフォルト: `10`
  - 最小値: `1`
  - 最大値: `100`
  - 用途: 最大取得件数

## `prefecture` の指定値

```text
online
hokkaido
aomori
iwate
miyagi
akita
yamagata
fukushima
ibaraki
tochigi
gunma
saitama
chiba
tokyo
kanagawa
yamanashi
nagano
niigata
toyama
ishikawa
fukui
gifu
shizuoka
aichi
mie
shiga
kyoto
osaka
hyogo
nara
wakayama
tottori
shimane
okayama
hiroshima
yamaguchi
tokushima
kagawa
ehime
kochi
fukuoka
saga
nagasaki
kumamoto
oita
miyazaki
kagoshima
okinawa
```

## レスポンス

### 成功時

- HTTP ステータス: `200 OK`
- Content-Type: `application/json`

### ルート構造

```json
{
  "results_returned": 1,
  "results_available": 91,
  "results_start": 1,
  "events": []
}
```

- `results_returned`
  - 型: integer
  - 意味: 今回のレスポンスに含まれる件数
- `results_available`
  - 型: integer
  - 意味: 検索結果の総件数
- `results_start`
  - 型: integer
  - 意味: 検索開始位置
- `events`
  - 型: array of `Event`

## Event オブジェクト

- `id`
  - 型: integer
  - 意味: イベント ID
- `title`
  - 型: string
  - 意味: イベント名
- `catch`
  - 型: string | null
  - 意味: キャッチコピー
- `description`
  - 型: string | null
  - 意味: 概要
- `url`
  - 型: string
  - 意味: connpass 上のイベント URL
- `image_url`
  - 型: string | null
  - 意味: イベント画像 URL
  - 注意: 公式説明ではこの URL は一定時間で失効する
- `hash_tag`
  - 型: string | null
  - 意味: X のハッシュタグ
- `started_at`
  - 型: string | null
  - 形式: ISO 8601
  - 意味: 開催日時
- `ended_at`
  - 型: string | null
  - 形式: ISO 8601
  - 意味: 終了日時
- `published_at`
  - 型: string | null
  - 形式: ISO 8601
  - 意味: 公開日時
- `limit`
  - 型: integer | null
  - 意味: 定員
- `event_type`
  - 型: string
  - 値:
    - `participation`: connpass で参加受付あり
    - `advertisement`: 告知のみ
- `open_status`
  - 型: string
  - 値:
    - `preopen`: 開催前
    - `open`: 開催中
    - `close`: 終了
    - `cancelled`: 中止
- `group`
  - 型: `GroupSummary | null`
  - 意味: グループ情報
- `address`
  - 型: string | null
  - 意味: 開催場所
- `place`
  - 型: string | null
  - 意味: 開催会場
- `lat`
  - 型: string | null
  - 意味: 緯度
- `lon`
  - 型: string | null
  - 意味: 経度
- `owner_id`
  - 型: integer | null
  - 意味: 管理者 ID
- `owner_nickname`
  - 型: string
  - 意味: 管理者ニックネーム
- `owner_display_name`
  - 型: string
  - 意味: 管理者表示名
- `accepted`
  - 型: integer
  - 意味: 参加者数
- `waiting`
  - 型: integer
  - 意味: 補欠者数
- `updated_at`
  - 型: string
  - 形式: ISO 8601
  - 意味: 更新日時

## GroupSummary オブジェクト

- `id`
  - 型: integer
  - 意味: グループ ID
- `subdomain`
  - 型: string | null
  - 意味: サブドメイン
- `title`
  - 型: string
  - 意味: グループ名
- `url`
  - 型: string
  - 意味: connpass 上のグループ URL

## サンプルリクエスト

```bash
curl -X GET "https://connpass.com/api/v2/events/?keyword=python&count=5&order=2" \
  -H "X-API-Key: <your-api-key>"
```

## サンプルレスポンス

```json
{
  "results_returned": 1,
  "results_available": 91,
  "results_start": 1,
  "events": [
    {
      "id": 364,
      "title": "BPStudy#56",
      "catch": "株式会社ビープラウドが主催するWeb系技術討論の会",
      "description": "今回は「Python プロフェッショナル プログラミング」執筆プロジェクトの継続的ビルドについて、お話しして頂きます。",
      "url": "https://bpstudy.connpass.com/event/364/",
      "image_url": null,
      "hash_tag": "bpstudy",
      "started_at": "2012-04-17T18:30:00+09:00",
      "ended_at": "2012-04-17T20:30:00+09:00",
      "published_at": "2012-04-01T10:00:00+09:00",
      "limit": 80,
      "event_type": "participation",
      "open_status": "open",
      "group": {
        "id": 1,
        "subdomain": "bpstudy",
        "title": "BPStudy",
        "url": "https://bpstudy.connpass.com/"
      },
      "address": "東京都豊島区東池袋3-1-1",
      "place": "BPオフィス (サンシャイン60 45階)",
      "lat": "35.729402000000",
      "lon": "139.718209000000",
      "owner_id": 8,
      "owner_nickname": "haru860",
      "owner_display_name": "佐藤 治夫",
      "accepted": 80,
      "waiting": 15,
      "updated_at": "2012-03-20T12:07:32+09:00"
    }
  ]
}
```

## 備考

- 公式 API ドキュメントの実体は ReDoc で表示される OpenAPI 定義。
- 取得元の HTML から `Redoc.init('/about/api/v2/openapi.json', ...)` を確認し、OpenAPI JSON を基に本仕様書を作成した。
