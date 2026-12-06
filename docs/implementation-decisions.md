# 実装方針と技術決定

この文書はMVPの技術選択と依存順序の正です。具体的な次の作業と進捗は [TODO](../TODO.md)、業務要件は [プロジェクト概要](project-brief.md)、状態と不変条件は [ドメインモデル](domain-model.md) を正とします。方針を変える場合は、コードだけを先行変更せず、決定履歴へ理由と影響範囲を記録します。

外部APIのフィールド、イベント、制限値は固定知識として転載せず、実装時点の公式資料と契約環境で確認します。

## 1. 採用する構成

- Next.js App RouterをWeb UIとHTTP境界に使い、VercelのNode.js Runtimeで実行する。
- TypeScriptのstrict設定を維持し、HTTP、DB、外部APIの境界検証にはZodを使う。
- Server Componentsを表示の既定とし、ブラウザ実行が必要な箇所だけClient Componentsにする。
- Route HandlerはHTTP解析、認証、アプリケーションサービス呼び出し、レスポンス変換だけを担当する。
- ORMはMVPでは導入しない。DB操作にはSupabase JavaScript client、管理者のCookieセッションにはSupabase SSR clientを使う。
- 複数行の原子的更新、行ロック、外部イベント適用、job claimはPostgreSQL関数にし、Supabase RPCから呼ぶ。
- 決済はStripe Checkoutのホスト型ページ、配送はUber Directを採用する。コア層は各provider interfaceにだけ依存する。
- メールはNotificationSender境界を先に定義し、業者選定をドメイン実装の前提にしない。

### 開発用Supabase Projectの所有

- 初期の実装検証と試験運用は、担当者の個人Supabaseアカウントに作成したdevelopment専用Projectを使用する。
- このProjectは使い捨て可能な開発環境として扱い、実顧客の注文、住所、電話番号、メールアドレス、実決済情報を保存しない。
- Dashboard上の手作業をschemaの正にせず、migrationと匿名のseed dataだけで環境を再現できるようにする。
- 認証、RLS、Storage、Webhookのremote環境確認には利用できるが、本番URLや本番serviceのcallback先には使わない。
- 本番準備に入る前に事業所有のOrganizationと新しいProjectを作り、migrationから再構築する。開発用secretは流用せず、環境ごとに発行して切り替える。
- 本番移行条件は、主要flowのE2E成功、RLS test成功、個人情報の保存期間決定、backup・監視・課金責任者の決定とする。

## 2. コードの依存方向

~~~text
src/app（画面・HTTP境界）
        ↓
src/server/application（use case）
        ↓
src/server/domain（純粋な型、計算、状態遷移）
        ↑
src/server/repositories（Supabase adapter）
src/server/integrations（Stripe / Uber / mail adapter）
~~~

~~~text
src/server/
  application/
    checkout/
    orders/
    admin/
    deliveries/
  domain/
    catalog/
    orders/
    payments/
    deliveries/
    pricing/
  repositories/
    contracts/
    supabase/
  integrations/
    payments/stripe/
    deliveries/uber-direct/
    notifications/
  supabase/
~~~

- domainはNext.js、Supabase、Stripe、UberのSDKをimportしない。
- applicationはrepositoryとproviderのinterfaceだけを参照する。
- providerの生レスポンスはadapter内で自社型へ変換する。
- UIとRoute Handlerに価格計算、受付判定、状態遷移を重複実装しない。

## 3. データモデル

### 共通規則

- DBはsnake_case、TypeScriptはcamelCaseとし、repository境界で変換する。
- 主キーはUUID、時刻はtimestamptz、金額はJPYの整数、数量は正の整数とする。
- DB時刻はUTCとし、店舗のIANA time zoneを保存する。リードタイムは絶対時刻で計算し、表示だけ店舗時刻へ変換する。
- 業務テーブルはtenant_idとstore_idを持ち、複合外部キーで境界を強制する。
- updated_atはDB triggerで更新する。
- 状態列にはcheck制約とTypeScript unionを併用し、PostgreSQL enumは使わない。
- secret keyを使うrepository操作にはstoreIdを必須とし、管理操作では事前に店舗membershipを検証する。

### MVPで追加するテーブル

