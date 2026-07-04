# GCE + Docker で Elasticsearch + ES MCP を立てる手順

> 対象:
> - `01-gcloud-first-setup.md` が完了している
> - `02-budget-alert.md` が完了している
> - `gcloud` で GCE VM を作りたい
> - まずはハッカソン向けの最小 Elasticsearch 基盤を立てたい

## この手順でやること

- GCE VM を 1 台作る
- 静的 IP を付ける
- VM に Docker を入れる
- Elasticsearch と ES MCP を Docker Compose で起動する
- 最後に `9200` と `8080` の疎通確認をする

## 先に知っておくと楽なこと

- `GCE`
  - Google Compute Engine
  - ふつうの Linux サーバー
- `Cloud Run`
  - アプリ用のサーバーレス実行基盤
- 今回の役割分担
  - `Elasticsearch` と `ES MCP` は GCE
  - アプリ群は後で Cloud Run

## 1. なぜ GCE に Elasticsearch と ES MCP を置くのか

今回はハッカソン向けなので、次を優先する。

- 安い
- 構成が単純
- 学びやすい
- 後で捨てやすい

そのため今回は:

- `e2-small`
- 単一 VM
- Docker Compose
- 無認証 + 通信制限

で始める。

補足:

- 当初は `ter-es-mcp` を Cloud Run に載せる案もあった
- ただし公式 image が Cloud Run の readiness と噛み合わず、`PORT=8080` 待ちで失敗した
- そのため今の標準手順は、`Elasticsearch + ES MCP` を同じ VM に同居させる

## 2. 先に決める値

```bash
export PROJECT_ID="tech-event-royale-dev"
export REGION="asia-northeast1"
export ZONE="asia-northeast1-a"
export INSTANCE_NAME="tech-event-es"
export MACHINE_TYPE="e2-small"
export BOOT_DISK_SIZE_GB="30"
export NETWORK_TAG="tech-event-es"
export STATIC_IP_NAME="tech-event-es-ip"
```

意味:

- `INSTANCE_NAME`
  - VM の名前
- `MACHINE_TYPE`
  - VM の大きさ
- `BOOT_DISK_SIZE_GB`
  - ディスク容量
- `STATIC_IP_NAME`
  - 固定 IP の名前

設定後に必ず確認する追加コマンド:

```bash
printf '%s\n' \
  "${PROJECT_ID}" \
  "${REGION}" \
  "${ZONE}" \
  "${INSTANCE_NAME}" \
  "${MACHINE_TYPE}" \
  "${BOOT_DISK_SIZE_GB}" \
  "${STATIC_IP_NAME}"
```

合格条件:

- すべて空でない
- `ZONE` が `REGION` と同じ系統になっている

## 3. 静的外部 IP を予約する

```bash
gcloud compute addresses create "${STATIC_IP_NAME}" \
  --project="${PROJECT_ID}" \
  --region="${REGION}"
```

確認:

```bash
gcloud compute addresses describe "${STATIC_IP_NAME}" \
  --project="${PROJECT_ID}" \
  --region="${REGION}"
```

設定後に必ず確認する追加コマンド:

```bash
gcloud compute addresses list \
  --project="${PROJECT_ID}" \
  --filter="name=${STATIC_IP_NAME}" \
  --format="table(name,address,status,region)"
```

合格条件:

- `address` が払い出されている
- `status` が表示される

## 4. GCE VM を作る

```bash
gcloud compute instances create "${INSTANCE_NAME}" \
  --project="${PROJECT_ID}" \
  --zone="${ZONE}" \
  --machine-type="${MACHINE_TYPE}" \
  --boot-disk-type=pd-standard \
  --boot-disk-size="${BOOT_DISK_SIZE_GB}" \
  --image-family=debian-12 \
  --image-project=debian-cloud \
  --tags="${NETWORK_TAG}" \
  --metadata=enable-oslogin=true
```

これは何をしているか:

- Debian 12 の Linux VM を作る
- `e2-small` の小さな構成で始める
- network tag を付けて後で firewall を当てやすくする

確認:

