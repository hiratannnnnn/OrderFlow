# TODO / 作業再開ガイド

最終更新: 2026-09-08

この文書は、次の作業者が実装を再開するための運用上の入口です。技術判断の理由は [実装方針と技術決定](docs/implementation-decisions.md)、業務上の状態と不変条件は [ドメインモデル](docs/domain-model.md)、長期的な実装順序は [開発ガイド](docs/development.md) を参照してください。

## 最初に行うこと

1. `git status --short`を実行し、既存差分を確認する。
2. この文書、[作業コンテキスト](docs/context.md)、[実装方針と技術決定](docs/implementation-decisions.md)、[ドメインモデル](docs/domain-model.md)を読む。
3. `.env`を表示せず、必要な変数名だけを`.env.example`と照合する。
4. `docker version`でDocker daemonへ接続できることを確認する。
5. `pnpm verify`と、DB変更時はローカルSupabase起動後の`pnpm verify:db`を実行できる状態から作業を始める。

Gitの確定状態は`git status --short --branch`と`git log --oneline --max-count=5`で確認してください。既存差分がある場合は利用者の作業として保持し、`git reset --hard`や`git checkout --`で破棄しないでください。

## 現在までに完了したこと

- Next.js App Router、TypeScript、pnpm、Biome、Vitest、health APIの基盤
- Supabaseの環境変数検証と、browser・user session・server secret用clientの分離
- ローカルSupabase CLI、seed、pgTAPテスト基盤
- `Tenant`、`Store`、管理者membership、冪等性、Webhook inbox、監査ログ
- 商品、期間付き価格・税率・受注条件、配送見積もり
- 注文、注文明細、決済、配送、注文閲覧token、outbox
- 複合外部キーによる店舗境界、RLS、期間重複制約、注文合計制約、active配送の一意制約
- ローカルDBから生成したSupabase TypeScript型と、各clientへの型適用
- 受注判定とJPY税込価格・税額計算の純粋ドメイン関数
- DBの状態語彙に対応する状態型、準備・決済結果・注文確定・注文完了の純粋な状態遷移
- `confirmed`かつpaidの注文だけを準備開始・完了へ進めるdomain・RPC・DB triggerの横断前提
- 公開4経路のSupabase共有固定窓rate limit、HMAC化したbucket key、write APIのContent-Type/Origin guard
- production HTTPS・Vercel trusted proxyのfail-closed検証、429 `Retry-After`、全体security headers
- service role専用の原子的な注文作成RPCと、配送見積もりの行lock・一回限りの消費
- service role専用の状態変更RPC、DB不変条件trigger、状態監査、注文確定outbox
- storeIdを必須にしたOrderRepository契約、Supabase RPC実装、DBエラー変換
- 公開中・販売可能・現在価格ありの商品だけを返すメニューRPC、mapper、Repository、GET API
- Uber Direct OAuth・見積もりadapter、信頼済み集荷先、配送見積もり保存RPC、POST API
- Uber Directアカウントなしで注文フローを検証する、非production限定のローカルFake provider
- 冪等なCheckout開始RPC、Repository、入力検証、公開POST API、注文access tokenのHttpOnly cookie
- Stripe未接続でも注文作成フローを検証する、非production限定のローカルFake決済provider
- Stripe SDKで信頼済み注文合計から冪等にCheckout Sessionを作成するadapterとprovider選択
- Stripe raw body署名検証、inbox、金額・通貨・内部ID照合、重複・順不同処理、決済・注文確認を原子的に適用するWebhook
- access token cookieのhash・期限・失効をDBで検証し、PIIを除外して返す注文状況GET API
- 用途別の注文access token、期限内再利用可能なメールaccess検証、予約期間を覆う期限、clean URLへのredirect
- 注文確定outboxのaccess grant ID、jobとorderを照合する冪等なメールtoken hash発行・有効化境界
- `FOR UPDATE SKIP LOCKED`、lease更新、指数backoff、最大試行回数を持つoutbox worker RPCとRepository
- 注文受付メールprovider契約、非production用Fake、冪等キー付き送信とaccess有効化を接続するworker use case
- `CRON_SECRET`のBearer認証、実Repositoryの組み立て、件数だけを返す注文受付メールworker endpoint
- service role専用かつ有効な店舗membershipを再検証する、冪等な注文受付メール再送RPC・Repository・use case
- Supabase AuthのメールMagic Link、PKCE callback、SSR session更新、logout、事前作成user限定のログイン
- RLSとapplicationでactive membershipを検証し、検証済みactorだけを渡す注文受付メール再送管理API
- 検証済みsession actorをDBで再認可する調理状態管理API
- userとnamespacedなwebhook・cron・systemを排他的に記録する監査actor契約
- service roleからの監査ログ直接追加禁止、action別metadata allowlist、配送状態監査
- user sessionとDBの両方で店舗membershipを検証する管理注文一覧・詳細API
- 状態filter、最大50件、opaque keyset cursorを持つ管理注文一覧
- 連絡先・配送先は詳細だけに限定し、provider ID・token・tenant内部情報を除外する管理注文payload
- 店舗選択から遷移できる管理注文一覧・詳細画面、状態filter、cursor追加入力、paid・confirmed注文の調理開始・完了操作
- 全商品・現行価格・有効税率を返すmembership検証済み管理商品一覧API
- 商品作成・編集、価格期間の履歴保持、冪等キー、actor監査、店舗・税率境界を強制する管理商品保存RPC
- 店舗向け商品一覧、新規作成・編集画面と、注文管理・商品管理間の導線
- 公開メニューから商品選択、session cart、配送見積もり、冪等Checkoutへ進む顧客向け注文画面
- OrderFlow Demo Storeの水色基調UI、3ステップtab、セット数modal dialog、code別注文エラー、9商品候補fixture、開発専用フォーム自動入力
- 注文cookieで決済・注文・準備・配送状態をpolling表示し、公開store slugで商品一覧へ戻れる顧客向け注文状況画面
- 未定義の商品optionを公開Checkout、Repository、公開注文作成RPCの各境界で拒否し、snapshotを空配列に固定
- 別connectionとDB lock barrierで、Checkoutの同一key、異payload、見積もり二重消費、provider再試行、全rollbackを固定する実DB競合test
- 公開メニュー・配送見積もり・healthを含む全公開Routeの成功・代表失敗・header・cookie・情報非露出を固定するHTTP契約test
- 管理roleの`owner` / `manager` / `staff`制約と、監査tenant/storeの複合外部キー
- 最終試行中の注文受付メールjobをactive扱いし、処理終了後だけ明示的な再送を許可するDB境界
- 注文cookieとFake Sessionを照合し、paid・confirmed・outbox・監査を原子的に適用する非production専用Fake決済画面とPOST API
- Fake配送見積もり、Checkout、Fake決済完了、注文状況API間の公開値とCookieを確認するHTTP結合テスト
- 顧客購入からMailpitの実Magic Link、SSR管理session、管理注文一覧・詳細、調理開始・完了までを実DBで通すPlaywright E2E
- Docker、実装方針、バックエンド、フロントエンド、外部連携の設計文書

