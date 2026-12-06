# バックエンド実装方針

> **2026-09-08更新:** 現在のコードと既存設計を説明する文書です。ホスティングはCloud Run東京を[#47](https://github.com/hiratannnnnn/orderflow/issues/47)、電話・注文メール・カード決済の順序は[#48](https://github.com/hiratannnnnn/orderflow/issues/48)で検証中です。両Issueの確定前に、Vercel固有の記述や既存の決済順序を将来の確定仕様とはみなしません。

このドキュメントは、注文・決済・配送・管理者機能を支えるバックエンドの責務と業務上の境界を定義します。Next.js App Routerを採用し、Vercelへデプロイします。技術基盤の現在地は [作業コンテキスト](context.md)、具体的な技術選択と実装順序は [実装方針と技術決定](implementation-decisions.md) を参照し、業務上の責務、状態、データの扱いはこの文書を基準にします。

## 1. 基本方針

- バックエンドはNext.jsのRoute Handlers / Server Functionsを、Vercel Functionsとして実行する。
- ブラウザから送られた価格、合計、状態、権限をそのまま信頼しない。
- 決済プロバイダーとUber Directの秘密APIはバックエンドからだけ呼び出す。
- Supabase PostgreSQLを自社アプリケーション状態の永続ストアとする。
- 決済状態は採用した決済プロバイダー、配送状態はUber Directを正とし、自社DBには外部IDと業務上必要な状態を保存する。
- 1つのリクエストを短時間で完了させる処理と、再試行・照合が必要な非同期処理を分ける。
- UIの都合で業務ルールを緩めず、業務ルールをAPIとドメイン層に置く。

Vercel Functionsは、受信したリクエストごとにサーバー側処理を実行する仕組みで、常駐プロセスを管理する構成ではありません。[Vercel Functions公式](https://vercel.com/docs/functions)

## 2. システム境界

```text
顧客ブラウザ / 店舗ブラウザ
          ↓ HTTPS
Vercel上のバックエンド
  ├─ ドメインロジック
  ├─ API / Server Actions
  ├─ 決済プロバイダーWebhook
  ├─ Uber Direct Webhook
  ├─ 認証・権限確認
  └─ 外部サービスクライアント
       ├─ Supabase PostgreSQL / Storage
       ├─ 決済プロバイダー（Stripeを第一候補）
       └─ Uber Direct
```

### バックエンドの責務

- 商品・メニューの公開状態を判定する
- 商品価格をデータベースから取得して合計を計算する
- 配送先に対するUber Direct見積もりを取得する
- 注文と注文商品のスナップショットを作成する
- 決済プロバイダーのホスト型決済セッションを作成する
- 決済プロバイダーのWebhookを検証し、決済状態を更新する
- Uber Directへの配送依頼を作成する
- Uber Direct Webhookを検証し、配送状態を更新する
- 顧客の注文状況へ返してよい情報を整形する
- 管理者の認証・権限を確認する
- 重複、再送、失敗、照合を処理する

### バックエンドがしないこと

- カード情報の取得・保存・処理
- ブラウザから受け取った金額の無検証利用
- ブラウザからの直接決済プロバイダー秘密API呼び出し
- ブラウザからの直接Uber Direct API呼び出し
- 配達員のマッチングや配送ロジックの自作
- UIコンポーネント内への業務ルールの埋め込み

## 3. API境界（案）

以下は業務API実装時の候補です。ヘルスチェックにはRoute Handlerを採用済みですが、各用途でのRoute Handlers / Server Functions / Server Actionsの使い分けは実装時に確定します。

| 用途 | メソッド / パス案 | 認証 | 主な責務 |
| --- | --- | --- | --- |
| 公開メニュー | `GET /api/stores/:storeSlug/menu` | 不要 | 公開中かつ販売可能な商品を返す |
| 配送見積もり | `POST /api/stores/:storeSlug/delivery-quotes` | ゲスト可 | 住所を検証し、見積もりを取得・保存する |
| 注文・Checkout作成 | `POST /api/stores/:storeSlug/checkouts` | ゲスト可 | 価格を再計算し、注文と決済セッションを冪等に作る |
| 注文access確立 | `GET /orders/:publicReference/access?token=...` | 注文トークン | 期限・失効を検証し、HttpOnly cookieを設定してclean URLへ遷移する。GETではtokenを消費しない |
| 注文状況 | `GET /api/orders/:publicReference` | 注文cookie | 顧客へ公開可能な状態だけを返す |
| 決済Webhook | `POST /api/webhooks/stripe` | 署名検証 | 決済イベントを冪等に処理する |
| Uber Webhook | `POST /api/webhooks/uber-direct` | 署名検証 | 配送状態イベントを冪等に処理する |
| 管理メニュー | `GET/POST /api/admin/stores/:storeId/products`、`PATCH /api/admin/stores/:storeId/products/:productId`、`PATCH /api/admin/stores/:storeId/products/order` | 管理者 | 実装済み。全商品一覧、追加・編集、現行価格、公開・販売状態、表示順の原子的な一括更新 |
| 管理商品画像 | `POST/DELETE /api/admin/stores/:storeId/products/:productId/image` | 管理者 | 実装済み。5MiB以下のJPEG・PNG・WebPを検証し、非公開Storageへの保存、DB参照更新、旧object cleanupを行う |
| 公開商品画像 | `GET /api/product-images/:storeId/:productId/:objectName` | 不要 | 実装済み。許可したobject pathだけを非公開Storageから同一オリジン配信する |
| 管理注文 | `GET /api/admin/stores/:storeId/orders`、`GET /api/admin/stores/:storeId/orders/:orderId` | 管理者 | 実装済み。店舗運用に必要な注文一覧・詳細を取得する |
| 調理状態変更 | `POST /api/admin/stores/:storeId/orders/:orderId/preparation` | 管理者 | 実装済み。paid・confirmedを再検証して準備状態を進める |
| 配送状態の手動記録 | `POST /api/admin/stores/:storeId/orders/:orderId/delivery` | 管理者 | 実装済み。paid・confirmed・readyを再検証し、発送済み・配達済みへ冪等に進める。配送レコード未作成時は`manual_admin`として記録する |
| 注文確認メール再送 | `POST /api/admin/stores/:storeId/orders/:orderId/confirmation-resend` | 管理者 | 実装済み。active jobとactorを検証して再送を予約する |
| 配送依頼 | 未確定 | 管理者 | 未実装。Uber Direct公式契約の確認後にAPIを確定する |

### API設計ルール

- 読み取りと状態変更をHTTPメソッドで分ける。
- 状態変更APIは、可能な限り冪等キーを受け付ける。
- APIはプロバイダー固有の生レスポンスをそのままブラウザへ返さない。
- 顧客向けレスポンスでは、内部ID、秘密情報、不要な顧客情報を隠す。
- すべてのエラーに、機械判定可能な `code` と追跡用の `request_id` を持たせる。

管理注文一覧・詳細は2026-08-27に実装しました。一覧は注文・調理状態filter、1〜50件、作成日時とUUIDを使うopaque keyset cursorで取得します。一覧のPIIは顧客名だけに絞り、連絡先と配送先は詳細でのみ返します。provider ID、token、tenant IDは返しません。applicationのmembership確認後、authenticated専用RPCも`auth.uid()`のactive membershipを再検証し、service roleやテーブル直接SELECTへ読み取りを広げません。

管理商品一覧・保存は2026-08-29に実装しました。読み取りはauthenticated専用RPCでactive membershipを再検証し、draft・sold out・archivedと現行価格、有効な税込税率を返します。作成・更新はsame-origin、strict JSON、本文hash付き冪等キーを検証し、service-role RPC内でもactorのactive membershipと店舗・税率境界を確認します。価格変更は既存の現行期間を閉じて新しい`product_prices`行を作り、注文済みsnapshotと価格履歴を壊しません。表示順の変更は全商品IDを一度に受け、店舗の商品集合との一致を確認してから連番へ正規化し、一transactionで更新・監査します。

エラー形式の案：

```json
{
  "error": {
    "code": "DELIVERY_QUOTE_UNAVAILABLE",
    "message": "現在この住所への配送見積もりを取得できません。",
    "request_id": "..."
  }
}
```

## 4. 主要なデータモデル

### Tenant / Store

現状でも複数店舗が存在するため、全データを店舗境界の内側に置きます。`Tenant` は事業者または契約単位、`Store` は商品を販売し準備する店舗単位です。`Product`、受注条件、価格・税ルール、`Order`、`Delivery`、管理者メンバーシップには `store_id` を持たせ、サーバー側の認可とRLSで店舗外のデータへアクセスできないようにします。

### Product

- `id`
- `name`
- `description`
- `content_quantity`（1セットに含まれる実商品個数）
- `currency`
- `image_path`
- `availability_status`（販売中、売り切れ、販売停止など）
- `publication_status`（下書き、公開、非公開など）
- `display_order`
- `options`（信頼済みoptionモデルを将来実装する場合。現行MVPの公開入力では受けない）
- `store_id`
- `created_at`
- `updated_at`

### Order

- `id`
- `store_id`
- `public_reference`（顧客表示用。連番だけにしない）
- `customer_name`
- `customer_email`
- `customer_phone`
- `delivery_address`
- `requested_delivery_at`
- `total_quantity`
- `acceptance_rule_snapshot`
- `order_status`
- `preparation_status`
- `subtotal`
- `provider_delivery_quote_amount`
- `customer_delivery_fee`
- `delivery_quote_id`
- `delivery_quote_expires_at`
- `total`
- `currency`
- `customer_access_token_hash`
- `created_at`
- `updated_at`

### OrderItem

- `id`
- `order_id`
- `product_id`（削除後も追跡できるよう参照を保持する方針を検討）
- `product_name_snapshot`
- `unit_price_snapshot`
- `quantity`（注文セット数）
- `content_quantity_snapshot`（注文時の1セット内容個数）
- `options_snapshot`
- `line_total`

商品を管理画面で編集しても、過去の注文の内容と金額が変わらないよう、注文時点のスナップショットを保存します。

商品optionの許可値と追加料金は未確定です。現行の公開Checkoutは任意のname/valueを受けず、注文作成RPCもitemを`product_id`と`quantity`だけに限定します。`options_snapshot`列と顧客・管理者向け出力は将来の信頼済みモデルおよび過去データとの互換性のため維持しますが、現在作る注文では空配列です。

### OrderAcceptanceRule（受注条件）

MVPでは部材別在庫をリアルタイム管理せず、希望配送までの時間と注文商品の合計個数で自動受付可否を判定します。初期値は店舗ヒアリングの結果に基づき、設定データとして管理します。

```text
store_id
lead_time_min_minutes
lead_time_max_minutes
max_total_quantity
effective_from
effective_until
```

1時間未満は受付不可、1時間以上24時間未満は30個まで、24時間以上48時間未満は80個まで、48時間以上はシステム上の上限なしとします。上限を超える場合はオンラインで注文・決済を確定せず、電話相談へ案内します。ルールは実績に応じて店舗が変更でき、注文には判定に使った値をスナップショット保存します。

`products.content_quantity`に1セットの内容個数を保持し、`orders.total_quantity`は注文セット数ではなく実商品の合計個数とします。注文明細の`quantity`はセット数のまま保持し、`order_items.content_quantity_snapshot`へ注文時の内容個数を保存します。受付判定はサーバーが商品マスタから計算するため、公開Checkout入力から内容個数を信用しません。

決済中の数量予約、同時注文時の上限判定、期限切れ時の解放は技術設計Issueで確定します。部材別在庫やシフト連動の受注能力計算はMVPへ含めません。

### PriceRule / TaxRule

価格と税率は設定データとして管理し、注文作成時に適用結果を保存します。商品価格の変更頻度はおおむね2〜3か月に1回ですが、予約変更や履歴表示の要否は追加確認します。

- 金額は浮動小数点ではなく、通貨の最小単位の整数で扱う。
- 税率と商品価格には適用開始日時・終了日時を持たせ、同一商品の価格期間重複をDBで拒否する。
- 税率ルールには地域、税率、税込み・税抜きの扱いを持たせる。
- MVPではJPYの税込価格を表示し、税額計算の端数は1円単位で四捨五入する。
- 注文には適用価格、税率、税額、送料、合計、計算ルールのバージョンを保存する。
- 税率をコードや環境変数に埋め込まない。

税率変更後も過去の注文を再計算しないようにします。具体的な税率は設定データとして管理します。

### 配送見積もりと顧客請求送料

MVPではUber Directの見積額を顧客へそのまま請求し、近距離と遠距離の送料を一律化しません。Uber Direct見積額と顧客請求送料は別項目として保存し、MVPでは両者を同額にするルールを適用します。

見積もり識別子、取得時刻、有効期限、通貨、配送先との対応を保存し、注文確定前にサーバー側で有効性を再検証します。注文には顧客が確認した確定送料をスナップショット保存します。

### CustomerIdentity

顧客はゲスト注文を基本とし、メールアドレスは注文受付メールのために保存します。LINE連携を明示的に選択した顧客だけ、`provider = line` とプロバイダー側のユーザー識別子を保存します。メールアドレスとの自動推測マージはせず、本人の連携操作を経た紐付けだけを許可します。カード情報や決済手段情報は保存しません。

### Payment

- `id`
- `order_id`
- `provider`
- `provider_checkout_id`
- `provider_payment_id`
- `status`
- `amount`
- `currency`
- `last_provider_event_id`
- `created_at`
- `updated_at`

カード番号、CVC/CVV、有効期限などは保存しません。

### Delivery

- `id`
- `order_id`
- `uber_quote_id`
- `uber_delivery_id`
- `status`
- `delivery_fee`
- `estimated_pickup_time`
- `estimated_dropoff_time`
- `last_uber_event_id`
- `last_synced_at`
- `failure_code`
- `failure_message`

### WebhookEvent / IdempotencyRecord

外部イベントを重複処理しないため、少なくとも以下のような記録を持ちます。

- `provider`
- `event_id`
- `event_type`
- `received_at`
- `processed_at`
- `processing_status`
- `payload_hash`（必要な場合）
- `error_message`

保存対象のペイロードには個人情報や決済情報が含まれ得るため、必要な範囲に限定します。

## 5. 状態遷移

### 注文

```text
pending_payment
  ↓ 決済プロバイダーで支払い確認
confirmed
  ↓ 配送完了
completed
```

途中で `cancelled` または対応可能なエラー状態へ遷移する可能性があります。

準備状態は注文状態から分けます。

`not_started -> preparing`と`preparing -> ready`はいずれも、注文が`confirmed`かつ決済が`paid`であることを前提にします。RPCとDB triggerの双方で検証し、同一状態へのreplayだけは監査を増やさないno-opとして返します。

管理者による調理状態変更は、Magic Link sessionから得たuser IDをRLSで店舗認可し、service-role RPCでもactive membershipを再検証します。clientがactorを指定する入力は設けません。

```text
not_started
  ↓ 店舗が準備開始
preparing
  ↓ 商品準備完了
ready
```

### 決済

```text
pending → paid
        ├→ failed
        ├→ refunded
        └→ partially_refunded
```

### 配送

```text
not_requested
  → delivery_requested
  → courier_assigned
  → pickup_in_progress
  → picked_up
  → delivering
  → delivered
```

### 監査主体

監査主体は、検証済み管理者のuser UUIDか、`webhook:*`・`cron:*`・`system:*`の名前空間付き識別子のどちらか一方を必須とします。状態変更RPCがtransaction-local contextへ主体を設定し、DB triggerがその値だけを記録します。`auth.uid()`への暗黙fallbackやactorなしの記録は行いません。

service roleには`audit_logs`への直接INSERT権限を与えず、監査は検証を持つsecurity-definer関数を通します。actionごとに許可するmetadataのkey・型と1KB上限をDBで制約し、現時点の状態変更は`from`と`to`だけを保存します。配送状態の変更も同じtrigger監査の対象です。

配送見積もりは `DeliveryQuote` で管理します。配送依頼はMVPでは店舗担当者の操作を起点とし、決済成功だけを理由に自動発行しません。

管理画面の「発送しました」「配達完了にする」は、現場で起きた事実を自社DBへ手動記録する操作です。Uber Directへの配送作成APIではありません。配送レコードがまだない開発・手動運用ではproviderを`manual_admin`として作成し、将来Uber Direct連携済みの配送では同じ業務状態を更新します。Uber Directを正とする通常運用では、配送作成とWebhook同期を別途実装して置き換えます。

## 6. 認証・認可

### 顧客

- 商品閲覧、カート、配送見積もり、ゲスト注文はログイン不要。
- 注文受付メールを送るため、MVPでは注文時のメールアドレス入力を必須とする。
- 注文状況は、推測困難な注文確認トークンを検証し、注文専用のHttpOnly cookieを設定してアクセスする。
- メールリンクは期限内で再利用可能とし、リンクscannerによる事前GETで無効化しない。再送成功時は以前のメールリンクだけを失効させる。
- Checkout用tokenとメールリンク用tokenを用途別に管理し、一方のrotationで他方を失効させない。
- トークンは平文保存せず、hash、用途、期限、失効、レート制限を管理する。
- 注文番号やメールアドレスだけで注文情報を検索できないようにする。
- トークンを含むURLからclean URLへ即時redirectし、API requestや通常の画面URLへトークンを残さない。
- access期限は希望配送日時の7日後までを最低限カバーし、最大30日先の予約が配送前に閲覧不能にならないようにする。
- 決済完了後、注文受付メールに注文状況ページへの安全なリンクを含める。
- メールリンクで許可するのは注文状況の読み取りだけとする。注文変更、キャンセル、返金などの状態変更には流用しない。
- 将来リンクから状態変更へ進む場合、GETは確認画面に限定し、明示的なPOSTと用途別のsingle-use credentialまたは再認証を要求する。
- LINE連携は任意とし、本人の明示的な連携操作を経た場合だけ、LINEのユーザー識別子を顧客情報へ紐付ける。

### 店舗管理者

- 管理画面は認証必須。
- 認証方式はSupabase AuthのメールMagic Link、PKCE、CookieベースのSSR sessionを採用する。数値コード入力と自己signupは提供しない。
- 認証後も、店舗境界を確認したうえで、メニュー編集、配送依頼などの権限をサーバー側で確認する。
- 管理者のロールはSupabase AuthとRLS、またはバックエンドの認可層で管理する。
- 返金や高リスク操作には再認証やMFAを追加できる構造にする。

### Webhook

- 採用した決済プロバイダーは署名検証を通過したイベントだけ処理する。
- Uber Directは署名検証を通過したイベントだけ処理する。
- Webhook URLを一般ユーザー向けAPIと同じ認証方式で保護しない。プロバイダーの署名を検証する。

## 7. 外部イベント処理

### 決済プロバイダー（Stripeを第一候補）

採用した決済プロバイダーのWebhookを支払い確認の正とします。Checkoutの成功ページだけを根拠に注文を支払い済みにしてはいけません。Stripeを採用する場合は、Stripeの公式ガイドに従ってWebhookを支払い確認に使い、同じイベントが複数回届く前提で処理します。[StripeのWebhook公式](https://docs.stripe.com/webhooks)

処理順序の案：

1. 生のリクエストボディと署名を受け取る。
2. 決済プロバイダーの署名を検証する。
3. 既処理のイベントIDか確認する。
4. 決済セッションまたは支払いオブジェクトを取得し、対象注文を特定する。
5. 決済状態と金額を検証する。
6. DBをトランザクション内で更新する。
7. 200系で応答する。

### Uber Direct

Uber Directの状態変更Webhookは、イベントID、状態、配送ID、詳細取得用の参照を含みます。イベントは再送・順不同になり得るため、イベントIDとイベント時刻を使って重複・古い状態を処理します。[Uber DirectのWebhook公式](https://developer.uber.com/docs/deliveries/direct/api/webhook-dapi-statuschanged)

処理順序の案：

1. 署名を検証する。
2. イベントIDの重複を確認する。
3. 自社注文と外部配送IDを対応付ける。
4. 必要ならUber Directの配送詳細を再取得する。
5. 最新状態だけをDBへ反映する。
6. 200系で早く応答する。

Webhook受信後の外部API再取得や重い副作用は、リクエストの応答と分離できる構造にします。

## 8. 画像アップロード

管理者が商品画像をアップロードするときの実装済みフロー：

```text
管理者ブラウザ
  ↓ 認証済みリクエスト
バックエンド
  ├─ MIME type / サイズ / 拡張子 / file signatureを検証
  ├─ 保存先パスを生成
  └─ Storageへのアップロード権限を確認
        ↓
Supabase Storage
        ↓
Product.image_pathを更新
```

画像の本体はDBに保存しません。service keyをブラウザへ渡さず、JPEG・PNG・WebPだけを許可し、上限は5MiBです。bucketは非公開とし、`storeId/productId/randomUUID.ext`へ保存します。新規objectの保存後にmembershipを再検証するservice-role RPCで`Product.image_path`を更新し、失敗時は新規objectを補償削除します。差し替え・削除では参照更新後に旧objectを削除します。公開メニューは内部pathを同一オリジンの画像routeへ変換します。

## 9. 失敗・再試行・照合

### 同期リクエストで処理するもの

- 商品一覧取得
- 注文作成
- 決済プロバイダーのCheckoutセッション作成
- 配送見積もり取得
- 管理画面の単純な更新

### 非同期または再試行可能にするもの

- 決済Webhook後の注文更新
- Uber Webhook後の状態同期
- 配送作成の再試行
- 古い画像の削除
- 決済プロバイダー / Uberとの照合
- 通知送信

### 注文受付メール

注文受付メールは決済確認後にバックエンドから送信します。メール送信の失敗で注文・決済を失敗扱いにはせず、送信状態と再試行状態を別に管理します。メール本文にはカード情報を含めません。

外部APIの失敗時には、注文を成功扱いにせず、`failure_code`、`failure_message`、再試行可能性を保存します。管理者が操作できる状態にし、同じ配送を二重作成しないようにします。

Vercel Functionsはリクエスト単位で動くため、長時間のワーカーが必要になった場合は、キュー、定期実行、外部ジョブ基盤などを別途選定します。

## 10. ログ・監視・個人情報

- 各リクエストに追跡用IDを付ける。
- Webhookの受信・検証・処理結果を記録する。
- カード情報、秘密鍵、注文確認トークンの平文をログに出さない。
- 顧客情報を含むログの保存期間を短くする。
- 管理者操作には、誰がいつ何をしたかを記録できるようにする。
- 外部APIのレスポンスをそのまま長期保存しない。

## 11. テスト方針

- 商品価格をブラウザから改ざんしても、サーバー側価格が使われる。
- 存在しない商品・非公開商品・売り切れ商品を注文できない。
- 同じ決済Webhookを2回処理しても注文が二重確定しない。
- 同じUberイベントを2回処理しても配送状態や副作用が重複しない。
- 古いUber状態が新しい状態を上書きしない。
- 支払い失敗時に準備・配送へ進まない。
- 配送作成失敗後に安全に再試行できる。
- 顧客が別注文の状態をトークンなしで取得できない。
- 管理者以外がメニューや注文を変更できない。
- カード情報がログ、DB、APIレスポンスに出ない。

## 12. 実装順序

実装済み・未実装を含む最新の順序は [開発ガイドの「実装順序と現在地」](development.md#実装順序と現在地) を正とします。この文書ではAPIとデータの設計方針を扱い、進捗表を重複管理しません。

## 13. 初期に決めるべきこと

ここでは、単なる運用設定ではなく、後から変更するとデータ移行、API変更、権限の再設計、または外部サービスとの契約変更が発生する事項だけを扱います。

### 決定済み

- 複数店舗・テナントを前提とし、全データに店舗境界を設ける。
- 顧客都合による決済後の注文変更、キャンセル、返金はMVPのセルフサービスとして提供しない。店舗都合の例外対応は追加確認する。
- 通貨はJPY、表示は税込み、税額の端数は1円単位で四捨五入する。
- 顧客請求送料はUber Directの見積額をそのまま使い、初期運用では一律化しない。
- 自動受付可否は希望配送までの時間と注文合計個数で判定し、上限超過は電話相談へ案内する。
- 注文時に連絡用電話番号を必須で取得する。
- 決済プロバイダーは抽象化し、Stripeを第一候補とする。Uber Directは原則必須とする。
- 顧客はゲスト注文を基本とし、メールアドレスとLINEユーザー識別子は明示的な連携時だけ紐付ける。

### 実装時に選べる詳細

- 採用する決済プロバイダーと、そのホスト型決済画面・Webhookの具体的な実装。
- 顧客情報の保存期間と匿名化の具体的な運用値。
- 予約の既定有効期限（決済プロバイダーのセッション期限と整合させる）。
- Uber Directの障害時に店舗が取る手動対応。

### 後から変更できる事項

営業時間、注文受付時刻、準備時間、メール配信サービス、画像の最大サイズ、UI、Node.jsやpnpmの細かなバージョン、認証メールの配信設定、ジョブ基盤などは、上の契約を壊さない設定または実装詳細として扱う。