```bash
gcloud compute instances describe "${INSTANCE_NAME}" \
  --project="${PROJECT_ID}" \
  --zone="${ZONE}"
```

設定後に必ず確認する追加コマンド:

```bash
gcloud compute instances list \
  --project="${PROJECT_ID}" \
  --filter="name=${INSTANCE_NAME}" \
  --format="table(name,status,machineType.basename(),zone.basename())"
```

合格条件:

- `status` が `RUNNING`
- `machineType` が `e2-small`

## 5. 静的 IP を VM に付ける

まず予約した IP を取り出す。

```bash
export STATIC_IP_ADDRESS="$(
  gcloud compute addresses describe "${STATIC_IP_NAME}" \
    --project="${PROJECT_ID}" \
    --region="${REGION}" \
    --format='value(address)'
)"
```

次に VM に付ける。

```bash
gcloud compute instances delete-access-config "${INSTANCE_NAME}" \
  --project="${PROJECT_ID}" \
  --zone="${ZONE}" \
  --access-config-name="external-nat"
```

```bash
gcloud compute instances add-access-config "${INSTANCE_NAME}" \
  --project="${PROJECT_ID}" \
  --zone="${ZONE}" \
  --access-config-name="external-nat" \
  --address="${STATIC_IP_ADDRESS}"
```

確認:

```bash
gcloud compute instances describe "${INSTANCE_NAME}" \
  --project="${PROJECT_ID}" \
  --zone="${ZONE}" \
  --format="get(networkInterfaces[0].accessConfigs[0].natIP)"
```

合格条件:

- 出てくる IP が `${STATIC_IP_ADDRESS}` と一致する

## 6. 最低限の firewall を作る

まずは SSH、Elasticsearch の `9200`、ES MCP の `8080` を開ける。

SSH:

```bash
gcloud compute firewall-rules create "${INSTANCE_NAME}-allow-ssh" \
  --project="${PROJECT_ID}" \
  --allow=tcp:22 \
  --target-tags="${NETWORK_TAG}" \
  --source-ranges="0.0.0.0/0"
```

Elasticsearch:

```bash
gcloud compute firewall-rules create "${INSTANCE_NAME}-allow-es" \
  --project="${PROJECT_ID}" \
  --allow=tcp:9200 \
  --target-tags="${NETWORK_TAG}" \
  --source-ranges="0.0.0.0/0"
```

ES MCP:

```bash
gcloud compute firewall-rules create "${INSTANCE_NAME}-allow-es-mcp" \
  --project="${PROJECT_ID}" \
  --allow=tcp:8080 \
  --target-tags="${NETWORK_TAG}" \
  --source-ranges="0.0.0.0/0"
```

補足:

- ここではまず動作確認優先で広めに開ける
- 後で送信元制限を必ずかける

確認:

```bash
gcloud compute firewall-rules list \
  --project="${PROJECT_ID}" \
  --filter="name~'${INSTANCE_NAME}-allow-'"
```

設定後に必ず確認する追加コマンド:

```bash
gcloud compute firewall-rules list \
  --project="${PROJECT_ID}" \
  --filter="name=('${INSTANCE_NAME}-allow-ssh' '${INSTANCE_NAME}-allow-es' '${INSTANCE_NAME}-allow-es-mcp')" \
  --format="table(name,allowed[].map().firewall_rule().list():label=ALLOW,sourceRanges.list():label=SOURCE)"
```

合格条件:

- `tcp:22` がある
- `tcp:9200` がある
- `tcp:8080` がある

## 7. VM に SSH で入る

```bash
gcloud compute ssh "${INSTANCE_NAME}" \
  --project="${PROJECT_ID}" \
  --zone="${ZONE}"
```

合格条件:

- VM にログインできる
- shell prompt が VM 側に変わる

## 8. Docker を入れる

ここから先は VM の中で実行する。

```bash
sudo apt-get update
sudo apt-get install -y docker.io docker-compose curl
sudo usermod -aG docker "${USER}"
```

確認:

```bash
docker --version
docker-compose --version
```

合格条件:

- `docker --version` が出る
- `docker-compose --version` が出る

