# 可変パラメータ台帳

最終更新: 2026-09-08

## 目的と読み方

この文書は、業務判断や運用実績で変わる値、技術上の安全値、外部サービス由来の制限を区別し、それぞれの正となる場所と変更方法を追跡する中央台帳です。値の意味や業務フローは各設計文書、実行時の最終的な挙動はコードとmigrationを正とします。

この台帳に記載されていない数値を、法人注文、キャンセル、返金、データ保持などの本番既定値として推測してはいけません。未決定値は未決定のまま関連Issueへ結び付けます。

### 共通ルール

- 日時はDBでは`timestamp with time zone`、HTTPではoffset付きISO 8601として扱う。店舗の営業時間や日付境界を表示・入力するときのtimezoneは`Asia/Tokyo`を第一候補とするが、店舗別timezoneの保存方法は未決定。
- 店舗・商品単位の業務設定はDB、deploymentとsecretは環境変数、入力防御やprotocol上の安全境界はcode、外部上限はprovider公式仕様を正とする。
- 価格、税額、送料、商品名、内容個数、受付判定など、注文後に変わってはいけない値は注文へsnapshotする。法人注文案の版、決済期限、キャンセル条件のsnapshot先は[#40](https://github.com/hiratannnnnn/orderflow/issues/40)で決める。
- 環境変数が未設定・不正な場合は起動時または利用時に拒否する。公開電話番号と公開店舗slugだけは、安全な準備中表示または導線非表示へfallbackする。
- 値を変更するときは、現在の正となる場所、過去注文への影響、監査要否、境界testを同じ変更で確認する。

## 業務上の可変設定

| Key | 現在値・許容範囲 | 適用範囲・正 | 変更・反映・監査 | Snapshot・fail-safe・追跡先 |
| --- | --- | --- | --- | --- |
| `store.order_acceptance_rules` | 開発fixtureは`[60, 1440)分: 30個`、`[1440, 2880)分: 80個`、`2880分以上: 上限なし`。60分未満は該当ruleなし | 店舗。`public.order_acceptance_rules`の有効期間付き行が正。個数は`quantity × content_quantity`の合計 | 現在は管理UIなし。migration／fixtureで設定。将来の変更role・承認・監査は[#40](https://github.com/hiratannnnnn/orderflow/issues/40)と[#1](https://github.com/hiratannnnnn/orderflow/issues/1)で決定。期間境界は`[開始, 終了)` | 個人向けオンライン注文の判定ruleを注文の`acceptance_rule_snapshot`へ保存。法人注文の製造可否はこの値で自動確定せず、電話後の人の判断を正とする |
| `product.price` / `tax_rule` | JPY整数、税率0〜10,000 basis points。価格変更頻度の想定は2〜3か月に1回 | 店舗・商品。`product_prices`と`tax_rules`の重複しない有効期間が正 | 管理商品API／画面。active membershipをapplicationとDBで検証し、actor監査。現在は即時変更 | 注文明細へ商品名、単価、税率、税額をsnapshot。予約変更、履歴表示、承認は[#1](https://github.com/hiratannnnnn/orderflow/issues/1) |
| `product.content_quantity` | 1〜10,000個／セット | 店舗・商品。`products.content_quantity`が正 | 管理商品API／画面、actor監査、即時反映 | 注文明細の`content_quantity_snapshot`へ保存。過去注文を変更しない |
| `product.publication` / `availability` / `display_order` | 公開状態、販売状態、表示順0〜1,000,000。並べ替えAPIは一度に1〜1,000件 | 店舗・商品。`products`が正 | 管理商品API／画面、actor監査、即時反映 | 注文済み明細には影響させない。未設定・非公開・販売不可は公開メニューから除外 |
| `store.delivery_pickup` | 正式な集荷住所、座標、provider store ID、配達員向け連絡先 | 店舗。`stores`の配送設定が正 | 現在は管理UIなし。先方承認情報を設定する。変更権限と監査は未決定 | 顧客入力やfixtureの実住所を正にしない。正式値と連絡先は先方待ち、[#9](https://github.com/hiratannnnnn/orderflow/issues/9) |
| `public.store_slug` | slug形式は3〜63文字の小文字英数字と単一hyphen区切り | deployment。`ORDERFLOW_PUBLIC_STORE_SLUG`が公開入口の正。DB上の実在公開店舗と一致させる | deploy権限者が環境変数を変更、deploy後に反映。application監査外 | 未設定・不正時は個人注文linkを非表示、法人動的routeは404。正式値と実環境確認は[#42](https://github.com/hiratannnnnn/orderflow/issues/42) |
| `public.phone` / `public.phone_hours` | 電話は正規化後10〜15桁。受付時間は表示文字列 | deployment。`ORDERFLOW_PUBLIC_PHONE`、`ORDERFLOW_PUBLIC_PHONE_HOURS`が正 | deploy権限者が変更、deploy後に反映。application監査外 | 電話が未設定・不正なら`tel:`を作らず準備中表示。正式値・営業時間外案内は[#42](https://github.com/hiratannnnnn/orderflow/issues/42)と[#38](https://github.com/hiratannnnnn/orderflow/issues/38) |
| `corporate.minimum_quantity` / `minimum_amount` / `lead_time` | 未決定 | 店舗。保存場所も未決定 | 決定者は先方の業務責任者。回答期限未定 | 仮値を実装しない。相談受付の案内値であり、製造可否の自動確定には使わない。[#40](https://github.com/hiratannnnnn/orderflow/issues/40) |
| `corporate.quote_expiry` / `payment_expiry` | 未決定 | 注文案version単位を予定 | 変更role、期限切れ時の製造枠、再送方法は未決定 | 送信時の版へsnapshotし、旧版と旧決済linkを無効化する方針。[#40](https://github.com/hiratannnnnn/orderflow/issues/40) |
| `corporate.price_adjustment` | 単価、値引き、送料の変更範囲・承認閾値は未決定 | 店舗・注文案versionを予定 | 操作role、理由、承認者、変更監査は未決定 | 公開APIから任意価格を受けない。送信版の金額をStripe決済額の正にする。[#40](https://github.com/hiratannnnnn/orderflow/issues/40)、[#41](https://github.com/hiratannnnnn/orderflow/issues/41) |
| `corporate.delivery_surcharge` | 顧客提示送料と配送時実費の差額ruleは未決定 | 店舗・注文案versionを予定 | 負担者、許容差、再承認条件は未決定 | 現行の個人注文はCheckout時のUber見積額を顧客請求送料としてsnapshot。[#40](https://github.com/hiratannnnnn/orderflow/issues/40) |
| `data_retention.*` | 相談、注文、監査、メール、放棄注文とも未決定 | 全体／tenant／店舗。保存・匿名化・cleanup先は対象dataごとに決める | 決定者、削除権限、契約終了時処理、回答期限は未決定 | 未決定の期間でcleanupを実行しない。[#28](https://github.com/hiratannnnnn/orderflow/issues/28) |
| `feature_request.*` | 要望本文の保持期間、閲覧role、通知先、状態公開は未決定 | 店舗。DBを受付記録の正とする案 | active membership、actor監査、通知失敗で受付を失わない方針 | 未決定値を残したまま本実装しない。[#45](https://github.com/hiratannnnnn/orderflow/issues/45) |

## 技術上の安全設定

| Key | 現在値・許容範囲 | 適用範囲・正 | 変更・反映・監査 | Snapshot・fail-safe・test |
| --- | --- | --- | --- | --- |
| `delivery_quote.request_window` | 現在時刻から1時間以上30日以内 | 全公開配送見積もり。`create-delivery-quote.ts`のcodeが正 | code変更とdeploy。業務・provider条件を確認して変更 | 範囲外は422。境界unit testあり。法人相談の製造可否とは別 |
| `delivery_quote.fake_ttl` | 成功時15分。架空住所markerは450／850／1,350円、その他850円 | development／testだけ。Fake provider codeが正 | code変更。productionではFakeを拒否 | 実料金・距離計算・実疎通の根拠にしない |
| `order_access.ttl` | `max(7日, 希望配送日時まで + 7日)` | Checkout tokenと注文確認email access。TypeScriptとDB RPCが正 | code／migration変更。未完了jobと既存tokenへの影響を確認 | hashだけをDB保存。期限を注文accessへ保存。期限後は拒否 |
| `public_rate_limit.*` | すべて60秒窓。管理login 5、Checkout 10、配送見積もり20、注文access 30、注文status 120 | 全deployment。`public-request-guard.ts`がpolicyの正、DB RPC許容範囲は1〜10,000回／1〜3,600秒 | code変更とdeploy。application監査外、bucketにはHMAC keyだけを保存 | 超過は429と`Retry-After`。productionはVercelの検証済みclient IP以外を拒否。contract testあり |
| `public_rate_limit.secret` | 32 byte以上 | deployment。`PUBLIC_API_RATE_LIMIT_SECRET` | secret storeでrotation。全bucket keyが切り替わる | 未設定・短すぎる値は起動／利用時に拒否。平文IP等を保存しない |
| `outbox.lease` | workerは120秒。DB RPC許容範囲15〜900秒 | 全体。worker routeのcodeとoutbox RPC | code変更とdeploy。jobごとにlease ownerをDB保存 | provider呼出し前に更新。lease喪失時は処理を中断。DB／unit testあり |
| `outbox.batch_size` | workerは10件。DB RPC許容範囲1〜100件 | worker実行単位。worker routeのcode | code変更とdeploy | claimは`SKIP LOCKED`。範囲外をDBで拒否 |
| `outbox.max_attempts` | 10回 | job単位。`outbox_jobs.max_attempts`のDB既定値 | migrationまたはjob作成時。現在は管理UIなし | 最終試行完了後だけterminal failure。再送中判定と同期するDB testあり |
| `outbox.backoff` | 30秒から2倍、最大1時間 | 全outbox job。DB RPCが正 | migration変更 | `available_at`へ保存。Cron自体の再試行に依存しない |
| `provider.http_timeout` | Stripe 10秒、Uber OAuth／quote／delivery各10秒 | server-side provider call。各adapter codeが正 | code変更とdeploy | timeout後のUber配送作成は結果不明として二重配送をblock。unit／contract testあり |
| `api.body_limit` | 管理login 2KiB、配送見積もり16KiB、Checkout 32KiB、Fake決済4KiB、管理商品8KiB、商品並べ替え40,000B、管理状態操作1KiB、Stripe／Uber Webhook各256KiB | Routeごと。各handlerのcodeが正 | code変更とdeploy | `Content-Length`と実body sizeを検証し、超過を副作用前に拒否。handler testあり |
| `product_image.upload` | JPEG／PNG／WebP、5MiB。multipart overheadは64KiB | 店舗商品画像。`product-image.ts`とimage handlerが正 | codeとStorage policy／migrationを同時変更 | MIME、signature、sizeを検証。private bucket、補償削除、testあり |
| `admin_orders.page_size` | 既定20、指定1〜50、cursor最大512文字 | 管理注文一覧。handlerとDB RPCが正 | code／migration変更 | opaque keyset cursor。不正値は400。unit／DB testあり |
| `ui.order_status_poll` | 10秒 | 顧客注文状況画面。component codeが正 | code変更とdeploy | 確認中・配送中だけ実行し、終端状態／非表示で停止。UI test対象 |
| `ui.admin_order_poll` | 3秒 | 管理注文一覧。component codeが正 | code変更とdeploy | 複数端末の更新共有用。画面復帰時も更新。E2E対象 |
| `cache.public_menu` | CDN 60秒、stale-while-revalidate 300秒、browser max-age 0 | 公開メニューRouteのheaderが正 | code変更とdeploy | 注文、価格確定、管理、認証はcacheしない。HTTP contract testあり |
| `security.order_token_bytes` | token 32 byte、SHA-256 hash 32 byte | 注文access token。security utility codeが正 | 暗号設計reviewを伴うcode変更 | 平文はDB・log・監査へ保存しない。unit／DB testあり |
| `security.request_id` / `idempotency_key` | request ID 8〜128文字、idempotency key 8〜128文字 | HTTP・DB境界。codeとDB constraintが正 | protocol変更としてcode／migrationを同期 | 不正値は生成し直すか拒否。重複・異payloadの競合testあり |
| `test.coverage_threshold` | statements 85%、branches 78%、functions 90%、lines 88% | CI。`vitest.config.ts`が正 | repository maintainerがreview付きで変更 | 下回ると`pnpm test:coverage`失敗。品質基準でありruntime設定ではない |

## Deployment・provider選択

| Key | 値・正 | Fail-safeと変更時確認 |
| --- | --- | --- |
| `APP_ORIGIN` | HTTP(S) originだけ。productionはHTTPS必須。環境変数が正 | path、query、credential付きURLを拒否。生成link、same-origin guard、Redirect URLを同時確認 |
| `PUBLIC_API_TRUSTED_PROXY` | `development`または`vercel`。productionは`vercel`かつ`VERCEL=1`だけ | 不一致は起動／利用時に拒否。他platformへ移す場合はclient identity境界を再設計 |
| `DELIVERY_QUOTE_PROVIDER` / `DELIVERY_PROVIDER` | 非productionはFake可、productionはUber Direct | production Fakeを拒否。quote用とdelivery作成用の設定を混同しない |
| `PAYMENT_CHECKOUT_PROVIDER` | 非productionはFake可、productionはStripe | production Fakeを拒否。redirectを支払済み根拠にしない |
| `ORDER_CONFIRMATION_EMAIL_PROVIDER` | 現在は非production Fake。production provider未決定 | production Fakeを拒否。Resend契約、PII、保持、scheduler決定後に[#29](https://github.com/hiratannnnnn/orderflow/issues/29)で接続 |
| `ORDER_EMAIL_ACCESS_TOKEN_SECRET` | 32 byte以上 | 未完了jobがある間はrotationしない。rotation前にdrainするかkey versionを実装 |
| `CRON_SECRET` | 16 byte以上 | Bearer認証。未設定・短すぎる値を拒否。実行頻度はscheduler決定待ち |

環境変数名と用途の一覧は[プラットフォームとセキュリティ](integrations/platform-and-security.md)と[`.env.example`](../.env.example)を参照してください。値そのものはGit、Issue、chat、logへ記録しません。

## 外部サービス由来の制限

外部仕様は自社で変更可能な設定として扱いません。接続前とprovider version変更時に公式資料を再確認し、Test modeで契約を検証します。

| Key | 2026-09-08時点の確認内容 | 正・影響・追跡先 |
| --- | --- | --- |
| `uber.quote_expiry` | quote IDは15分で失効 | [Uber Direct FAQ](https://developer.uber.com/docs/deliveries/faq)が正。配送作成直前に再見積もりし、古いCheckout／相談時quoteを再利用しない。[#9](https://github.com/hiratannnnnn/orderflow/issues/9)、[#20](https://github.com/hiratannnnnn/orderflow/issues/20) |
| `uber.scheduled_delivery_window` | API資料上は最大30日先まで予約可能 | [Uber Direct配達時間帯ガイド](https://developer.uber.com/docs/deliveries-jp/guides/delivery-window)が正。日本の契約・地域・accountでの可否はTest mode確認待ち。[#40](https://github.com/hiratannnnnn/orderflow/issues/40)、[#20](https://github.com/hiratannnnnn/orderflow/issues/20) |
| `stripe.checkout_expiry` | Checkout Sessionの`expires_at`は作成後30分〜24時間の範囲 | [Stripe Checkout Session作成API](https://docs.stripe.com/api/checkout/sessions/create)が正。法人注文案の決済期限をこの範囲と混同せず、必要ならSession再発行を設計する。[#40](https://github.com/hiratannnnnn/orderflow/issues/40) |
| `vercel.cron_frequency` | planによって頻度と実行精度が異なり、Hobbyは注文メールの即時性を満たさない | [Vercel Cronの料金と制限](https://vercel.com/docs/cron-jobs/usage-and-pricing)が正。scheduleは[#29](https://github.com/hiratannnnnn/orderflow/issues/29)でproviderと一緒に決定する |
| `supabase.auth_smtp` | productionでは独自SMTPを使用し、標準送信の宛先・rate limit制約に依存しない | [Supabase Custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp)と[Production Checklist](https://supabase.com/docs/guides/deployment/going-into-prod)が正。[#25](https://github.com/hiratannnnnn/orderflow/issues/25)、[#29](https://github.com/hiratannnnnn/orderflow/issues/29) |
| `resend.retention_quota` | provider候補。メールdata保持、quota、DPA、subprocessor、削除手順は未承認 | Resend公式契約・設定を採用時に確認。現在値を本番前提にしない。[#29](https://github.com/hiratannnnnn/orderflow/issues/29)、[#28](https://github.com/hiratannnnnn/orderflow/issues/28) |

## 重複と同期方針

- 受注ルールはDB行が正で、TypeScriptはDBから受け取ったruleを評価する。開発fixtureと説明文書に同じ値があるため、変更時はDB test、domain test、fixture、顧客表示を同じPRで確認する。
- 注文access期限はTypeScriptで発行時刻を計算し、DBがemail accessの最低期限を再検証する。片側だけを変更せず、unit testとpgTAPを同期する。
- 商品の文字数・価格・内容個数はHTTP schema、mapper、DB constraintに重複する。これは多層防御として維持し、境界値testで同期する。
- rate limit policyはTypeScriptが現在値の正、DB RPCは安全な一般許容範囲を強制する。個別policyをDBへ重複保存しない。
- outboxのworker値はTypeScript、許容範囲・backoff・job既定値はDBに分かれる。変更時はworker unit testとoutbox pgTAPを同時に更新する。
- 外部上限をFake providerへ写す場合、Fakeは自社flowの検証用であり、公式Test mode確認済みの印にはしない。

## 未決定値の回答責任

| 領域 | 決定者・確認先 | 回答期限 | Issue |
| --- | --- | --- | --- |
| 法人相談、注文案、決済期限、価格・送料調整、配送依頼時期 | 先方の業務責任者と店舗運用担当 | 未定 | [#40](https://github.com/hiratannnnnn/orderflow/issues/40) |
| キャンセル、返金、受注不能時の対応 | 先方の業務・会計責任者 | 未定 | [#2](https://github.com/hiratannnnnn/orderflow/issues/2)、[#12](https://github.com/hiratannnnnn/orderflow/issues/12) |
| データ保持、匿名化、契約終了時削除 | 先方の個人情報・運用責任者 | 未定 | [#28](https://github.com/hiratannnnnn/orderflow/issues/28) |
| 実メールprovider、保持、scheduler | 先方の契約責任者と開発者 | 未定 | [#29](https://github.com/hiratannnnnn/orderflow/issues/29) |
| 改善要望の通知先、閲覧role、保持 | 先方の管理責任者と開発者 | 未定 | [#45](https://github.com/hiratannnnnn/orderflow/issues/45) |

回答後は、この台帳、対象Issue、実装の正となるDB／環境変数／code、境界testを同じ変更で更新します。