主要な実装:

- [業務スキーマmigration](supabase/migrations/20260824000000_business_schema.sql)
- [業務スキーマDBテスト](supabase/tests/database/business_schema.test.sql)
- [受注判定](src/server/domain/order-acceptance.ts)
- [価格計算](src/server/domain/pricing.ts)
- [状態遷移と完了条件](src/server/domain/order-state.ts)
- [原子的な注文作成migration](supabase/migrations/20260825000000_create_order.sql)
- [注文作成RPCのDBテスト](supabase/tests/database/create_order_rpc.test.sql)
- [状態変更RPCとDB不変条件migration](supabase/migrations/20260825010000_state_transitions.sql)
- [状態変更RPCのDBテスト](supabase/tests/database/state_transition_rpc.test.sql)
- [注文Repository契約](src/server/orders/order-repository.ts)
- [Supabase注文Repository](src/server/orders/supabase-order-repository.ts)
- [公開メニューmigration](supabase/migrations/20260826000000_public_menu.sql)
- [公開メニューRoute Handler](src/app/api/stores/[storeSlug]/menu/route.ts)
- [配送見積もりmigration](supabase/migrations/20260826010000_delivery_quotes.sql)
- [配送見積もりRoute Handler](src/app/api/stores/[storeSlug]/delivery-quotes/route.ts)
- [Uber Direct client](src/server/integrations/uber-direct/uber-direct-client.ts)
- [Checkout開始migration](supabase/migrations/20260826020000_checkout_idempotency.sql)
- [Checkout Route Handler](src/app/api/stores/[storeSlug]/checkouts/route.ts)
- [注文状況Route Handler](src/app/api/orders/[publicReference]/route.ts)
- [注文access交換Route Handler](src/app/orders/[publicReference]/access/route.ts)
- [Fake決済画面](src/app/orders/[publicReference]/fake-payment/page.tsx)
- [Fake決済Route Handler](src/app/api/orders/[publicReference]/fake-payment/route.ts)
- [生成DB型](src/lib/supabase/database.types.ts)
- [監査actor migration](supabase/migrations/20260827050000_audit_actor_context.sql)
- [調理状態管理Route Handler](src/app/api/admin/stores/[storeId]/orders/[orderId]/preparation/route.ts)
- [管理注文読み取りmigration](supabase/migrations/20260827060000_admin_order_reads.sql)
- [管理注文Repository](src/server/admin-orders/supabase-admin-order-repository.ts)
- [管理注文一覧Route Handler](src/app/api/admin/stores/[storeId]/orders/route.ts)
- [管理注文詳細Route Handler](src/app/api/admin/stores/[storeId]/orders/[orderId]/route.ts)
- [管理注文一覧画面](src/app/admin/stores/[storeId]/orders/page.tsx)
- [管理注文詳細画面](src/app/admin/stores/[storeId]/orders/[orderId]/page.tsx)
- [管理商品RPC migration](supabase/migrations/20260828010000_admin_product_management.sql)
- [管理商品Route Handler](src/app/api/admin/stores/[storeId]/products/route.ts)
- [管理商品一覧画面](src/app/admin/stores/[storeId]/products/page.tsx)
- [未定義option拒否migration](supabase/migrations/20260827070000_reject_untrusted_order_options.sql)
- [Stripe Checkout Webhook migration](supabase/migrations/20260828000000_stripe_checkout_webhook.sql)
- [Stripe Webhook Route Handler](src/app/api/webhooks/stripe/route.ts)
- [顧客購入・管理調理E2E](e2e/customer-order.spec.ts)

