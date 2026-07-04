# connpass-sync

connpass 取得と Elasticsearch 取り込みのジョブ群です。

┌──────────────────────────────┬──────────────────────┐
│ ファイル                     │ 役割                 │
├──────────────────────────────┼──────────────────────┤
│ `fetch_connpass.py`          │ API 取得             │
│ `nightly_connpass_ingest.sh` │ 定期投入ジョブ       │
│ `test_fetch_connpass.py`     │ 取得ロジック検証     │
└──────────────────────────────┴──────────────────────┘

- Cloud Run Jobs や Cloud Scheduler へ移す前提の保管場所です
- 実行時の秘密情報は含めていません
