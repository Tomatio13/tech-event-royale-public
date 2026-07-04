# Budget Alert 設定手順

> 対象:
> - `01-gcloud-first-setup.md` が完了している
> - `gcloud` で予算アラートを作りたい
> - まずは `dev` 環境のコスト事故を防ぎたい

## この手順でやること

- billing account を確認する
- 月額予算を 1 本作る
- しきい値通知を入れる
- 作成後に必ず確認する

## 先に知っておくと楽なこと

- `budget`
  - 課金の上限そのものではない
  - 「この金額に近づいたら通知する」ための設定
- `threshold`
  - 何% 使ったら通知するか
- 今回の目的
  - ハッカソン中の使いすぎを早めに気づくこと

## 1. billing account を確認する

```bash
gcloud billing accounts list
```

見るポイント:

- `OPEN` の billing account がある
- `ACCOUNT_ID` を控える

例:

```bash
export BILLING_ACCOUNT_ID="000000-111111-222222"
```

設定後に必ず確認する追加コマンド:

```bash
gcloud billing accounts list \
  --filter="OPEN=True" \
  --format="table(name,displayName,open)"
```

合格条件:

- 対象 billing account が 1 件以上見える
- `open` が `True` になっている

## 2. まず決める値

最初はシンプルでよい。

推奨:

- 月額予算: `10000 JPY`
- 通知しきい値:
  - `0.5` = 50%
  - `0.8` = 80%
  - `1.0` = 100%

例:

```bash
export BUDGET_NAME="tech-event-royale-dev-budget"
export BUDGET_AMOUNT="10000JPY"
export PROJECT_ID="tech-event-royale-dev"
```

## 3. project を対象にした予算を作る

```bash
gcloud billing budgets create \
  --billing-account="${BILLING_ACCOUNT_ID}" \
  --display-name="${BUDGET_NAME}" \
  --budget-amount="${BUDGET_AMOUNT}" \
  --calendar-period=month \
  --filter-projects="projects/${PROJECT_ID}" \
  --threshold-rule=percent=0.5 \
  --threshold-rule=percent=0.8 \
  --threshold-rule=percent=1.0
```

これは何をしているか:

- 対象 billing account の下に budget を 1 本作る
- 毎月リセットされる月次予算にする
- `PROJECT_ID` だけを対象にする
- 50% / 80% / 100% で通知する

補足:

- `10000JPY` のように通貨付きで指定できる
- `projects/${PROJECT_ID}` の形で project を絞る

## 4. 作成後に一覧で確認する

```bash
gcloud billing budgets list \
  --billing-account="${BILLING_ACCOUNT_ID}"
```

設定後に必ず確認する追加コマンド:

```bash
gcloud billing budgets list \
  --billing-account="${BILLING_ACCOUNT_ID}" \
  --format="table(name,displayName,budgetFilter.projects,specifiedAmount.units)"
```

合格条件:

- `displayName` に `${BUDGET_NAME}` が見える
- `budgetFilter.projects` に `projects/${PROJECT_ID}` が入っている
- 金額が期待どおりになっている

## 5. 詳細を確認する

まず budget ID を確認する。

```bash
gcloud billing budgets list \
  --billing-account="${BILLING_ACCOUNT_ID}" \
  --format="value(name)"
```

例:

```bash
export BUDGET_ID="billingAccounts/000000-111111-222222/budgets/abc123"
```

詳細確認:

```bash
gcloud billing budgets describe "${BUDGET_ID}"
```

設定後に必ず確認する追加コマンド:

```bash
gcloud billing budgets describe "${BUDGET_ID}" \
  --format="yaml(displayName,specifiedAmount,thresholdRules,budgetFilter)"
```

合格条件:

- `displayName` が期待どおり
- `specifiedAmount` が `10000 JPY` 相当
- `thresholdRules` に 3 本入っている
- `budgetFilter.projects` が対象 project のみ

## 6. 最小構成のおすすめ

ハッカソン用途なら、最初はこれで十分。

- `display-name`
  - `tech-event-royale-dev-budget`
- `budget-amount`
  - `10000JPY`
- `calendar-period`
  - `month`
- `threshold-rule`
  - `0.5`, `0.8`, `1.0`

理由:

- 50% で早めに気づける
- 80% で本気の警戒ができる
- 100% で上限超えを見落としにくい

## 7. よくあるつまずき

### `billing budgets create` が失敗する

- billing account ID が違う
- billing account への権限がない
- `OPEN` ではない account を使っている

### 予算は作れたが project が絞れていない

- `--filter-projects="projects/${PROJECT_ID}"` の形式が崩れている
- `PROJECT_ID` ではなく project number を入れていないか確認する

### 通貨エラーが出る

- billing account の通貨と違う可能性がある
- まず `10000` のように通貨なしで試す方法もある

## 8. 最後にまとめて確認する

```bash
gcloud billing accounts list \
  --filter="OPEN=True" \
  --format="table(name,displayName,open)"

gcloud billing budgets list \
  --billing-account="${BILLING_ACCOUNT_ID}" \
  --format="table(name,displayName,budgetFilter.projects,specifiedAmount.units)"

gcloud billing budgets describe "${BUDGET_ID}" \
  --format="yaml(displayName,specifiedAmount,thresholdRules,budgetFilter)"
```

最終合格条件:

- `OPEN` の billing account が確認できる
- budget 一覧に対象 budget がある
- 詳細で project / 金額 / threshold が期待どおり

## 9. この手順の完了条件

- [ ] billing account を確認した
- [ ] 月額予算を作成した
- [ ] 50% / 80% / 100% の threshold を入れた
- [ ] 一覧で確認した
- [ ] 詳細で確認した

ここまで終わったら、`infra/README.md` の `Budget Alert を作る` をチェックしてよい。