補足:

- `usermod -aG docker` の反映には再ログインが必要なことがある
- その場合は一度 `exit` して、もう一度 `gcloud compute ssh` で入り直す
- `docker compose` が使える環境なら、そちらを使ってもよい

権限確認:

```bash
groups
ls -l /var/run/docker.sock
```

合格条件:

- `groups` に `docker` が含まれる
- `docker.sock` の group が `docker` になっている

もし `Permission denied` が出たら:

```bash
sudo systemctl enable --now docker
sudo systemctl status docker --no-pager
sudo docker-compose ps
```

考え方:

- まずは `sudo docker-compose` で先に進んでよい
- その後、再ログインして `docker` グループ反映を確認する

## 8.1 `docker compose` と `docker-compose`

- `docker compose`
  - 新しい書き方
- `docker-compose`
  - 独立コマンド
- 今回の VM では **`docker-compose` を優先** する

確認したいなら:

```bash
docker-compose --version
```

## 9. 作業ディレクトリを作る

```bash
mkdir -p ~/tech-event-es
cd ~/tech-event-es
pwd
```

合格条件:

- `~/tech-event-es` にいる

## 10. `docker-compose.with-mcp.yml` を置く

手元の repo にあるこのファイルを使う。

- [infra/gce-elasticsearch/docker-compose.with-mcp.yml](../infra/gce-elasticsearch/docker-compose.with-mcp.yml)

VM 側で作るなら:

```bash
cat > docker-compose.with-mcp.yml <<'EOF'
services:
  elasticsearch:
    image: docker.elastic.co/elasticsearch/elasticsearch:9.4.2
    container_name: ter-elasticsearch
    restart: unless-stopped
    environment:
      - node.name=ter-elasticsearch
      - cluster.name=ter-es-gce
      - discovery.type=single-node
      - xpack.security.enabled=false
      - ES_JAVA_OPTS=-Xms512m -Xmx512m
    volumes:
      - esdata:/usr/share/elasticsearch/data
    ports:
      - "9200:9200"
    healthcheck:
      test: ["CMD-SHELL", "curl -fsS http://localhost:9200 >/dev/null || exit 1"]
      interval: 10s
      timeout: 5s
      retries: 12
  es-mcp:
    image: docker.elastic.co/mcp/elasticsearch:0.4.0
    container_name: ter-es-mcp
    restart: unless-stopped
    command: http
    environment:
      - ES_URL=http://elasticsearch:9200
      - ES_REJECT_UNAUTHORIZED=false
      - ES_MCP_LOG_LEVEL=info
    depends_on:
      elasticsearch:
        condition: service_healthy
    ports:
      - "8080:8080"
    healthcheck:
      test: ["CMD-SHELL", "curl -fsS http://localhost:8080/ping >/dev/null || exit 1"]
      interval: 10s
      timeout: 5s
      retries: 12

volumes:
  esdata:
EOF
```

確認:

```bash
cat docker-compose.with-mcp.yml
```

合格条件:

- `elasticsearch` service が見える
- `es-mcp` service が見える
- `9200:9200` が入っている
- `8080:8080` が入っている

## 11. Elasticsearch と ES MCP を起動する

```bash
sudo docker-compose -f docker-compose.with-mcp.yml up -d
```

確認:

```bash
sudo docker-compose -f docker-compose.with-mcp.yml ps
```

設定後に必ず確認する追加コマンド:

```bash
sudo docker ps
sudo docker logs --tail=50 ter-elasticsearch
sudo docker logs --tail=50 ter-es-mcp
```

合格条件:

- container が起動している
- `ter-elasticsearch` が見える
- `ter-es-mcp` が見える
- 致命的エラーで落ちていない

もし `Permission denied` が出た場合の fallback:

```bash
sudo docker-compose -f docker-compose.with-mcp.yml up -d
sudo docker-compose -f docker-compose.with-mcp.yml ps
```

sudo なしで使いたい場合:

```bash
exit
gcloud compute ssh "${INSTANCE_NAME}" \
  --project="${PROJECT_ID}" \
  --zone="${ZONE}"
groups
docker-compose ps
```