| テーブル | 役割 | 重要な制約 |
| --- | --- | --- |
| products | 商品と公開・販売状態 | 店舗内表示順、論理非公開 |
| product_prices | 税込価格と適用期間 | 同一商品で期間を重複させない |
| tax_rules | 税率と適用期間 | 税率をコードへ埋め込まない |
| order_acceptance_rules | リードタイム別の一注文上限 | 同一店舗で有効範囲を重複させない |
| delivery_quotes | Uber見積もりと配送先の対応 | 期限、通貨、住所fingerprintを保持 |
| orders | 注文、連絡先、配送先、金額snapshot | 店舗境界、公開参照、合計整合性 |
| order_items | 注文時の商品snapshot | 単価、税、セット数、1セットの内容個数、optionを不変化 |
| payments | 決済試行と外部参照 | 外部IDを一意化、複数試行を許容 |
| deliveries | 配送依頼と外部参照 | 一注文につきactiveな配送は最大1件 |
| order_access_tokens | 顧客向け閲覧権限 | hashだけを保存し、期限と失効を保持 |
| outbox_jobs | メール、照合、再試行 | claim、試行回数、次回実行時刻を保持 |

価格はproduct_pricesを正とし、productsに現在価格を重複保存しません。注文と明細には商品名、選択肢、単価、税率、税額、送料、計算ルールをsnapshot保存します。

### 状態

- 注文: pending_payment / confirmed / completed / cancelled / problem
- 準備: not_started / preparing / ready
- 決済: pending / paid / failed / refunded / partially_refunded
- 配送: not_requested / delivery_requested / courier_assigned / pickup_in_progress / picked_up / delivering / delivered / failed / cancelled

注文完了は支払い済み、準備完了、配送完了を検証するDB処理だけが設定できます。

準備開始と準備完了は、注文が`confirmed`かつ決済が`paid`である間だけ許可します。この前提はTypeScriptの純粋関数、service-role専用RPC、直接更新を受けるDB triggerで重ねて強制します。同一準備状態へのreplayは実変更ではないため、注文がその後`completed`へ進んでいても監査を増やさず現在値を返します。

業務状態の監査主体は曖昧なnullable actorにせず、検証済み管理者のuser UUIDか、`webhook:*`・`cron:*`・`system:*`の名前空間付き識別子のどちらか一方を必須にします。状態変更RPCがtransaction-local contextへ主体を設定し、triggerは暗黙の`auth.uid()`へfallbackしません。管理者操作はapplicationのRLS認可に加えてRPCでもactive membershipを再検証し、外部・自動処理は用途を固定したsystem actorだけを受け付けます。

service roleによる`audit_logs`への直接INSERTは拒否し、actionごとのmetadata allowlistとサイズ上限をDB制約にします。Auth userを削除しても履歴上のUUIDは残すため、監査actorからAuthへの外部キーは持ちません。配送状態も監査しますが、手動配送依頼API自体は未実装なので、その人間actor接続はAPIと不可分な実装単位として残します。

## 4. 受注判定と価格計算

受付可否と金額は副作用のないドメイン関数として実装します。

1. 店舗、販売可能商品、有効な価格・税・受付ルールを取得する。
2. 数量と入力上限を検証する。
3. 希望配送までの時間と一注文の合計個数から受付可否を決める。
4. 商品ごとの税込単価、数量、税snapshot、行合計を計算する。
5. 未期限切れで住所fingerprintが一致するCheckout用配送見積もりを検証する。
6. Checkout用のUber見積額と同額を顧客送料とし、商品小計と合算する。

確認済みの上限は「一注文の合計個数」に対するルールです。店舗全体の時間枠別上限、他注文との合算、部材在庫、決済中の在庫予約は要件が未確定なのでMVPに含めません。将来必要になった場合はcapacity reservationを追加し、注文作成transactionで対象枠をlockします。

## 5. 注文とCheckout

公開フローは配送見積もりとCheckout開始の2段階にします。

~~~text
POST /api/stores/{storeSlug}/delivery-quotes
  ↓ quote_idと表示用送料
POST /api/stores/{storeSlug}/checkouts
  ↓ 注文と決済試行を作成し、Stripe Sessionを作成
  ↓ redirect_urlと注文参照
~~~

Checkout開始は次の順序で処理します。

