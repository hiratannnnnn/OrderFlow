# 外部provider契約テスト

Fake providerは自社フローの検証用であり、StripeやUber Directの公式契約を確認した証拠にはしません。通常CIでは出典付きの匿名化fixtureを使い、実networkを使う公式test mode smokeは手動workflowへ分離します。

## オフラインfixture

fixtureは`test/fixtures/provider-contracts`に置き、`pnpm test`から毎回検証します。それぞれに次を含めます。

- providerと契約名
- 公式資料のURL
- 最終確認日
- 匿名化・縮約方法

fixtureにはsecret、実顧客情報、実店舗住所、実provider IDを入れません。adapterが利用しない巨大な公式response全体をsnapshotせず、未知fieldを許容できることが分かる最小の公式shapeを残します。fixtureを更新するときは、根拠URLと確認日を同じ変更で更新し、単にテストを通すために期待値を追従させません。

現在は以下を固定しています。

- Stripe Checkout Session作成の正常response
- Uber Directのquote・delivery正常response
- Uber Directの`403 customer_blocked`、429、500分類
- Uber Directの`dapi.status_changed` payload

## 公式test mode smoke

GitHub Actionsの`Provider contract` workflowを手動実行し、対象providerを選びます。通常PRのrequired checkや定期実行には含めません。実行にはGitHub Environment `provider-test`の承認とsecretが必要です。

Stripe:

```text
STRIPE_SECRET_KEY=sk_test_...
```

`sk_test_`以外は開始前に拒否します。run固有の冪等keyで100 JPYのCheckout Sessionを1件作り、成功・検証失敗のどちらでも取得できたSession IDだけをexpireします。顧客メールは`.invalid`です。

Uber Direct:

```text
UBER_DIRECT_CLIENT_ID
UBER_DIRECT_CLIENT_SECRET
UBER_DIRECT_CUSTOMER_ID
UBER_DIRECT_SMOKE_PICKUP_ADDRESS_JSON
UBER_DIRECT_SMOKE_DROPOFF_ADDRESS_JSON
```

住所JSONは通常の`DeliveryAddress`契約で検証します。smokeはOAuthとquote作成だけを実行し、配送依頼は作りません。日本で座標が必要かは担当者へ確認し、必要な場合は住所JSONへ緯度・経度を同時に設定します。

credentialや住所が欠けた場合はskipや成功にせず、どの設定が足りず公式smokeを実行できなかったかを明示して失敗します。出力へsecretや住所JSONを表示しません。

## ローカル実行

対象のtest用環境変数をshellへ安全に設定したうえで、次のどちらかだけを実行します。

```bash
pnpm test:provider:stripe
pnpm test:provider:uber-direct
```

本番credentialでは実行しません。失敗時はprovider、contract、安定した自社error code、実行日時だけを記録し、request body、認証header、顧客情報をIssueやartifactへ貼り付けません。