合格条件:

- 再ログイン後の `groups` に `docker` がある
- もしくは `sudo docker-compose` で問題なく動かせる

## 12. VM の中から疎通確認する

```bash
curl -fsS http://127.0.0.1:9200
curl -fsS http://127.0.0.1:8080/ping
```

設定後に必ず確認する追加コマンド:

```bash
curl -fsS http://127.0.0.1:9200 | head
curl -fsS http://127.0.0.1:8080/ping && echo
```

合格条件:

- JSON が返る
- `cluster_name` や `version` が見える
- `/ping` が返る

## 13. 外から疎通確認する

ローカル端末側で:

```bash
curl -fsS "http://${STATIC_IP_ADDRESS}:9200"
curl -fsS "http://${STATIC_IP_ADDRESS}:8080/ping"
```

設定後に必ず確認する追加コマンド:

```bash
curl -fsS "http://${STATIC_IP_ADDRESS}:9200" | head
curl -fsS "http://${STATIC_IP_ADDRESS}:8080/ping" && echo
```

合格条件:

- 外からも JSON が返る
- firewall と IP の設定が効いている
- ES MCP の `/ping` も返る

## 14. Cloud Run で後で使う値

あとで必要になるのはこれ。

```bash
echo "http://${STATIC_IP_ADDRESS}:9200"
echo "http://${STATIC_IP_ADDRESS}:8080/mcp"
```

意味:

- `http://${STATIC_IP_ADDRESS}:9200`
  - これが `ter-es-url-dev` の実値になる
- `http://${STATIC_IP_ADDRESS}:8080/mcp`
  - これが `ter-insight` に渡す `ES_MCP_URL` になる

確認:

```bash
curl -fsS "http://${STATIC_IP_ADDRESS}:9200" >/dev/null && echo "ES URL OK"
curl -fsS "http://${STATIC_IP_ADDRESS}:8080/ping" >/dev/null && echo "ES MCP OK"
```

合格条件:

- `ES URL OK` が出る
- `ES MCP OK` が出る

## 15. よくあるつまずき

### `docker compose up` で失敗する

- Docker install が途中
- 再ログイン不足
- `docker compose version` が出るか確認する

### `curl 127.0.0.1:9200` や `:8080/ping` が失敗する

- container が起動していない
- `docker logs ter-elasticsearch` と `docker logs ter-es-mcp` を見る

### 外からの `curl` が失敗する

- 静的 IP が付いていない
- firewall が閉じている
- VM の `9200` / `8080` bind ができていない

## 16. 最後にまとめて確認する

ローカル端末側:

```bash
gcloud compute instances list \
  --project="${PROJECT_ID}" \
  --filter="name=${INSTANCE_NAME}" \
  --format="table(name,status,machineType.basename(),zone.basename())"

gcloud compute instances describe "${INSTANCE_NAME}" \
  --project="${PROJECT_ID}" \
  --zone="${ZONE}" \
  --format="get(networkInterfaces[0].accessConfigs[0].natIP)"

curl -fsS "http://${STATIC_IP_ADDRESS}:9200" | head
curl -fsS "http://${STATIC_IP_ADDRESS}:8080/ping" && echo
```

VM 側:

```bash
docker-compose ps
curl -fsS http://127.0.0.1:9200 | head
curl -fsS http://127.0.0.1:8080/ping && echo
```

最終合格条件:

- VM が `RUNNING`
- 静的 IP が付いている
- Docker Compose で ES と ES MCP が起動している
- VM 内外の両方から `9200` と `8080` に応答がある

## 17. この手順の完了条件

- [ ] 静的 IP を作成した
- [ ] GCE VM を作成した
- [ ] VM に静的 IP を付けた
- [ ] firewall を作成した
- [ ] Docker を入れた
- [ ] Elasticsearch と ES MCP を起動した
- [ ] VM 内から `9200` を確認した
- [ ] VM 内から `8080` を確認した
- [ ] 外から `9200` を確認した
- [ ] 外から `8080` を確認した

ここまで終わったら、次は Secret Manager 側へ進める。