1. Idempotency-Keyとrequest body hashを検証する。
2. DB関数内で商品、価格、受注ルール、見積もりを再検証する。
3. 同じtransactionで注文、明細、pendingの決済試行、注文access token hashを作る。
4. order IDとpayment IDから決定的に作った冪等キーでStripe Checkout Sessionを作る。
5. Stripe Session IDを直ちに保存してからURLを返す。
6. Session作成前の外部呼び出し失敗では決済試行をpendingのまま保ち、冪等recordをretry可能にする。同じ公開冪等キーの再試行で既存注文・決済を再利用する。

DB transaction中に外部APIを呼びません。Stripe metadataには照合用の内部注文IDと決済IDだけを入れます。Webhookが外部ID保存より先に届いてもmetadataから対象を特定して補完できるようにします。

Uber Directの見積もりは現在15分で失効するため、Checkout用見積もりを準備完了後の配送作成には再利用しません。Checkout開始時に有効な見積額を顧客請求送料として注文へ固定し、手動の配送依頼時に同じ配送先と配送windowで新しい見積もりを取得して、直ちに配送を作成します。配送時の実費はdeliveryへ別途保存し、差額で決済済みの顧客請求額を変更しません。再見積もりまたは配送作成が失敗した場合はproblemとして店舗へ表示します。

注文access tokenの平文はCheckout応答時に注文専用のHttpOnly、SameSite=Lax cookieへ直接設定し、DBにはhash、用途、期限、失効日時だけを保存します。同じCheckoutのreplayではCheckout用tokenだけをrotationし、過去のCheckout用tokenを失効させます。productionではSecureも必須です。以後の注文状況APIはcookieと公開参照を検証し、連絡先と住所を返しません。

メールのaccess URLは、期限内で失効していなければ再利用可能にします。GET時にtokenを消費しません。メールクライアントやセキュリティ製品がリンクを事前取得することがあり、GETだけで一回限りtokenを消費すると、顧客が初めて開いた時点で無効になるためです。アクセスのたびにtokenを注文専用cookieへ設定し、tokenを含まない注文状況URLへ303 redirectします。無効tokenもclean URLへ移し、`Cache-Control: no-store`と`Referrer-Policy: no-referrer`を設定します。

