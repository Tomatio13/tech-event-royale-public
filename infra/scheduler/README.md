# scheduler

Cloud Scheduler から Cloud Run Job を起動するための整理。

## 初回方針

- `ter-connpass-sync` はまず手動実行を基準にする
- Cloud Scheduler は必要になった時だけ追加する
- Pub/Sub は使わない
- まずは 1 本だけ安定稼働させる

## チェックリスト

- [ ] Scheduler 用 Service Account を作る
- [ ] `ter-connpass-sync` 実行権限を付ける
- [x] cron を決める
- [x] timezone を決める
- [ ] retry 方針を決める
- [ ] 手動実行で成功を確認する
- [ ] 必要なら定期実行 1 回目の成功を確認する

## ジョブ定義

┌──────────────────────┬─────────────────────┬──────────────┬────────────────────┐
│ Scheduler 名         │ 対象 job            │ cron         │ 備考               │
├──────────────────────┼─────────────────────┼──────────────┼────────────────────┤
│ `ter-sync-scheduler` │ `ter-connpass-sync` │ `0 * * * *`  │ 任意の毎時実行案   │
└──────────────────────┴─────────────────────┴──────────────┴────────────────────┘

補足:

- 手動のみ運用なら、この Scheduler は作らなくてよい
- 先に [docs/08-connpass-sync-job-operations.md](../../docs/08-connpass-sync-job-operations.md) の手動実行を通す

## 確定項目

- [ ] region: `<gcp-region>`
- [x] timezone: `Asia/Tokyo`
- [x] cron: `0 * * * *` で行く / 変更する
- [ ] retry count: `<n>`
- [ ] timeout: `<seconds>`

## 実行後確認

- [ ] 手動のみ運用なら手動 execution が success
- [ ] 定期実行を入れるなら Cloud Scheduler 実行履歴が success
- [ ] Cloud Run Job 実行履歴が success
- [ ] ES `discovery_events_snapshot` に更新が入った
- [ ] ES `discovery_sync_log` に成功ログが入った
- [ ] エラーログが残っていない
