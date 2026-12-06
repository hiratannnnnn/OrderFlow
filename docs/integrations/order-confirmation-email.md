# 注文受付メール連携

## 現在の実装範囲

注文受付メールは外部業者固有のSDKから分離し、構造化したprovider契約で扱います。2026-09-05時点では実業者を未選定のため、nonproduction専用Fake provider、worker use case、Bearer認証付きの`GET /api/cron/order-confirmations`、管理注文詳細の再送操作までを実装しています。productionでFakeを選択した場合はfail-closedで拒否します。

実providerは[#29](https://github.com/hiratannnnnn/orderflow/issues/29)で選定します。現時点の第一候補はResendです。注文メールはAPI、Supabase AuthはSMTPを使用でき、どちらも同じ事業者所有の送信subdomainで認証できます。人が読む問い合わせ・返信には先方の既存業務メールを使い、アプリの自動送信基盤には使用しない方針案です。アカウントと情報の分担は[先方にご用意いただくサービスと情報](../client-service-onboarding.md)を参照してください。

workerは次の順序で処理します。

1. outbox jobをlease付きでclaimする。
2. access grant IDとserver secretから平文tokenをメモリ内で導出し、DBにはhashだけを登録する。
3. provider呼び出し直前にleaseを更新する。
4. access grant IDを冪等キーとして注文受付メールを送る。
5. 送信成功後に新しいメールaccessを有効化し、以前のメールaccessだけを失効する。
6. outbox jobを完了する。

この順序により、送信前の失敗では旧リンクを維持します。送信後にDB応答が失われた場合はjobを再取得し、同じtokenと冪等キーで再試行します。実providerも同じ冪等キーを受け付けることを採用条件にします。

providerへ渡す値は、宛先メールアドレス、公開注文参照、access URL、有効期限、冪等キーだけです。住所、電話番号、注文内部ID、平文token単体、任意の例外本文はoutbox payloadや監査metadataへ保存しません。

## 明示的な再送

`enqueue_order_confirmation_resend`はservice role専用RPCです。対象店舗の有効な管理membershipをactor user IDで再検証し、confirmedまたはcompletedの注文だけを対象に、新しいoutbox jobとaccess grantを同一transactionで作ります。同じrequest IDの再試行は同じ結果を返し、別注文へのrequest ID流用と、activeな確認メールjobがある間の追加再送を拒否します。`processing`は最終試行でattempt countが上限に達していてもactiveです。送信が完了するか、lease回収によってterminalな`failed`へ移るまで次の再送は作りません。outboxにはorder ID、access grant ID、再送request IDだけを保存し、監査にはactorとrequest IDを残します。

新しいgrantの作成だけでは旧メールlinkを失効しません。workerが新しいメールを送信し、そのgrantを有効化できた時点で旧`email_link`だけを失効します。Checkout cookieに対応する`checkout_session` tokenは維持します。管理APIはSupabase Authの検証済みsessionからactor user IDを取得し、user sessionのRLSとservice-role RPCの両方でactive membershipを検査します。ブラウザ入力のactor IDは受け付けません。

Playwright E2Eは、初回worker完了、実Magic Link管理ログイン、画面からの再送、同じrequest IDのreplay、再送worker完了を実DBで通します。再送予約時点では旧メールlinkが有効なまま、送信成功後は旧メールlinkだけが失効し、Checkout tokenが維持されることを独立したSQL観測で確認します。jobとactor監査が一件だけで、outbox payloadに顧客メールがないことも固定します。

## ローカルFake

```text
ORDER_CONFIRMATION_EMAIL_PROVIDER=fake
FAKE_ORDER_CONFIRMATION_EMAIL_SCENARIO=success
ORDER_EMAIL_ACCESS_TOKEN_SECRET=<32 byte以上の独立したランダム値>
CRON_SECRET=<16 byte以上の独立したランダム値>
```

`FAKE_ORDER_CONFIRMATION_EMAIL_SCENARIO`は次を受け付けます。

- `success`: access grant IDから決定的なmessage IDを返す。
- `provider_unavailable`: `EMAIL_PROVIDER_UNAVAILABLE`を返し、workerのbackoff対象にする。

Fakeは実際のメールを送りません。本文レンダリング、送信ドメイン認証、bounce、complaint、配信Webhookは実provider選定後に検証します。

## secretの運用

`ORDER_EMAIL_ACCESS_TOKEN_SECRET`はSupabaseや外部providerのcredentialと共有しない専用secretです。同じjobの再試行で同じtokenを導出するため、未完了の注文受付メールjobがある間は値を変更しません。rotation手順は、未完了jobをdrainしてから切り替えるか、access grantにkey versionを記録する方式を実provider導入前に確定します。値をGit、ログ、outbox、テストfixtureへ保存しません。

## 未実装

- productionでworkerを起動するschedule
- 実メールproviderとテンプレート
- bounce・complaint・配信状態Webhook
- lease喪失、送信後のDB障害、provider再試行、secret rotationの運用試験
