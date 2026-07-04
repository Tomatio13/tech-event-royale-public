# poc-web-openui

OpenUI を使った `Tech Event Royale` の Web UI です。
フロントは Next.js、バックエンドは既存の `poc-app` と `poc-planner` を利用します。

## 前提

- `poc-app` が `http://127.0.0.1:4222` で起動していること
- `poc-planner` が `http://127.0.0.1:4111` で起動していること
- Node.js と npm が使えること

## 起動

```bash
cd apps/web
npm run dev -- --hostname 127.0.0.1 --port 3001
```

- ブラウザで `http://127.0.0.1:3001` を開きます。
- ポートを変える場合は `--port 3002` のように変更します。

## 停止

- 開発サーバーを起動しているターミナルで `Ctrl+C` を押します。

## 再起動

1. 開発サーバーを起動しているターミナルで `Ctrl+C` を押す
2. 同じターミナルで次を再実行する

```bash
cd apps/web
npm run dev -- --hostname 127.0.0.1 --port 3001
```

## バックエンドの起動例

`apps/insight`（ES Agent）

```bash
cd apps/insight
PORT=4222 npm run dev
```

`apps/planner`

```bash
cd apps/planner
npm run dev
```

## 動作確認

```bash
cd apps/web
npm run lint
npm run build -- --webpack
```

- `next build` の素の Turbopack は、この環境では sandbox 制約で失敗することがあります。
- その場合は `npm run build -- --webpack` を使います。
