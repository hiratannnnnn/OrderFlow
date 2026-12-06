# 作業コンテキスト

この文書は、リポジトリの作業を引き継ぐ人が前提をすぐ把握するための短い引き継ぎ資料です。現時点で分かっていること、勝手に決めてはいけないこと、次に着手する内容を記録します。

## 現在の状態

- Gitリポジトリは `main` ブランチで初期化済みで、GitHubのprivateリモートが設定されています。
- Next.js 16のApp Router、React、TypeScriptによるソースツリーを初期化済みです。Node.js 24系とpnpm 10.33.0を固定し、Biome、Vitest、ビルド、型検査のコマンドを設定しています。
- ヘルスチェックAPI、公開メニューAPI、配送見積もりAPI、Checkout開始API、注文状況API、注文access確立route、非production用Fake決済画面・結果適用APIがあります。顧客向けは商品・お届け先・注文確認の3ステップtab、セット数dialog、session cart、配送見積もり、Checkout遷移、注文状況polling、同じ店舗の商品一覧へ戻る導線まで実装済みです。OrderFlow Demo Storeの水色基調UI、開発専用のフォーム自動入力、中立名称の9商品fixture、注文拒否code別の修正案内を備えます。配送・Checkout入力はnative formで検証し、APIエラー時のfocus移動、見積期限表示と期限切れ時のお届け先tabへの復帰、Checkout二重送信防止を行います。店舗向けは店舗選択、注文一覧・詳細、注文受付メール再送、調理開始・完了、商品一覧・作成・編集・画像管理画面まで実装済みです。配送依頼画面は未実装です。
- Supabaseのmigrationには、技術基盤に加えて、商品、期間付き価格・税率・受注条件、配送見積もり、注文・明細、決済、配送、注文閲覧token、outboxがあります。複合外部キー、RLS、原子的な注文作成、配送見積もりの一回限りの消費、主要な状態遷移と完了条件をDBで強制しています。
- リクエストID、公開エラー形式、店舗メンバーシップ認可、冪等キーとリクエストハッシュ、Webhookの重複・順不同判定、監査メタデータ検査、注文確認トークンの基礎ユーティリティと単体テストを実装済みです。
- Supabaseの環境変数検証、browser・user session・server secret用clientの分離、実DBから生成したTypeScript型を実装済みです。受注判定、税込価格計算、状態遷移、注文書き込みRepository、公開メニュー、配送見積もり、Checkout開始、注文状況APIはunit test付きです。管理側はMagic Link/PKCE認証、session更新、logout、店舗membership表示、注文一覧・詳細、調理状態変更、注文受付メール再送APIまで実装済みです。
- Checkout開始は本文hash付きの冪等キーをDBでclaimし、注文・pending決済・token hashを原子的に作成します。provider作成失敗時の再試行は同じ注文と決済を再利用し、成功済み応答はproviderを再呼び出しせずreplayします。平文tokenはDBへ保存せずHttpOnly cookieだけに設定します。
- 注文状況APIは注文専用cookieの平文tokenをサーバーでhash化し、DB RPCで公開参照、hash、期限、失効をまとめて検証します。顧客レスポンスには商品snapshot、金額、状態、予定時刻だけを返し、連絡先・住所・内部ID・provider IDを含めません。
- メールリンク用access routeは、期限内で失効していないメール用tokenをDB状態を変えずに検証し、HttpOnly cookieを設定してtokenなしURLへ303 redirectします。同じリンクの複数GET、期限切れ、失効、Checkout tokenとの用途分離をDB・HTTPテストで確認済みです。Checkout tokenの期限も希望配送日時の7日後までを覆います。注文確定outboxにはPIIやtokenを含めずaccess grant IDを付与し、jobとorderに結び付いたtoken hashを冪等に登録して、送信成功後に旧メールtokenだけを失効できます。outboxは`SKIP LOCKED`で少数件をclaimし、15〜900秒のlease更新、30秒から最大1時間の指数backoff、最大試行回数、期限切れleaseの回収をDB RPCとRepositoryで実装済みです。メールprovider契約、nonproduction用Fake、worker use case、Bearer認証付きCron endpointも実装済みです。明示的な再送は管理注文詳細、検証済みMagic Link session、RLS、service-role RPC、workerまで接続し、active membership、request IDの冪等性、注文ごとのactive job一件、actor監査、PII非保存を強制します。実DB E2Eで再送成功後の旧メールlink失効とCheckout token維持まで確認済みです。実providerとCron scheduleは未実装です。実providerはResendを第一候補とし、契約・個人データ・保持期間を#29で確認します。人が読む問い合わせ・返信には先方の既存業務メールを使います。アカウントと共有情報は[先方にご用意いただくサービスと情報](client-service-onboarding.md)を参照してください。
- Fake決済画面はnonproductionかつFake provider選択時だけ利用できます。POSTはsame-origin、注文cookie、公開参照、Fake Session IDを照合し、決済paidと注文confirmedを同一transactionで更新します。通常の監査と注文確認outboxを使い、重複完了では二重生成しません。productionでは画面・APIとも無効です。
- 配送見積もり、Checkout、注文access、注文状況の公開経路には、Vercelのspoof防止済みclient headerと専用secretから作るHMAC keyを使ったSupabase固定窓rate limitを適用します。平文IP・店舗slug・注文参照・tokenはbucketへ保存しません。write APIは本文や副作用より前にJSON Content-Typeとsame-originを検証し、productionはHTTPSの`APP_ORIGIN`とVercel trusted proxy modeだけを許可します。全経路のsecurity headersと429の`Retry-After`も実装済みです。本番前にはVercelの入口・Observability・log drainへメールquery tokenが残らないことを手動確認します。
- 準備状態の実変更は`confirmed`かつpaidの注文だけに限定し、TypeScript domain、service-role RPC、直接更新を受けるDB triggerで同じ前提を強制します。管理APIは検証済みsession userをRLSで認可し、RPCもactive membershipを再検証します。pending、failed、cancelled、problem、completedからの準備開始は拒否します。同じ準備状態へのreplayは変更も監査も発生しない冪等なno-opとして返します。
- 監査主体はuser UUIDまたは`webhook:*`・`cron:*`・`system:*`のどちらか一方を必須とし、状態変更RPCからtransaction-local contextでtriggerへ渡します。service roleによる監査行の直接追加、actorなし・二重actor、actionに許可されていないmetadataをDBで拒否します。配送状態の変更も監査対象です。
- 商品optionの正規モデルと追加料金は未確定です。公開Checkoutはoption fieldをstrict schemaで拒否し、Repositoryも送信しません。公開注文作成RPCは既存の原子的処理を非公開coreへ隔離したうえで、`product_id`と`quantity`以外を拒否します。将来、信頼済みoption IDと価格検証を実装するまで`options_snapshot`は空配列です。
- Uber DirectはOAuth、Create Quote・Create Delivery adapter、非production限定Fake、外部送信前の配送operation予約、provider送信と成功・拒否・結果不明の記録まで実装済みです。結果不明は照合まで二重配送をblockします。Webhookはraw body HMAC-SHA256、専用signing key、厳格なstatus schema、Route Handler、durable inbox、event ID重複排除、改ざん再送拒否、自社operation IDとUber delivery IDの照合を実装しています。配送作成transactionよりWebhookが先着した場合も、同一payloadの再送で回復できます。配送状態への適用、provider event時刻の順不同規則、FAILED・return mapping、再処理・定期照合、手動配送依頼APIは未実装です。
- 決済は非production限定のFake Checkout境界に加えて、Stripe Checkout Session作成adapterと署名検証付きWebhookまで実装済みです。Webhookはraw body署名検証、内部ID・金額・通貨照合、inbox重複排除、順不同拒否、決済と注文確認の原子的な適用を行います。
- StripeとUber Directは、出典・確認日・匿名化規則付きfixture contract testを通常CIで実行します。実networkの公式test mode smokeは手動workflowへ分離し、credential不足をskipせず失敗させます。Stripe smokeはtest keyだけを許可して作成Sessionをexpireし、Uber smokeは配送を作らずOAuthとquoteだけを確認します。Uber実credentialを使った公式Test mode疎通、Stripe sandbox疎通、実メール送信、本番環境の設定は未実施です。
- 管理商品APIはauthenticated sessionのactive membershipとservice-role RPC内のactor membershipを再検証します。作成・更新は本文hash付き冪等キーを使い、価格変更時は現行期間を閉じて新しい価格期間を作り、商品actor監査を残します。画面では商品名、説明、税込価格、税率、表示順、公開・販売状態、画像を管理します。商品画像はJPEG・PNG・WebP、5MiB以下に限定し、拡張子・MIME type・signatureを検証して非公開Supabase Storageへ保存します。DBには店舗・商品でscopedなpathだけを保持し、公開側は同一オリジンrouteで配信します。差し替え時は旧object、DB更新失敗時は新規objectを削除します。
- CIは全PRとmain pushで、外部service不要の高速品質jobと、ローカルSupabaseをfresh resetしてpgTAP・DB lintを行う独立jobを実行します。Vitestはstatements 85%、branches 78%、functions 90%、lines 88%を下限として自動判定します。外部providerの実network smokeは通常CIに含めず、承認付きの手動workflowだけで実行します。
- Checkoutの競合はtest専用`dblink` sessionとDB lock barrierで同期し、同一keyの同一・異payload、配送見積もり二重消費、provider失敗後の同時再試行、遅い失敗の全rollbackを実connection間で検証します。fixtureは実行ごとのUUIDで分離し、test用schemaとextensionを終了時に除去します。
- 公開メニューは依存生成から分離したhandler境界を持ち、配送見積もりとともに成功、入力・guard・既知error・未知error、cache、request ID、情報非露出を通常Vitestで固定しています。全公開・未認証入口とtestの対応は[テスト戦略](testing-strategy.md)を正とします。
- 初期のremote検証には個人Supabaseアカウント上のdevelopment専用Projectを使用します。実顧客情報は保存せず、本番前に事業所有のOrganizationとProjectを新設してmigrationから再構築します。
- 外部serviceの本番account、契約、請求、本人確認、入金・支払情報は先方が所有します。Stripeは先方所有accountの登録と開発者招待まで完了しました。Uber Directは認証待ちで、原因を推測せず返信を待っています。password、MFA code、API secret、Webhook signing secretはメール等で受け渡しません。残る登録と権限準備は[#44](https://github.com/hiratannnnnn/orderflow/issues/44)、credential取得後の実network smokeは[#20](https://github.com/hiratannnnnn/orderflow/issues/20)を正とします。
- 2026-09-04の先方ミーティングで、初期展開は小規模な個人注文よりも企業・法人の大口注文獲得を優先し、個人向けとは別の法人向けページを主導線とする方針になりました。具体的な受注フローは[#40](https://github.com/hiratannnnnn/orderflow/issues/40)で要件を確定するまで実装しません。
- 2026-09-08時点の注文方針は、原則オンラインで完結し、店舗が確認を必要と判断した場合だけ店舗から顧客へ電話するものです。店舗の最終確認後に注文メールを送る想定ですが、メールとカード決済の正確な順序は未決定です。最新の整理は[#48](https://github.com/hiratannnnnn/orderflow/issues/48)を正とし、以前の必須電話案は実装根拠にしません。
- MVPの支払い方法はカードだけとする案が有力です。ただし、決済を店舗確認の前後どちらに置くかは#48で確定します。[#41](https://github.com/hiratannnnnn/orderflow/issues/41)の例外決済は先行実装しません。
- 公開トップと法人向け説明ページを初期実装し、法人・大口注文を主導線、有効な公開店舗slugがある場合の個人向け注文を副導線にしました。セルフレビュー後の安全条件と公開前調整は[法人向けUI構成](corporate-ui.md)と[#42](https://github.com/hiratannnnnn/orderflow/issues/42)を正とします。電話相談後の確認・決済と管理側の注文案作成は未実装で、#40確定後に分割します。
- 期間、上限、回数、容量などの現行値を[可変パラメータ台帳](configuration-parameters.md)へ棚卸しし、店舗業務値はDB、deployment値は環境変数、技術安全値はcode、外部制限は公式仕様を正とする境界を明示しました。法人注文、保持期間、改善要望の未決定値は仮実装せず、#40、#28、#45へ結び付けています。
- ルートの [README](../README.md) は入口であり、詳細なプロジェクトコンテキストはこの `docs/` ディレクトリで管理します。

## プロダクトの目的

複数の食品・スイーツ店舗を扱う、専用性の高い注文システムを構築します。初期展開では企業・法人の大口注文を主要な対象とし、法人向けページを主導線にします。既存の個人向け注文は別導線として残しますが、公開時の位置付けは#40で確定します。顧客の注文体験、注文に関する業務ルール、店舗運用は自社システムで管理し、決済は外部決済プロバイダー、実配送はUber Directへ委ねます。

優先するのは、注文、支払い、商品の準備、配送、完了記録までの一連の流れを確実に動かすことです。幅広いECプラットフォームを作ることではありません。

## 変更してはいけない基本制約

- 支払い済みかどうかは採用した決済プロバイダーのサーバー側情報で検証する。ブラウザのリダイレクトだけを根拠にしない。
- クレジットカード番号、セキュリティコード、磁気ストライプ情報などのカード情報は、自社で取得・保存・処理しない。
- カード入力画面は自社で実装せず、採用した決済プロバイダーのホスト型決済画面へ委任する。
- 商品価格と注文合計は、サーバー側の信頼できるデータから計算する。
- 決済プロバイダーとUber Directの秘密情報をブラウザやGitに出さない。
- 外部serviceのpassword、MFA・復旧code、API secret、Webhook signing secretをメール、chat、Issue、提出資料で受け渡さず、個別userの招待と承認済みsecret storeへの直接登録を優先する。
- 1つの注文に対する配送依頼は冪等に処理し、重複作成を防ぐ。
- 決済プロバイダーとUberのWebhookは、再送、重複、順不同のイベントに耐えられるようにする。
- MVPでは、店舗が商品の準備を終えた後にUber Directへ手動で配送依頼する。
- LINEは任意の導線であり、注文ドメインの必須依存にしない。
- 顧客向け注文ではMVPで必須ログインを求めず、ゲスト注文を基本にする。
- 店舗向け画面と、注文・返金・配送などの操作には認証と権限管理を必須にする。
- 管理者認証はSupabase AuthのメールMagic Link、PKCE、CookieベースのSSR sessionを採用する。数値コード入力と自己signupは提供しない。
- 店舗担当者がコード変更やデプロイなしで、商品情報・価格・販売状態・表示順・画像を更新できるようにする。
- 商品画像はSupabase Storageへ保存し、商品レコードには画像の参照情報だけを保存する。
- 現行実装の自動受付可否は、注文商品の合計個数と希望配送までの時間で判定する。1時間未満は受付不可、1時間以上24時間未満は30個まで、24時間以上48時間未満は80個まで、48時間以上はシステム上の上限なしとする。上限超過時の扱いは#48・#40で更新し、顧客から店舗へ電話することを通常導線にしない。
- 価格・税率はコードや環境変数に埋め込まず、期間付きの信頼できる設定として管理する。同一商品の価格期間は重複させず、注文時点の計算結果を注文へ保存する。
- 現行実装では決済確認後に注文受付メールを送り、安全な注文状況リンクを含める。将来の送信時点は店舗最終確認とカード決済の順序を#48で確定後に更新する。
- すべての商品、注文、在庫、価格、管理者権限は、テナントと店舗の境界内で扱う。
- 顧客都合による決済後の注文変更、キャンセル、返金はMVPのセルフサービスとして提供しない。店舗側の問題が判明した場合の例外対応は追加確認する。
- 通貨はJPYとし、金額は1円単位の整数で保存する。顧客表示は税込み、端数は1円単位で四捨五入する。
- MVPの顧客請求送料はUber Directの配送見積額と同額とし、近距離・遠距離間で平均化しない。注文へ見積額と確定送料を区別して保存する。
- 注文時に顧客の電話番号を必須で取得し、店舗側で問題が判明した場合の連絡に使う。電話番号をログや不要なレスポンスへ出さない。
- 顧客のカード情報は保存しない。メールアドレスとLINEユーザー識別子は、明示的な連携時だけ任意の顧客識別情報として保存する。
- MVPの支払い方法はカードだけとする案が有力だが、店舗確認に対する決済時点は#48で確定する。現行コードの事前決済を確定した将来仕様とはみなさず、決済済みでない注文を支払済みとして偽装しない。
- 外部APIの仕様は、推測ではなく各サービスの最新の公式ドキュメントに従う。
- Uber DirectのローカルFake providerはdevelopmentとtestだけで使用し、productionでは必ず拒否する。Fakeの成功を実連携の確認済みとみなさない。
- 決済のローカルFake providerもdevelopmentとtestだけで使用し、productionでは必ず拒否する。redirectだけを支払い成功の根拠にしない。

## 決定済みの技術方針

| 領域 | 方針 |
| --- | --- |
| ホスティング / アプリケーション | 現行コードはVercel向け設定を含む。初期本番はCloud Run東京を第一候補として#47で検証中 |
| ランタイム / パッケージマネージャー | Node.js 24系 / pnpm 10.33.0 |
| 永続データ | Supabase PostgreSQL |
| 画像ストレージ | Supabase Storage |
| 決済 | 外部決済プロバイダー（Stripeを第一候補）とサーバー側Webhook |
| 配送 | Uber Directの見積もり、配送、状態API / Webhook（原則必須） |
| 顧客導線 | Webを基本とし、LINE Official Accountは任意 |

ORMは採用せず、Supabase clientとSQL関数を使用します。UIライブラリは実装上の必要性が明確になるまで追加しません。顧客はゲスト注文、管理者はSupabase AuthのメールMagic Link/PKCE認証という方針を採用します。

## 初期に決めるべき重大事項

「最初に決めるべきこと」は、営業時間のような運用設定ではなく、後から変更するとデータ移行や権限・APIの再設計が必要になる契約です。今回、以下を決定しました。

- 複数店舗・テナントを前提とする
- 顧客都合による決済後の注文変更、キャンセル、返金はMVPのセルフサービスとして提供しない
- 通貨はJPY、税込表示、1円単位で四捨五入する
- 顧客請求送料はUber Directの見積額をそのまま使い、初期運用では一律化しない
- 自動受付上限は希望配送までの時間と注文合計個数で判定し、上限超過は電話相談とする
- 決済は外部プロバイダーを抽象化し、Uber Directは原則必須とする

顧客情報の保存は、ゲスト注文のメールアドレスを基本とし、LINEユーザー識別子との紐付けは明示的な連携時だけ行う一般的な構成を採用します。保存期間や匿名化の具体値は、実装時にサービス運用ポリシーとして定めます。

営業時間、メール業者、画像サイズ、UIなどは、これらの契約を変えずに後から設定・交換できます。

## 作業終了時点と再開条件

Supabase接続基盤、業務スキーマ、受注判定、価格計算、原子的な注文作成、確定済み範囲の状態遷移とDB不変条件、公開メニューAPI、配送見積もりAPI、冪等なCheckout開始API、token保護された注文状況API、再利用可能なメールaccess確立route、メールworkerと起動endpoint、明示的な再送の内部境界、非production用Fake決済結果適用、Fake主要HTTP flowの結合テスト、管理注文一覧・詳細・調理状態変更APIと店舗向け画面まで用意できています。

2026-09-03の引き継ぎ時点で、repository内だけで確定できる主要実装と敵対的レビューは一巡しています。直近の通常検証はVitest 84 files / 460 tests、DB検証はpgTAP 21 files / 587 testsで成功しています。現在のIssue分類と残作業は[GitHub Issueの現況](issue-status.md)を正とします。

再開時は次の順で判断します。

1. [#48](https://github.com/hiratannnnnn/orderflow/issues/48)で店舗発信の確認電話、店舗最終確認、注文メール、カード決済の順序を確定する。
2. #48の結果を[#40](https://github.com/hiratannnnnn/orderflow/issues/40)・#41・#29と関連文書へ反映し、実装可能な単位へ分割する。
3. [#47](https://github.com/hiratannnnnn/orderflow/issues/47)でSupabase FreeとCloud Run東京の動作・費用を検証し、#46の定期確認方法を定める。
4. [#43](https://github.com/hiratannnnnn/orderflow/issues/43)の中央台帳を基準に、新しく確定した業務値の正、snapshot、監査、同期testを確認する。
5. [#44](https://github.com/hiratannnnnn/orderflow/issues/44)はStripe準備済み・Uber Direct認証待ち。Uberのcredentialを承認済みsecret storeへ登録できたら#20の外部smokeを実行する。#24・#25は#47のホスト構成確定後に実行方法を更新する。
6. 保持期間決定後に#28のcleanupを実装する。

先方回答や外部環境がない状態で、法人向けフォーム、電話番号、配送状態mapping、キャンセル・返金、保持期間を推測実装しません。進捗を表す文書と実装が食い違う場合は、`main`ブランチのコードとmigrationを実装状況の正とし、この文書を更新します。

詳細な順序は [開発ガイド](development.md) を、状態と不変条件は [ドメインモデル](domain-model.md) を参照してください。

バックエンドのAPI境界、データモデル、Webhook、認証・認可、再試行、未決定事項は [バックエンド実装方針](backend-implementation.md) にまとめています。
