# Uber Direct連携

## 最初に実装する連携

初期連携は以下の3つです。

```text
配送見積もりを作成
配送を作成
配送状態の更新を受け取る
```

配送可否、見積もり、配送作成、配送状態にはUber DirectのAPIを使います。配送状態の情報源は、Uber DirectのWebhookまたはAPIレスポンスとします。

正確なエンドポイントとリクエスト形式は、実装時点のUber Direct公式ドキュメントに従って実装します。API項目を推測で作ってはいけません。

## 予約配送と法人注文の待機

Uber Directは当日配送だけではありません。2026-09-04に日本語版の公式[配達時間帯ガイド](https://developer.uber.com/docs/deliveries-jp/guides/delivery-window)を確認したところ、ASAPと予約配送があり、`pickup_ready_dt`、`pickup_deadline_dt`、`dropoff_ready_dt`、`dropoff_deadline_dt`によって最大30日先の配送時間帯を指定できます。

法人注文では、決済済み注文を無条件に当日まで待機させません。希望配送日時がproviderの予約可能期間内に入り、店舗の配送依頼方針を満たした時点で、新しい見積もりを取得して予約配送を作成します。30日より先の注文は、自社側の`delivery_request_at`まで待機します。キャンセルリスクを考慮して前日・当日まで待つ運用も選べますが、Uber Directの制約として固定しません。

予約配送の利用可否、時間枠、荷物量、料金、変更・キャンセル条件は、日本向けの契約・地域・アカウントでTest modeと担当者確認を行います。公式仕様だけを根拠にproductionで利用可能とみなしません。

## 配送見積もりの実装状況

2026-08-26に公式の[Get Started](https://developer.uber.com/docs/deliveries/get-started)、[Authentication](https://developer.uber.com/docs/deliveries/guides/authentication)、[FAQ](https://developer.uber.com/docs/deliveries/faq)を再確認し、次を実装しています。

- OAuth 2.0 client credentialsと`eats.deliveries` scopeを使い、tokenを期限直前まで再利用する。
- `POST /v1/customers/{customer_id}/delivery_quotes`へ構造化した集荷先・配送先を送る。
- 希望配送日時を`dropoff_ready_dt`として送り、Uberのquote ID、金額、通貨、取得・失効日時をサーバー側で検証する。
- 店舗の集荷先は`stores`の信頼済み設定から取得し、ブラウザから受け取らない。
- 公開レスポンスには内部store ID、Uber quote ID、Uberの生レスポンスを含めない。

必要な秘密設定は`UBER_DIRECT_CUSTOMER_ID`、`UBER_DIRECT_CLIENT_ID`、`UBER_DIRECT_CLIENT_SECRET`です。いずれもブラウザへ公開しません。実credentialを使ったtest mode疎通は未実施です。

## 配送作成adapterの実装状況

2026-09-02に公式の[Get Started](https://developer.uber.com/docs/deliveries/get-started)、[FAQ](https://developer.uber.com/docs/deliveries/faq)、[Changelog](https://developer.uber.com/docs/deliveries/changelog)を再確認し、外部副作用をRoute Handlerへ接続する前段として次を実装しています。

- `POST /v1/customers/{customer_id}/deliveries`へ、再見積もりで得たquote IDを送る。
- 見積もり時と同じ形式の構造化住所、店舗・顧客の連絡先、商品名と数量を送る。
- 自社配送IDを安定した`external_id`、公開注文番号を`manifest_reference`として送る。
- provider delivery ID、quote ID、配送原価、通貨、集荷・配達予定日時を型付き結果へ変換する。
- quote ID不一致、負数料金、不正な日時、想定外statusを成功扱いしない。
- providerの生エラー本文をapplication利用者へ露出しない。

配送作成adapterはまだ管理APIから呼び出していません。実際の配送依頼には、店舗の配達員向け名称・電話番号、準備完了時の再見積もり、timeout後の照合を接続する必要があります。不明な店舗情報を仮置きしたまま実配送を発生させません。

DB上の配送予約は実装済みです。外部送信前に安定した自社配送IDを確保し、同じ冪等keyの再実行へ`should_execute: false`を返します。provider結果は`success`、明確な`rejected`、送信後切断などの`ambiguous`へ分離します。`ambiguous`は照合が終わるまで新しい配送依頼を拒否し、結果不明を通常の再試行で二重配送へ変えません。予約・成功・失敗RPCはservice role専用で、activeな店舗membershipとhuman actorをDBでも再検証します。

application use caseもDB予約とproviderへ接続済みです。予約に失敗した場合はproviderを呼ばず、予約済みoperation IDだけをUberの`external_id`として使用します。明確なprovider拒否だけを`rejected`とし、通信切断、不正な成功応答、provider成功後のDB確定失敗は`ambiguous`として記録します。結果記録自体に失敗しても元のエラーを隠さず、予約は未解決のままfail-closedに残します。

## Webhook受信の実装状況

2026-09-02に公式の[Webhooks Overview](https://developer.uber.com/docs/deliveries/guides/webhooks)と[Delivery Status Notification](https://developer.uber.com/docs/deliveries/direct/api/webhook-dapi-statuschanged)を再確認し、署名検証、event parser、Route Handler、durable inboxを実装しています。

- JSON parse前のraw bytesに対し、専用signing keyを使ったHMAC-SHA256を計算する。
- `x-uber-signature`と、公式が配送status webhookで認める`x-postmates-signature`を検証する。
- 比較にはconstant-time比較を使い、不正hex、改ざん、Unicode escapeの変換、不正UTF-8を拒否する。
- `event_id`、ミリ秒の`event_time`、`dapi.status_changed`のprovider delivery ID、自社`external_id`、statusを厳格に検証する。
- 未知event typeは配送状態として解釈せず、安全な`ignored` eventへ変換する。
- payload本文は保存せず、既存方針どおりSHA-256 hashだけを生成する。
- 署名検証済みのstatus eventだけをservice role専用RPCへ渡し、`event_id`で原子的に重複排除する。同じIDで内容が変わる再送は受理しない。
- 自社の配送operation IDとUber delivery IDの両方を照合する。配送作成transactionよりWebhookが先着した場合は5xxで再送を促し、同一payloadの再送時に照合できれば受信状態へ回復する。
- durable receiptが完了する前には2xxを返さない。本文サイズを256 KiBに制限し、未知eventは状態へ適用せず2xxで終了する。

署名鍵はOAuth client secretと共用せず、Uber Direct DashboardでWebhookごとに表示される`UBER_DIRECT_WEBHOOK_SIGNING_KEY`をserver-sideだけに設定します。受信箱から配送状態へ適用するworker、provider event時刻が逆転した場合の規則、`FAILED`やreturn配送の業務状態mappingは先方確認なしに追加しません。

## 開発中のローカルFake provider

Uber Directには実配送を発生させないTest modeがありますが、利用にはUber Directアカウントとcredentialsが必要です。開発者だけでは登録準備のハードルが高いため、アカウントを準備できるまでのローカル開発と自動テストでは、公式ドキュメントで確認できる契約を自社のprovider interface上に再現したFake providerを使います。

Fake providerは実配送サービスの代替ではなく、注文フローと自社側の失敗処理を先に検証するためのものです。`DELIVERY_QUOTE_PROVIDER=fake`で選択し、`FAKE_DELIVERY_QUOTE_SCENARIO`で次のシナリオを決定的に再現します。

- `success`: 850 JPYで15分有効のquote ID、取得日時、有効期限を返す。
- `unserviceable`: 入力は妥当だが対象住所へ配送できない結果を返す。
- `provider_unavailable`: 一時的な外部障害として扱える失敗を返す。
- `expired`: 発行時点ですでに失効した見積もりを返し、見積もり境界の期限検証を確認する。

配送作成側は`DELIVERY_PROVIDER=fake|uber_direct`で選択します。未指定時は`DELIVERY_QUOTE_PROVIDER`と同じproviderを使います。`FAKE_DELIVERY_SCENARIO`は`success`、`rejected`、`provider_unavailable`を提供し、同じ`external_id`の再実行では同じFake delivery IDを返します。

provider未指定時は非productionでFake、productionでUber Directを選びます。production環境でFakeを明示しても、設定ミスを実配送成功として扱わないよう起動時または利用時に明示的に失敗させます。Fakeの応答に実顧客情報、実credential、実在するUberの外部IDを使いません。

Fakeで確認できるのは、自社APIの入力検証、金額snapshot、期限、エラー変換、再試行、注文フローです。Uber Directとの実際の契約は再現しきれないため、アカウントを準備できた段階で公式Test modeを使い、少なくとも次を最終確認します。

- OAuth認証、scope、customer IDと各endpointへのアクセス
- Uber側の住所解釈とgeocoding、配送可否
- 実際の見積額、通貨、期限、地域固有の制約
- 配送作成とRobo Courier等による状態遷移
- Webhookの署名、payload、再送、順序を含む契約

公式Test modeの契約確認が完了するまで、Fakeのテスト成功をUber Direct連携完了の根拠にはしません。Production credentialsや実店舗情報を得るために、開発者が虚偽の店舗情報で登録することもしません。

## 保存するデータ

利用可能かつ有用な範囲で、少なくとも以下を保存します。

```text
order_id
uber_quote_id
uber_delivery_id
delivery_fee
delivery_status
estimated_pickup_time
estimated_dropoff_time
```

送料は固定ではありません。距離、地域、需要、サービス条件などによって変わる可能性があります。

## 運用上の安全策

配送作成は必ず成功するとは限りません。冪等性と外部IDの永続化により、再試行で同じ注文に2件目の配送を作成しないようにします。失敗した依頼は、店舗担当者が対応できる状態で保持します。

## Checkout見積もりと配送作成時の再見積もり

Uber Directの見積もりは現在15分で失効します。[Uber Direct FAQ](https://developer.uber.com/docs/deliveries/faq)

MVPでは決済後に店舗が商品を準備し、準備完了後に手動で配送を依頼するため、Checkout時の見積もりを配送作成時まで保持して再利用できません。次の二つを分けます。

- Checkout用見積もり: 顧客が送料を確認し、注文金額を確定するために使う。Checkout開始時に期限と配送先を検証し、顧客請求送料を注文へ固定する。
- 配送作成用見積もり: 店舗がRequest Deliveryを実行した時点で同じ配送先と配送windowを使って再取得し、直ちに配送作成へ使う。

配送作成時の実費は注文時の顧客請求送料と別に保存します。差額があっても決済済みの顧客請求額は変更せず、店舗側の配送原価差として記録します。再見積もりまたは配送作成に失敗した場合は、注文を店舗が対応できるproblem状態に保ちます。