## 今回追加した配送見積もりFake provider

Uber Directの公式Test modeにはDirectアカウントとcredentialsが必要なため、開発中は公式ドキュメント由来の契約を再現したローカルFake providerを使います。

- `DELIVERY_QUOTE_PROVIDER=fake`でFakeを選び、`FAKE_DELIVERY_QUOTE_SCENARIO`で`success`、`unserviceable`、`provider_unavailable`、`expired`を決定的に再現する。
- `success`は850 JPY・15分有効の見積もりを返す。
- provider未指定時は非productionでFake、productionでUber Directを選ぶ。productionでFakeを明示しても起動時または利用時に拒否する。
- 実credentialや実顧客情報をfixtureとログへ入れない。
- Fakeで自社の注文フローを固め、実Uber Test modeでは認証、geocoding、料金、地域制約、配送状態、Webhook契約を最終確認する。

詳細は [Uber Direct連携](docs/integrations/uber-direct.md) を参照してください。

## 次に実装すること

2026-09-08の整理により、注文は原則オンラインで完結し、店舗が確認を必要と判断した場合だけ店舗から顧客へ電話する方向へ変わりました。店舗の最終確認後に注文メールを送る想定で、MVPの支払いはカードだけとする案が有力ですが、メールと決済の正確な順序は未決定です。まず[#48](https://github.com/hiratannnnnn/orderflow/issues/48)を確定し、その結果を#40・#41・#29と文書へ反映します。以前の電話必須案は実装根拠にしません。

### 1. 横断レビュー課題の追跡先

Issueの現在地は[GitHub Issueの現況](docs/issue-status.md)を正とします。実装済みの大項目を開いたままTODOとして扱わず、残っている検証や接続だけを追跡します。

- Repository内のレビューgate #16〜#18、#22、#23、#27はclose済みです。
- [#24](https://github.com/hiratannnnnn/orderflow/issues/24)と[#25](https://github.com/hiratannnnnn/orderflow/issues/25)は本番相当環境の手動gateです。
- [#26](https://github.com/hiratannnnnn/orderflow/issues/26)は手動配送依頼APIと不可分なactor接続だけを残しています。
- [#48](https://github.com/hiratannnnnn/orderflow/issues/48)で、店舗発信の確認電話、最終確認、注文メール、カード決済の順序を確定します。
- [#40](https://github.com/hiratannnnnn/orderflow/issues/40)は#48の結論を反映して法人向け主導線の業務要件を更新し、実装Issueへ分割します。
- [#43](https://github.com/hiratannnnnn/orderflow/issues/43)の第一段階として、現行の期間・上限・回数・容量を[可変パラメータ台帳](docs/configuration-parameters.md)へ棚卸ししました。未決定の法人値は推測せず#40へ、保持期間は#28へ結び付けています。次は各値の変更時に同期すべきtestと、法人注文versionへ追加するsnapshotを#40の分割Issueへ反映します。
- [#41](https://github.com/hiratannnnnn/orderflow/issues/41)は、決済順序が#48で確定するまで先行実装しません。
- [#42](https://github.com/hiratannnnnn/orderflow/issues/42)の第一段階として、公開トップ、法人向け説明、個人向け副導線を実装・セルフレビュー済みです。次は先方承認済みの電話番号・受付時間・実在店舗slug・掲載文言を設定します。確認・決済と管理注文案作成は、#40の業務要件確定後に別Issueへ分割します。
- 顧客から店舗へ電話する通常導線を扱っていた#38は、最新方針を追跡する#48へ統合します。
- [#47](https://github.com/hiratannnnnn/orderflow/issues/47)でSupabase Free、Cloud Run東京、実利用量の監視と費用可視化を検証します。
- [#44](https://github.com/hiratannnnnn/orderflow/issues/44)はStripeの登録・開発者招待まで完了し、Uber Directの認証結果待ちです。
- 2026-09-04の先方確認事項と決定事項は[ミーティング記録](docs/meeting-agenda-2026-09-04.md)に整理しています。

### 2. 注文受付メールをproduction-readyにする

GET時の非消費型検証、用途別token、予約期間を覆う期限は実装済みです。次の順で進めます。

1. [#29](https://github.com/hiratannnnnn/orderflow/issues/29)で、実メールproviderはResendを第一候補として契約・個人データ・保持期間を確認する。実行基盤は#47のホスト構成に合わせて選ぶ。人が読む問い合わせ・返信には先方の既存業務メールを使い、業務上の送信タイミングは#48確定後に固定する。
2. [x] ローカルSupabaseで`/api/cron/order-confirmations`を実outbox・access grantまで通すendpoint smokeを追加する。本番scheduleは実行基盤決定後に設定する。
3. [x] 管理注文詳細の再送操作を、実Magic Link session、RLS、service-role RPC、worker、DB監査まで通すPlaywright E2Eを追加する。
4. 採用するメール配信業者を決めた後に実providerを接続し、access grant IDを冪等キーとして渡す。
5. lease喪失、送信後のDB障害、provider再試行、secret rotationを結合・運用テストする。明示的な再送の冪等replay、旧メールlink失効、Checkout token維持は実DB E2E済み。

Route Handlerへ価格計算、受注判定、状態遷移を重複実装しないでください。

### 3. Repository内の次sliceと外部gate

1. [x] [#30](https://github.com/hiratannnnnn/orderflow/issues/30)の顧客注文画面、入力・focus・見積期限切れUXと、専用fixtureによる商品選択からFake決済・注文状況までのPlaywright smokeを実装する。
2. [x] [#31](https://github.com/hiratannnnnn/orderflow/issues/31)〜[#37](https://github.com/hiratannnnnn/orderflow/issues/37)で、9件のセット商品候補と自動入力、具体的な注文拒否理由、数量dialog、3ステップtab、水色基調のブランドUI、注文後の戻り導線、開発メール受信箱の説明を実装する。
3. [#20](https://github.com/hiratannnnnn/orderflow/issues/20)で外部provider契約を確認する。
   - [ ] 前提として[#44](https://github.com/hiratannnnnn/orderflow/issues/44)のライブ登録ミーティングを行い、先方所有account、開発者の個別user招待、secret非転送、承認済みsecret storeを準備する。
   - [x] 出典・確認日・匿名化規則付きのStripe／Uber fixture contract testを通常CIへ追加する。
   - [x] 通常CIから分離し、credential不足を明示失敗させる手動test-mode workflowを追加する。
   - [ ] Stripe sandboxとUber Direct test modeのcredentialを設定し、実request・responseを確認する。
4. [x] 店舗向け注文一覧・詳細画面と調理操作を実装する。
5. [x] 店舗向け商品管理API・画面と、画像upload・差し替え・削除・Storage cleanupを実装し、[#8](https://github.com/hiratannnnnn/orderflow/issues/8)を完了する。
6. [#9](https://github.com/hiratannnnnn/orderflow/issues/9)、[#19](https://github.com/hiratannnnnn/orderflow/issues/19)、[#26](https://github.com/hiratannnnnn/orderflow/issues/26)でUber配送作成・Webhook・照合を進める。
   - [x] 公式Create Delivery契約に基づくUber adapter、開発用Fake、provider選択、quote不一致・不正応答・拒否・再試行の契約testを実装する。
   - [x] 外部送信前のDB予約と、成功・明確な拒否・結果不明を分離する原子的RPC、actor監査、型付きRepositoryを実装する。
   - [x] DB予約からprovider送信・成功確定までを接続し、外部成功後のDB障害も結果不明としてblockするapplication use caseを実装する。
   - [ ] 店舗の配達員向け連絡先を確定後、準備完了時の再見積もり、手動配送依頼API、timeout照合を接続する。
   - [x] Uber Webhookのraw body HMAC-SHA256、専用signing key、status event schema、未知event無視を実装する。
   - [x] Webhook Routeとdurable inboxを接続し、event ID重複、改ざん再送、配送作成との到着順逆転をDBで固定する。
   - [ ] provider event時刻の順不同適用、失敗・return mapping、再処理workerは先方確認後に行う。
7. [x] [#21](https://github.com/hiratannnnnn/orderflow/issues/21)の第一段階として、顧客購入smokeを実Magic Linkログイン、管理注文確認、調理開始・完了、発送済み・配達済みの手動記録まで拡張する。Issue全体は、手動配送依頼APIの実装後に配送依頼・再試行をbrowser E2Eへ追加するまで継続する。

## 意図的に保留している状態遷移

次は未決定なので推測で実装しません。

- 店舗都合のキャンセル、返金、代替提案
- `problem`からの復旧経路
- 部分返金を含む詳細な決済遷移
- Uber Directのイベント名から配送状態への完全なmapping

配送状態mappingを実装する前に、最新のUber Direct公式ドキュメントを確認してください。

## 実装時に維持する不変条件

- ブラウザから送られた価格、合計、送料、状態、権限を信頼しない。
- 金額はJPYの整数で扱い、注文時の値をsnapshot保存する。
- `product_prices`を商品価格の正とし、`products`へ現在価格を重複保存しない。
- 顧客請求送料はCheckout時のUber見積額と同額で固定する。
- 配送依頼時は期限切れのCheckout見積もりを再利用せず、再見積もりした実費を`deliveries`へ別保存する。
- カード情報、平文token、secret、不要な個人情報をDB、ログ、監査metadataへ保存しない。
- secret keyを使う操作でも必ず`storeId`を要求し、店舗境界を複合外部キーと認可の両方で守る。
- StripeとUberの仕様は公式ドキュメントを確認してから実装する。
- 個人Supabase Projectは開発検証専用とし、実顧客情報を保存しない。

## 環境とコマンド

`.env`に必要な変数:

```text
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
SUPABASE_SECRET_KEY
APP_ORIGIN
DELIVERY_QUOTE_PROVIDER
FAKE_DELIVERY_QUOTE_SCENARIO
PAYMENT_CHECKOUT_PROVIDER
STRIPE_SECRET_KEY
STRIPE_WEBHOOK_SECRET
PUBLIC_API_RATE_LIMIT_SECRET
PUBLIC_API_TRUSTED_PROXY
CRON_SECRET
ORDER_EMAIL_ACCESS_TOKEN_SECRET
ORDER_CONFIRMATION_EMAIL_PROVIDER
FAKE_ORDER_CONFIRMATION_EMAIL_SCENARIO
UBER_DIRECT_CUSTOMER_ID
UBER_DIRECT_CLIENT_ID
UBER_DIRECT_CLIENT_SECRET
UBER_DIRECT_WEBHOOK_SIGNING_KEY
```

`STRIPE_SECRET_KEY`は`PAYMENT_CHECKOUT_PROVIDER=stripe`でStripe Checkoutへ接続するときだけ必要です。`STRIPE_WEBHOOK_SECRET`はStripe CLIまたはDashboardで作成したendpointごとに異なる署名secretです。Uber Directの3変数は`DELIVERY_QUOTE_PROVIDER=uber_direct`で公式Test modeへ接続するときだけ必要です。ローカルFake providerによる開発ではUber Directアカウントを前提にしません。店舗には`delivery_pickup_address`と、必要に応じて座標・`delivery_provider_store_id`も設定してください。

`PUBLIC_API_RATE_LIMIT_SECRET`は32 byte以上の独立secretです。ローカルは`PUBLIC_API_TRUSTED_PROXY=development`、Vercel本番は`vercel`にします。`CRON_SECRET`は16 byte以上の独立secretで、VercelがCron endpointへ送るBearer tokenとして検証します。`ORDER_EMAIL_ACCESS_TOKEN_SECRET`はメールworkerを実行するときだけ必要な32 byte以上の独立secretです。同じjobの再試行で同じtokenを導出するため、未完了jobがある間は変更しません。`ORDER_CONFIRMATION_EMAIL_PROVIDER=fake`は非production限定で、`FAKE_ORDER_CONFIRMATION_EMAIL_SCENARIO`は`success`または`provider_unavailable`です。詳細は[注文受付メール連携](docs/integrations/order-confirmation-email.md)と[プラットフォームとセキュリティ](docs/integrations/platform-and-security.md)を参照してください。

値はGit、ログ、ドキュメントへ出力しないでください。`.env`はGit管理対象外です。

通常検証:

```bash
pnpm verify
```

DB変更時:

```bash
pnpm supabase:start
pnpm verify:db
```

`pnpm verify:db`はローカルDBをmigrationから再構築してからpgTAPとDB lintを実行するため、開発用データは消去されます。

DB型を変更した場合:

```bash
pnpm exec supabase gen types typescript --local > src/lib/supabase/database.types.ts
pnpm format
```

Dockerの権限やCodexのグループ反映は [DockerとローカルSupabase](docs/docker.md) を参照してください。`bwrap: loopback: Failed RTM_NEWADDR: Operation not permitted`はDockerエラーではなく、既知のサンドボックス初期化障害です。具体的な再試行方法は [AGENTS.md](AGENTS.md) にあります。

## 最終確認済みの基準

2026-09-02時点で以下が成功しています。

- `pnpm verify`
  - format成功
  - lint成功
  - typecheck成功
  - Vitest: 84 files / 460 tests成功
  - Next.js production build成功
- `pnpm verify:db`
  - fresh `pnpm db:reset`成功
  - pgTAP: 21 files / 587 tests成功
  - Supabase DB schema lint: errorなし
- `pnpm audit --prod`: 2026-09-01確認時点で既知のproduction依存脆弱性なし
- V8 coverage: statements 89.98% / branches 82.89% / functions 90.93% / lines 92.72%
- `pnpm test:e2e`: 9商品・数量dialog・3ステップtab・顧客購入・Fake決済・注文後の戻り導線・実Magic Link・調理操作、管理商品画像のupload・公開表示・削除とStorage cleanup、独立DB監査照合、未認証・水平権限・logout、未知メール非生成、管理認証rate limitの8ケースに成功
- `pnpm exec playwright test --repeat-each=2`: 上記8ケースを2周、計16件連続成功
- CI required check候補: `CI / Fast quality`、`CI / Database integration`、`CI / E2E smoke`

pushする場合は [AGENTS.md](AGENTS.md) に従い、少なくとも`pnpm lint`、`pnpm build`、`pnpm test`をすべて成功させてください。commit・push済みかどうかは、この文書の記述ではなくGitの状態を正とします。

## 今回まだ行っていないこと

- ホスト済みSupabaseへのmigration適用
- Stripe sandboxへの実credentialを使ったCheckout・Webhook疎通、Uber Direct test modeへの実credentialを使った疎通
- 実顧客情報を使ったテスト
- 配送依頼などの残りの店舗向け画面
- ホスト済みSupabase AuthのRedirect URL・メールテンプレート設定と実メールsmoke

これらを、単に設定値が存在するという理由だけで実行しないでください。