この判断はHTTPとメール配信経路の性質に基づきます。[RFC 9110のSafe Methods](https://www.rfc-editor.org/rfc/rfc9110.html#section-9.2.1)は、crawlerやprefetchなどの自動取得が害を起こさないようGETをsafe methodとして扱います。[Microsoft Defender for Office 365の保護処理](https://learn.microsoft.com/en-us/defender-office-365/protection-stack-microsoft-defender-for-office365)も、メール配信時のURL detonationとクリック時検査を説明しています。したがって、GETを「顧客本人による最初のクリック」とみなして権限を消費しません。

[OWASPのForgot Password Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html)はパスワード再設定tokenをsingle-useにするよう推奨していますが、これはアカウント資格情報を変更する高リスク操作です。本システムのメールリンクは限定された注文状況を読むためのもので、注文変更・キャンセル・返金には使用できません。将来メールリンクから状態変更へ進む場合は、GETでは確認画面だけを表示し、明示的なPOST、再認証または別のsingle-use tokenを要求します。

再送時は新しいメール用tokenを発行し、送信成功を確認してから以前のメール用tokenだけを失効させます。Checkout中のブラウザが持つtokenを巻き込んで失効させません。tokenの用途は少なくとも`checkout_session`と`email_link`を区別します。固定7日の有効期限では最大30日先の予約をカバーできないため、顧客用accessは希望配送日時の7日後までを最低限カバーする期限とし、具体的な上限と完了後の保持期間は運用ポリシー確定時に調整します。

メール送信の再試行でも平文tokenをDBやoutboxへ保存しません。outboxには推測困難なaccess grant IDだけを保存し、workerがサーバーsecretとgrant IDから決定的にtokenを導出します。同じjobの再試行では同じtokenとメールプロバイダーの冪等キーを再利用し、再送操作では新しいgrant IDを作ります。DBには導出したtokenのhashだけを保存します。secretのrotation手順と、送信成功後に旧メール用tokenを失効する二段階処理を実装・運用試験で確認します。

2026-08-26に暫定の`exchange_order_access_token`と`exchanged_at`を廃止し、非消費型の`validate_order_email_access_token`へ変更しました。token用途の分離、Checkout replay時の用途別rotation、希望配送日時の7日後までを覆うaccess期限も実装済みです。注文確定outboxへのaccess grant ID付与、jobとorderを照合した冪等なtoken hash登録、送信成功後に旧メールtokenだけを失効するDB境界も実装しました。outboxのclaim・lease更新・完了・失敗RPCとRepository、Fake providerを使うworker use case、Cron起動境界も実装済みです。実メール送信と本番scheduleは未実装です。

2026-08-27に明示的な再送のDB・application境界を追加しました。再送RPCはservice role専用ですが、権限をsecret keyだけに委ねず、呼び出し元から渡されたactor user IDが対象店舗の有効なmembershipを持つことをDBでも検証します。同じrequest IDは同じ注文・job・access grantへ冪等にreplayし、別注文への流用を拒否します。注文ごとのactiveな確認メールjobは一件に限定します。`processing`は最終試行でattempt countが上限に達していてもactiveで、送信完了またはlease回収によってterminalへ移った後だけ新しいgrantを発行できます。発行時点では旧メールlinkを維持し、新しいメールの送信成功後に既存の有効化処理が旧`email_link`だけを失効します。Checkout用tokenは失効しません。管理HTTP境界も接続し、検証済みMagic Link sessionのuser IDだけをactorとして渡します。

管理者認証の「OTP」はSupabase JavaScript API名の`signInWithOtp`を指し、UIは数値コード入力ではなくメールMagic Linkを採用します。`shouldCreateUser: false`とsignup無効化により管理者は事前作成に限定します。Proxyの`getClaims()`はsession cookie更新に使い、管理APIの認証判断は毎回`getUser()`でAuthへ照会します。RLSで自分のactive membershipだけを見せ、applicationとservice-role RPCでも対象店舗を再確認します。role語彙は`owner`、`manager`、`staff`にDBとTypeScriptの両方で限定します。詳細は[Supabase管理者認証](integrations/supabase-admin-auth.md)を参照してください。

管理注文の読み取りはservice roleへテーブル権限を追加せず、authenticated user session専用のsecurity-definer RPCを使います。applicationで検証済みsessionと対象店舗membershipを確認し、RPCでも`auth.uid()`のactive membershipを再検証します。一覧は安定したkeyset paginationとし、一覧では顧客名だけ、連絡先・配送先は詳細だけに限定します。provider識別子、token、tenant内部情報はどちらにも返しません。

workerはaccess準備後かつprovider呼び出し前にleaseを更新します。providerへ渡す冪等キーはaccess grant IDそのものとし、同じjobの再試行ではtokenと冪等キーを変えません。送信成功後にaccess grantを有効化し、その後jobを完了します。送信後にDB処理が失敗した場合は同じ冪等キーで再試行するat-least-once設計です。`ORDER_EMAIL_ACCESS_TOKEN_SECRET`を未完了jobの再試行中に変更すると同じtokenを再導出できないため、rotation前に対象jobをdrainするか、将来key versionをpayloadへ追加します。

## 6. HTTP API

| 用途 | HTTP境界 |
| --- | --- |
| 公開メニュー | GET /api/stores/{storeSlug}/menu |
| 配送見積もり | POST /api/stores/{storeSlug}/delivery-quotes |
| 注文・Checkout開始 | POST /api/stores/{storeSlug}/checkouts |
| 注文受付メールworker | GET /api/cron/order-confirmations（Bearer認証必須） |
| 注文access確立 | GET /orders/{publicReference}/access?token=... |
| 顧客向け注文状況 | GET /api/orders/{publicReference} |
| Stripe Webhook | POST /api/webhooks/stripe |
| Uber Webhook | POST /api/webhooks/uber-direct |
| 管理メニュー | /api/admin/stores/{storeId}/products |
| 管理注文 | /api/admin/stores/{storeId}/orders |
| 管理注文操作 | POST /api/admin/stores/{storeId}/orders/{orderId}/actions/{action} |

- 公開識別には店舗slugとランダムな注文参照を使い、UUIDや単純連番を顧客画面の主識別子にしない。
- 状態変更にはIdempotency-Keyを要求する。入力不備は400、未認証は401、権限不足は403、対象なしは404、状態競合は409、期限切れ見積もりは422、外部一時障害は503とする。
- 既存の公開エラー形式を全Route Handlerで使う。
- 公開メニューだけ短時間cache可能とし、注文、価格確定、管理画面、認証ページは動的処理にする。

## 7. 認証と権限

- 管理者認証はSupabase AuthのメールMagic Link、CookieベースのSSR session、PKCEを採用する。
- サーバーでは検証済みclaimsからuser IDを取得し、クライアントが送ったuser IDやroleを信頼しない。
- 管理roleはowner / manager / staffに限定する。商品・注文・配送操作は全role、member管理と店舗設定はowner、将来の返金はownerまたはmanagerに限定する。
- UI、application service、DB境界で店舗accessを検証する。
- 顧客はログイン不要とし、注文access tokenをlog、audit metadata、analyticsへ出さない。

## 8. Webhookと非同期処理

Webhookはraw bodyで署名を検証し、webhook_eventsへの登録、重複判定、軽量な状態更新までを同期実行します。メール、外部API再取得、照合はoutbox_jobsへ積み、速やかに2xxを返します。到着順に依存せず、外部の最新状態またはevent時刻と許可遷移を確認します。金額、通貨、注文IDが一致しないeventは適用しません。

MVPの非同期基盤はDB outboxとVercel Cronに固定します。Vercel Queuesは現時点でBetaのため必須依存にしません。

- 業務状態変更とjob追加を同一DB transactionでcommitする。
- Cron endpointはCRON_SECRETを検証する。
- workerは行lockとskip lockedを使うDB関数で少数件をclaimする。
- jobは指数backoff、最大試行回数、last error code、next attempt時刻を持つ。
- Cron自体の自動再試行を前提とせず、未完了jobを次回実行で再取得する。

2026-08-26にこの境界をDB RPCとして実装しました。claim時に試行回数を増やし、leaseは15〜900秒で設定・更新します。期限切れleaseは別workerが再取得し、最後の試行でleaseが切れたjobはterminal failureへ移します。失敗時のbackoffは30秒から始めて倍増し、1時間を上限とします。`last_error_code`は機械可読な大文字コードだけを許可し、例外本文やPIIを保存しません。worker IDは各実行で一意にし、有効leaseを持つworkerだけが更新できる前提です。

Vercel Cronはproduction URLへGETし、`CRON_SECRET`を`Authorization: Bearer`として送るため、worker endpointもこの契約を定数時間比較で検証します。Cron自体は失敗を自動再試行しないため、永続的な再試行状態は引き続きoutboxを正とします。Hobbyプランは1日1回までで注文受付メールの即時性を満たさないため、料金プランまたは別schedulerが決まるまで`vercel.json`へscheduleを追加しません。[Vercel Cron管理](https://vercel.com/docs/cron-jobs/manage-cron-jobs)と[Vercel Cron料金・制限](https://vercel.com/docs/cron-jobs/usage-and-pricing)を参照してください。

## 9. フロントエンド

~~~text
/order/{storeSlug}
/order/{storeSlug}/cart
/order/{storeSlug}/delivery
/order/{storeSlug}/confirm
/orders/{publicReference}
~~~

- カートは一店舗だけを対象とし、sessionStorageには商品ID、選択肢、数量だけを保持する。価格は確定値として送らない。
- formはReact local stateを基本とし、MVPではstate management libraryを追加しない。
- 注文状況は確認中または配送中だけ10秒間隔でpollingし、終端状態または画面非表示時は停止する。
- Stripeからの戻りを支払い成功の根拠にしない。
- 管理画面の初期dataはServer Componentで取得し、操作だけClient Componentにする。
- UI libraryは初期導入せず、既存CSSとsemantic HTMLで主要flowを検証してから選定する。

## 10. テストと完了条件

### 基本戦略

「全テストを先に作る」「土台をすべて作ってからテストする」のどちらにも寄せません。テストを実行できる最小限の土台を一度だけ作り、その後は小さな機能単位でテストを先に置いて実装します。

最初の土台は次の範囲で完了とします。

- application、domain、repository、integrationの配置と依存方向が用意されている。
- 環境変数schemaとbrowser用、user session用、server secret用のSupabase client生成箇所が分離されている。
- repositoryとproviderの最小interfaceを定義できる。
- Supabase CLIを固定versionのdevelopment dependencyとして追加し、local migrationを再現できる。
- supabase/tests/databaseへpgTAP testを追加して実行できる。
- Vitestから環境依存なしのdomain testを実行できる。

この段階では業務API、汎用framework、共通repository基底class、UI component集を先回りして作りません。

### 一機能ごとの進め方

各機能は次の短いcycleで実装します。

1. 要件の境界値、許可状態、失敗時の振る舞いをtest caseとして列挙する。
2. 外部依存のないdomain testを先に追加し、意図した理由で失敗することを確認する。
3. testを通す最小のdomain実装を追加する。
4. 永続化が必要ならmigrationとpgTAP testを同じ変更で追加する。
5. repository、application service、Route Handlerの順に実装し、境界testを追加する。
6. 重複、競合、権限違反、外部障害を追加してからrefactorする。

一度に大きな横断基盤を完成させず、「受注判定」「価格計算」「注文状態遷移」のような一つの振る舞いを縦に完成させます。最初の三対象は外部APIに依存せず、要件の境界が明確なため、この順序で着手します。

### Test配置

~~~text
src/**/*.test.ts                    domain / application / Route Handler
supabase/tests/database/*.sql       schema / constraint / RLS / DB function
tests/fixtures/stripe/              検証済みWebhook fixture
tests/fixtures/uber-direct/         検証済みWebhook fixture
e2e/*.spec.ts                       主要な利用者flow
~~~

- sourceに近いunit testは対象fileと同じdirectoryへ置く。
- DB testはSupabase CLIとpgTAPで実行し、各testを独立させる。
- provider fixtureにはsecretと実顧客情報を入れず、取得元のAPI versionまたは確認日を記録する。
- runtime用の外部provider fakeもproductionでは選択できないようにし、起動またはリクエストを明示的に失敗させる。
- E2Eは公開APIと管理APIが安定した後に導入し、domain ruleの全組み合わせを重複検証しない。

### Test double

- domain testではmock frameworkを使わず、値を直接渡す。
- application testではrepositoryとproviderの小さなin-memory fakeをinterfaceに対して実装する。
- Stripe、Uber、Supabase SDK全体をmockせず、自社adapter境界の入出力をfixtureで検証する。
- Uber Directアカウントを準備できるまでは、同じprovider interfaceのruntime Fakeをlocal developmentでも使用する。`DELIVERY_QUOTE_PROVIDER=fake|uber_direct`で選択し、未指定時は非productionでFake、productionでUber Directとする。productionでFakeを明示しても拒否する。
- Fakeは成功、配送不可、provider障害、期限切れを決定的に返す自社フロー検証用であり、実連携のcontract testを置き換えない。公式Test modeで認証、geocoding、料金、地域制約、配送状態、Webhook契約を確認する。
- 現在時刻、ID生成、外部requestは境界から注入し、testで固定できるようにする。
- 業務結果を巨大なsnapshotだけで検証せず、金額、状態、error code、不変条件を明示的にassertする。

### テスト層

- domain unit test: 価格、税、受付境界、状態遷移、再試行判定。
- DB integration test: 制約、RLS、RPC、同時実行。
- Route Handler test: 入力、認証、公開error、冪等replay。
- provider contract test: 公式sandboxまたはCLI fixtureによる署名と変換。
- local fake test: 成功、配送不可、provider障害、期限切れとproduction拒否。
- E2E test: 商品選択、Checkout、Webhook、準備、配送依頼、完了。

最初に固定するdomain test caseは次のとおりです。

- リードタイムが60分未満、60分、24時間、48時間の境界。
- 数量が0、1、30、31、80、81、および入力上限超過。
- JPY整数計算、税込価格、税端数、複数明細の合計。
- 有効期間の開始時刻と終了時刻、期間重複。
- 注文、準備、決済、配送の許可遷移と禁止遷移。
- Checkout見積もりの期限、住所不一致、顧客請求送料snapshot。

DB testでは、異なる店舗からの参照拒否、RLS、複合外部キー、価格期間重複、注文作成の原子性、activeな配送の一意性、Webhook重複、job claim競合を必須にします。

### Command方針

テストと検証には次のpackage scriptを使用します。

| command | 対象 |
| --- | --- |
| pnpm test | Vitestのunit、application、HTTP境界test |
| pnpm test:coverage | Vitestと全体coverage下限の判定 |
| pnpm test:db | local Supabaseに対するpgTAP test |
| pnpm verify:db | local DBのfresh reset、pgTAP、DB lint |
| pnpm test:e2e | 主要flowのbrowser test |
| pnpm verify | format、lint、typecheck、coverage付きtest、buildをまとめた通常検証 |

SQL migration、RLS、DB functionを変更した作業は、ローカルSupabase起動後のpnpm verify:dbを必須とします。E2E対象flowを変更した作業はpnpm test:e2eも実行します。local Supabaseやbrowserが不要なunit testは常に短時間で実行できる状態を保ちます。

各実装単位は権限違反、重複、期限切れ、順不同、外部障害を検証し、logやaudit情報にsecretと不要な個人情報がないことを確認します。完了時はpnpm lint、pnpm build、pnpm test、pnpm typecheckをすべて成功させます。

## 11. 実装順序

1. Supabase client、環境変数検証、DB row mapper、local DB test基盤を追加する。
2. 業務tableとoutboxのmigrationを追加する。
3. 価格計算、受付判定、状態遷移のdomain関数を実装する。
4. 原子的な注文作成、Webhook適用、job claim用のDB関数とrepositoryを実装する。
5. 公開メニュー、配送見積もり、Checkout、注文状況APIを実装する。
6. Stripe CheckoutとWebhookをsandboxで接続する。
7. 管理者Magic Link/PKCE、店舗認可、商品・注文操作APIを実装する。
8. Uber Direct見積もり、手動配送依頼、Webhookを公式Test modeで接続し、認証、geocoding、料金、地域制約、Webhook契約を確認する。
9. outbox worker、注文受付メール、照合処理を実装する。
10. 顧客画面、管理画面、E2E、accessibilityを仕上げる。

## 12. 意図的に保留する事項

- メール配信業者
- 顧客情報の具体的な保存期間と匿名化時期
- 店舗都合のキャンセル、返金、代替提案
- 大口電話注文の代理登録
- 店舗全体の時間枠別capacityと在庫予約
- 商品optionの具体仕様と追加料金
- Uber Direct障害時の代替配送
- 画像形式、最大size、変換方式

## 13. 決定履歴

| 日付 | 決定 | 理由 |
| --- | --- | --- |
| 2026-08-24 | ORMなしでSupabase clientとSQL関数を使う | RLSと原子的更新をSQLへ明示するため |
| 2026-08-24 | 期間付き商品価格を採用する | 将来価格と過去注文snapshotを両立するため |
| 2026-08-24 | 受付上限は一注文単位、在庫予約はMVP外とする | 未確認の店舗全体capacityを推測しないため |
| 2026-08-24 | DB outboxとVercel Cronを使う | DB整合性を保ち、Beta基盤への依存を避けるため |
| 2026-08-24 | UIとstate management libraryを初期導入しない | 主要flowの反復が見えてから選定するため |
| 2026-08-24 | 開発検証は個人Supabaseアカウントの専用Projectで行う | 本番の所有設計より先に、実際の運用flowを検証するため |
| 2026-08-27 | 本番連携より先に横断レビューのP0を解消する | 並行再送、未確定注文の準備、公開API濫用、管理actor欠落を残したまま機能を広げないため |
| 2026-08-28 | 信頼済みモデルがない商品optionを公開Checkoutから除外する | 顧客の任意文字列を提供済み・課金済みoptionとして注文snapshotへ保存しないため |
| 2026-08-28 | coverageとfresh DB検証を全PRの独立CI gateにする | 生成DB型や共通基盤の変更をpath filterで見落とさず、外部credentialなしで退行を検出するため |
| 2026-08-28 | Checkout競合testはtest専用`dblink` sessionとDB lock barrierを使う | 単一transactionやsleepの偶然に依存せず、実connection間の行lock・unique制約・rollbackをCIと同じDBで再現するため |
| 2026-08-28 | 公開Routeは依存生成から分離したhandler factoryでHTTP契約を固定する | 外部networkや共有DBなしでstatus、header、cookie、guard順序、情報非露出をRoute単位に検証するため |
| 2026-09-01 | 受注上限はセット数ではなく実商品の合計個数で判定する | 4個・6個・10個セットを30個・80個の業務上限へ正しく換算し、商品編集後も注文snapshotを保つため |
