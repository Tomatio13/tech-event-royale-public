# gce-elasticsearch

ハッカソン向けの **最小 Elasticsearch + ES MCP 構成**。

## 方針

- 本番運用ではなく、ハッカソン期間を安く耐えることを目的にする
- Elasticsearch と ES MCP は **GCE 1台 + Docker Compose** で動かす
- アプリ群は Cloud Run のまま維持する

## 推奨構成

┌──────────────────────┬────────────────────────────┬────────────────────┐
│ 項目                 │ 推奨値                     │ 理由               │
├──────────────────────┼────────────────────────────┼────────────────────┤
│ VM                   │ `e2-small` 以上           │ 最小コスト         │
│ Disk                 │ 30GB 標準永続ディスク     │ 十分小さい         │
│ OS                   │ Debian / Ubuntu           │ Docker 運用しやすい│
│ ES image             │ `docker.elastic.co/ela...:9.4.2` │ local 実績あり │
│ 公開                 │ 原則 private / 制限付き   │ 最小露出           │
└──────────────────────┴────────────────────────────┴────────────────────┘

## 実行チェックリスト

- [ ] GCE VM を作る
- [ ] 静的外部 IP を付与する
- [ ] 30GB 以上の永続ディスクを使う
- [ ] Docker / Docker Compose を入れる
- [ ] `docker-compose.with-mcp.yml` を VM に置く
- [ ] 再起動後に自動起動する
- [ ] `9200` を Cloud Run から到達可能にする
- [ ] 必要なら Basic 認証 or API key を後付けする

## 配置ファイル

- [docker-compose.yml](./docker-compose.yml)
- [docker-compose.with-mcp.yml](./docker-compose.with-mcp.yml)
- [create-vm.sh](./create-vm.sh)

## VM 作成

```bash
rtk export PROJECT_ID="<project-id>"
rtk export REGION="asia-northeast1"
rtk export ZONE="asia-northeast1-a"
rtk bash infra/gce-elasticsearch/create-vm.sh
```

- [ ] `INSTANCE_NAME` を変えるなら export 済み
- [ ] `MACHINE_TYPE=e2-small` で足りる前提を確認した
- [ ] zone は Cloud Run と近いリージョンに寄せた

## VM セットアップ

```bash
rtk gcloud compute ssh tech-event-es --zone="${ZONE}"
```

```bash
sudo apt-get update
sudo apt-get install -y docker.io docker-compose curl
sudo usermod -aG docker "${USER}"
```

```bash
mkdir -p ~/tech-event-es
cd ~/tech-event-es
```

今回は `infra/gce-elasticsearch/docker-compose.with-mcp.yml` を VM に置いてから:

```bash
sudo docker-compose -f docker-compose.with-mcp.yml up -d
sudo docker-compose -f docker-compose.with-mcp.yml ps
curl -fsS http://127.0.0.1:9200
```

- [ ] `curl` で Elasticsearch の JSON が返る
- [ ] `docker-compose ps` で `healthy` を確認した
- [ ] 再起動後も `restart: unless-stopped` で戻る

- [ ] `docker-compose.with-mcp.yml` を使う
- [ ] `curl http://127.0.0.1:8080/ping` が返る
- [ ] `curl http://127.0.0.1:8080/mcp` が応答する
- [ ] Cloud Run から使う `ES_MCP_URL` を `http://<VMのIP>:8080/mcp` にする

## ネットワーク

- [ ] 可能なら VPC 内だけで閉じる
- [ ] 難しければファイアウォールで送信元を絞る
- [ ] 最低でも `0.0.0.0/0` 全開放は避ける

### 最低限の公開ルール

- [ ] TCP `9200` を開ける
- [ ] TCP `8080` も開ける
- [ ] source range は Cloud Run の出口 or 自分の検証元だけに絞る
- [ ] 余計な SSH 開放を避ける

## Cloud Run から使う値

- [ ] `ter-es-url-<env>` には `http://<VMのIP>:9200` を入れる
- [ ] `ES_MCP_URL` は `http://<VMのIP>:8080/mcp` を使える
- [ ] `ES_API_KEY` は無認証構成なら未設定でよい
- [ ] `infra/cloud-run/deploy-commands.md` は API key なし前提で使う

## コスト感

┌──────────────────────┬──────────────────┬────────────────────┐
│ 項目                 │ 月額目安         │ 備考               │
├──────────────────────┼──────────────────┼────────────────────┤
│ GCE VM               │ `$10〜20`        │ region/size次第    │
│ Disk                 │ `$2〜5`          │ 30GB 前後          │
│ IP / egress          │ `$0〜5`          │ 使い方次第         │
├──────────────────────┼──────────────────┼────────────────────┤
│ 合計                 │ `$12〜30`        │ Elastic Cloudより軽い │
└──────────────────────┴──────────────────┴────────────────────┘

## 位置づけ

- [ ] 開発〜デモ用
- [ ] 長期本番運用は想定しない
- [ ] ハッカソン後に捨てられる構成として割り切る
