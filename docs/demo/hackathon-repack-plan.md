# Hackathon Repack Plan

## 1. 方針

- 目的は **現行 PoC の検証結果を保ったまま**、GCP / Cloud Run に持っていくための作業用リポジトリを別ディレクトリへ再編すること
- ハッカソン前なので、**全面リネームや monorepo 再設計はやりすぎ**。まずは「役割ごとに親ディレクトリを整理」し、各アプリは独立起動できる状態を維持する
- いま必要なのは「捨てる物を明確化」「持っていく物を固定化」「`tar.gz` で再開可能にする」の3点

## 2. 推奨ディレクトリ構成

```text
tech-event-royale/
├── README.md
├── docs/
│   ├── architecture.md
│   ├── ADR/
│   ├── poc-notes/
│   ├── api/
│   └── demo/
├── apps/
│   ├── web/
│   ├── planner/
│   ├── insight/
│   └── connect/
├── jobs/
│   └── connpass-sync/
├── scripts/
│   ├── dev/
│   ├── deploy/
│   └── data/
├── infra/
│   ├── cloud-run/
│   ├── scheduler/
│   ├── secrets/
│   └── env/
├── tmp/
│   └── .gitkeep
└── archive/
    └── legacy-poc-notes/
```

## 3. 現在の配置からの対応

┌──────────────────┬──────────────────────┬──────────────┐
│ 現在             │ 移行先               │ 扱い         │
├──────────────────┼──────────────────────┼──────────────┤
│ `poc-web-openui` │ `apps/web`           │ 主系として残す │
│ `poc-planner`    │ `apps/planner`       │ 主系として残す │
│ `poc-app`        │ `apps/insight`       │ 名称整理して残す │
│ `poc-connect`    │ `apps/connect`       │ 主系として残す │
│ `poc/scripts`    │ `jobs/connpass-sync` │ 目的別に分離   │
│ `architecture.md`│ `docs/architecture.md`│ 残す         │
│ `POC*.md`        │ `docs/poc-notes/`    │ 全量保管      │
│ `TODO.md`        │ `docs/demo/TODO.md`  │ 残す         │
│ `hackathon_...md`│ `docs/demo/`         │ 残す         │
│ `start.sh`       │ `scripts/dev/`       │ 整理して残す   │
│ `stop.sh`        │ `scripts/dev/`       │ 整理して残す   │
└──────────────────┴──────────────────────┴──────────────┘

## 4. 今回は持っていかない物

┌────────────────────┬────────────────────┬──────────────┐
│ パス               │ 例                 │ 理由         │
├────────────────────┼────────────────────┼──────────────┤
│ 依存物             │ `node_modules/`    │ 再生成可能    │
│ Next 生成物        │ `.next/`           │ 再生成可能    │
│ Mastra 生成物      │ `.mastra/`         │ 再生成可能    │
│ 実行ログ           │ `logs/`            │ ノイズ大      │
│ 実行状態           │ `.run/`            │ 持ち越し不要   │
│ ローカル秘密情報   │ `.env*`            │ 再配布禁止    │
│ ビルド中間物       │ `*.tsbuildinfo`    │ 再生成可能    │
│ Git 内部管理       │ `.git/`            │ 別管理推奨    │
└────────────────────┴────────────────────┴──────────────┘

## 5. この構成を推す理由

- `architecture.md` の結論は Cloud Run `service/job` 分離なので、`apps/` と `jobs/` を先に分けると GCP 配置に直結する
- `poc-web-openui`、`poc-planner`、`poc-app`、`poc-connect` は現時点で役割が分かれており、**無理に1アプリへ統合しない方が安全**
- `POC*.md` は捨てずに `docs/poc-notes/` へ寄せると、判断根拠を残したまま見通しだけ改善できる
- `infra/` を最初から切ると、Cloud Run、Cloud Scheduler、Secret Manager 周りの設定をコード横断で探さずに済む

## 6. 最小移行手順

1. 新ディレクトリ `tech-event-royale/` を作る
2. `apps/` に4アプリをコピーする
3. `docs/` に `architecture.md`、`POC*.md`、`TODO.md`、`hackathon_analysis.md` を集約する
4. `poc/scripts` を `jobs/connpass-sync/` と `scripts/data/` に分ける
5. `start.sh` / `stop.sh` を `scripts/dev/` に移し、参照パスだけ直す
6. 各アプリで `npm install` し直し、型・ビルド・起動を再確認する
7. 問題なければ新ディレクトリを `tar.gz` 化する

## 7. 推奨の再開単位

- Day 1: ディレクトリ再編だけ完了
- Day 2: `scripts/dev/` と `README.md` を更新
- Day 3: `infra/` に Cloud Run 用設定を追加
- Day 4: `tar.gz` を作成し、別フォルダで展開して起動確認

## 8. `tar.gz` 化の対象

- **含める**
- `apps/`
- `jobs/`
- `scripts/`
- `docs/`
- `infra/`
- `README.md`
- `.gitignore`

- **含めない**
- `node_modules/`
- `.next/`
- `.mastra/`
- `logs/`
- `.run/`
- `.env*`
- `*.tsbuildinfo`

## 9. 作成コマンド例

```bash
mkdir -p ../handoff
tar \
  --exclude='node_modules' \
  --exclude='.next' \
  --exclude='.mastra' \
  --exclude='logs' \
  --exclude='.run' \
  --exclude='.env' \
  --exclude='.env.*' \
  --exclude='*.tsbuildinfo' \
  -czf ../handoff/tech-event-royale-2026-06-28.tar.gz \
  tech-event-royale
```

## 10. 結論

- **いま最も安全なのは `apps/` `jobs/` `scripts/` `docs/` `infra/` の5分割**
- **PoC の名前は `docs/poc-notes/` に退避し、実行物は役割名へ寄せる**
- **`tar.gz` は生成物・秘密情報を除外して、新ディレクトリ丸ごと固める**
