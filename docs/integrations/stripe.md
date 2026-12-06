# Stripe連携（決済プロバイダー候補）

Stripeは決済プロバイダーの第一候補です。アプリケーション側は決済プロバイダーの境界を抽象化し、Stripeを必須依存にはしません。

2026-08-28にStripe公式の[Checkout Session作成](https://docs.stripe.com/api/checkout/sessions/create)、[冪等リクエスト](https://docs.stripe.com/api/idempotent_requests)、[Checkout fulfillment](https://docs.stripe.com/checkout/fulfillment)を確認しました。実adapterでは`POST /v1/checkout/sessions`を`mode=payment`、信頼済みの金額から作るline items、`success_url`、内部注文・決済IDだけのmetadataで呼び出します。StripeへのPOSTには決済IDから決定的に作った冪等キーを使い、同じキーへ異なるparameterを送ってはいけません。

Checkout開始のprovider interface、非production限定Fake、Stripe SDKを使ったSession作成adapter、署名検証付きWebhookを実装済みです。`PAYMENT_CHECKOUT_PROVIDER=stripe`ではserver-sideの`STRIPE_SECRET_KEY`を必須とし、Webhook endpointは独立した`STRIPE_WEBHOOK_SECRET`を必須とします。productionでFakeを選ぶと拒否します。Stripe sandboxでの実疎通は未実施です。

Webhook endpointは`POST /api/webhooks/stripe`です。`checkout.session.completed`、`checkout.session.async_payment_succeeded`、`checkout.session.async_payment_failed`、`checkout.session.expired`だけを購読します。raw bodyを変更せずStripe SDKへ渡し、署名検証後にSession ID、PaymentIntent ID、metadataの注文・決済ID、金額、通貨、支払い状態を検証します。DBにはraw payloadを保存せずSHA-256 hashだけを保存します。

## 推奨フロー

```text
アプリケーション
   ↓
バックエンドがStripe Checkout Sessionを作成
   ↓
顧客がStripe上で支払いを完了
   ↓
Stripe Webhook
   ↓
バックエンドがPaymentを支払い済みに更新
```

Stripeの秘密鍵をブラウザへ公開してはいけません。クレジットカード番号、セキュリティコード、磁気ストライプ情報などのカード情報を、自社のブラウザ、バックエンド、データベースで取得・保存・処理してはいけません。カード入力はStripe Checkoutへ委任します。フロントエンドのリダイレクトだけで支払い成功と判断せず、Stripeのサーバー側の仕組みで検証します。

`success_url`への遷移は表示開始のきっかけに限り、fulfillmentと支払い確定はWebhookで行います。Webhookでは対象Sessionの`payment_status`、金額、通貨、metadataの注文・決済IDを検証してから、既存の冪等な決済結果RPCへ接続します。

## 保存するデータ

必要に応じて、少なくとも以下を保存します。

```text
order_id
stripe_checkout_session_id
stripe_payment_intent_id
payment_status
amount
currency
```

Webhook処理は、重複イベント、順不同イベント、再送、一時的な障害に耐える必要があります。ハンドラーを冪等にし、後からStripeとの状態照合ができるだけの外部識別子を記録します。

同じevent IDとpayloadはduplicateとして副作用なしで受理し、同じevent IDの異payloadは拒否します。適用済みイベントより古いイベントと、paid後のfailedイベントは状態を巻き戻さずignoredにします。処理失敗はinboxへerror codeと試行回数だけを残して5xxを返し、Stripeの再送で同じ行を再処理します。

## 保存しない情報

以下は自社システムで取得・保存しません。

- クレジットカード番号（PAN）
- セキュリティコード（CVC / CVV）
- 有効期限などのカード認証情報
- 磁気ストライプ情報
- 生の決済手段情報

自社で保存するのは、注文に紐づくStripeの外部ID、決済状態、金額、通貨など、運用と照合に必要な参照情報だけです。
