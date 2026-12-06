# 開発ガイド

## 開発原則

このリポジトリを変更するときは、以下を守ります。

1. 現在の要件を満たす最小限の変更を優先する。
2. 必要になる前に汎用的な抽象化を導入しない。
3. 業務ロジックを外部APIクライアントから分離する。
4. 決済プロバイダー固有のコードを分離する（Stripeを第一候補とする）。
5. Uber固有のコードを分離する。
6. ブラウザから送られた価格や合計を信頼しない。
7. Webhookハンドラーを冪等にする。
8. 後続のコールバックに依存する前に外部IDを保存する。
9. 秘密情報をクライアント側へ公開しない。
10. 明示的に依頼されない限り、ShopifyなどのECプラットフォームを追加しない。
11. 明示的に依頼されない限り、LINE固有の依存をコア注文ドメインへ追加しない。
12. フロントエンドの画面遷移だけで支払い成功と判断しない。
13. 現在の要件で明示的に求められない限り、Uberの配送を自動依頼しない。
14. 決済プロバイダー、Supabase、Vercel、Uberの未確認のAPI挙動を推測で実装しない。
15. 外部APIの詳細が不確かな場合は、実装前に最新の公式ドキュメントを確認する。
16. UIはドメインモデル、API契約、状態遷移、外部連携が固まってから実装する。
17. 見た目の作り込みは機能フローの検証後に行う。

## 実装順序と現在地

次の具体的な作業はルートの [TODO](../TODO.md)、GitHub Issueの残作業は[Issueの現況](issue-status.md)、実装上の選択と依存順序は [実装方針と技術決定](implementation-decisions.md) を正とし、バックエンドの責務と業務上の未決定事項は [バックエンド実装方針](backend-implementation.md) を参照します。

- [x] pnpmのバージョンを固定し、Next.js App Routerプロジェクトと検証基盤を初期化する。
- [x] `Tenant`、`Store`、管理者メンバーシップと、冪等性・Webhook受信・監査ログの技術基盤を定義する。
- [x] Supabase接続とlocal DB testの最小基盤を追加する。
- [x] `Product`、`Order`、`OrderItem`、`Payment`、`Delivery`、受注条件・価格のスキーマとマイグレーションを定義する。
- [x] testを先に置き、受注判定と価格計算を実装する。
- [x] testを先に置き、準備、決済結果、注文確定・完了の確定済み状態遷移を実装する。
- [x] pgTAPを先に置き、原子的な注文作成と配送見積もりの一回限りの消費をDB関数に実装する。
- [x] 状態遷移の入口、完了条件、監査と通知outboxをDBでも強制する。
- [x] 公開メニュー用のDB関数、mapper、Repository、Route Handlerを実装する。
- [x] Uber Directの公式仕様を確認し、配送見積もりadapter、保存RPC、公開Route Handlerを実装する。
- [x] Uber Directアカウントなしで注文フローを進められる、非production限定のローカルFake providerを実装する。
- [ ] 公式provider仕様と業務判断の確定後に、配送mappingと例外状態遷移を実装する。
- [x] Checkout開始のRepository、API契約、入力バリデーション、冪等なDB処理を既存のエラー形式と接続する。
- [x] 注文access tokenを検証し、PIIを除外する注文状況RepositoryとAPIを実装する。
- [x] メールリンクtokenを注文専用cookieへ設定し、clean URLへredirectするrouteを実装する。
- [x] GET時一回限り消費と固定7日期限を廃止し、用途別token、期限内再利用、予約期間をカバーする期限へ修正する。
- [x] 注文確定outboxへaccess grant IDを付与し、平文を保存せずtoken hashを冪等発行・有効化する境界を実装する。
- [x] outbox jobを`SKIP LOCKED`でclaimし、lease、指数backoff、最大試行回数を適用するDB・Repository境界を実装する。
- [x] 非production用Fakeメールproviderと、平文tokenを永続化せず送信・有効化するworker use caseを実装する。
- [x] `CRON_SECRET`で保護したworker endpointとFake providerを通るHTTP application結合テストを実装する。
- [x] 冪等な再送job・access grant発行と、送信成功後だけ旧メールlinkを失効する内部境界を実装する。
- [x] Magic Link/PKCE sessionで保護した注文受付メール再送APIを実装する。
- [x] user・Webhook・Cron・systemを区別する監査actor契約と、service roleからの直接監査追加を禁止するDB境界を実装する。
- [x] Magic Link session、店舗membership、DB再認可を通る調理状態変更APIを実装する。
- [x] active membershipをapplicationとDBで検証し、PIIを用途別に絞る管理注文一覧・詳細APIを実装する。
- [x] ローカルDBでCron endpointから実outbox・access grantまで通すHTTP smoke testを実装する。
- [ ] 本番scheduler設定と実メールproviderを実装する。
- [x] 非production限定のFake決済画面と、paid・confirmedを原子的に適用するテスト経路を実装する。
- [x] Fake配送見積もりから決済後の注文状況まで、公開HTTP境界を結ぶ結合テストを実装する。
- [x] [#22](https://github.com/hiratannnnnn/orderflow/issues/22)で、最終メール試行中の並行再送をDB indexとRPCの両方で防ぐ。
- [x] [#23](https://github.com/hiratannnnnn/orderflow/issues/23)で、準備遷移にconfirmed・paidの横断前提を追加する。
- [x] [#24](https://github.com/hiratannnnnn/orderflow/issues/24)の公開APIにDB共有rate limit、write guard、production HTTPS、security headersを実装する（Vercel query log確認は本番前の手動ゲート）。
- [x] Stripeのホスト型Checkout Session作成adapterと署名検証付きWebhookを実装する。
- [ ] Stripe sandboxでCheckout・Webhook再送を疎通する。
- [ ] Uber Directの見積もり、配送作成、状態同期を連携する。
- [x] 店舗向けのMagic Link/PKCE認証、SSR session、active membership認可を実装する。
- [x] 店舗向けの商品管理、注文一覧・詳細、調理状態変更APIを実装する。
- [x] 店舗向け注文ボードから、発送済み・配達済みを権限検証・監査・冪等性付きで手動記録できるようにする。
- [ ] 店舗向けの手動配送依頼・再試行APIを実装する。
- [x] 店舗向け注文一覧・詳細、調理操作、商品一覧・作成・編集画面を実装する。
- [ ] 冪等性、数量上限と予約の同時実行、重複Webhook、外部API障害、照合処理を統合テストする。
- [x] [#30](https://github.com/hiratannnnnn/orderflow/issues/30)で顧客向け注文画面を公開APIへ接続し、Fake注文をPlaywrightで完走する。
- [x] [#21](https://github.com/hiratannnnnn/orderflow/issues/21)の第一段階として、顧客購入から実Magic Link管理ログイン、注文確認、調理開始・完了、発送済み・配達済みの手動記録までPlaywrightで完走する。
- [ ] 実際の注文フローを確認する。
- [ ] 最後にUIの見た目、レスポンシブ対応、アクセシビリティを仕上げる。

実際の店舗運用を確認する前に、完全自動化へ最適化しないでください。

## ローカルSupabase

Dockerの導入、socket権限、グループ変更の反映、サンドボックス障害との切り分けは [DockerとローカルSupabase](docker.md) を参照してください。

Dockerを起動した状態で、次の順に実行します。

```bash
pnpm supabase:start
pnpm verify:db
```

`supabase:start`はローカルサービスを起動し、未適用のmigrationと`supabase/seed.sql`を適用します。DBをmigrationから作り直す場合は`pnpm db:reset`、停止するときは`pnpm supabase:stop`を使います。

## 検証コマンド

顧客・管理画面を手動で確認する場合は`pnpm dev`を実行します。ローカルSupabaseが停止中なら自動起動し、E2E専用店舗、管理者Auth、membership、Fake provider設定を用意して`http://127.0.0.1:3100/`を起動します。ルートの開発メニューから顧客注文、管理者ログイン、開発メール受信箱へ移動できます。開発メール受信箱の実体はローカルSupabaseに同梱されたMailpitで、管理者ログイン用のMagic Linkを外部へ送信せず確認するための開発ツールです。開発中の管理ログイン画面にはfixture管理者メールを自動入力します。注文受付メールは現在Fake providerのため実送信されず、`pnpm worker:email`は初回・再送jobの状態遷移だけを処理します。顧客画面は未認証、管理画面は実Magic Link sessionという本来の権限境界を維持しますが、開発者の起動・画面入口は一つです。顧客注文の開発用自動入力にも架空アドレスだけを使います。このfixtureとメニューは開発command専用でproductionには出ません。初回起動時に作成した店舗、商品、価格、受付ルールと、管理画面から更新した商品画像はDocker volumeに保存し、次回起動時も維持します。`Ctrl+C`では注文・決済・配送と一時的な管理者fixtureだけを削除し、このcommand自身が起動したSupabaseだけを停止します。既に動いていたSupabaseは停止しません。

OrderFlowのローカル実行環境をまとめて終了する場合は`pnpm clean`または同義の`pnpm dev:stop`を使います。同じworkspaceを作業directoryにしているNext.js development serverと顧客test runnerだけへ`SIGTERM`を送り、注文などの実行データと一時的な管理者fixtureを削除してからlocal Supabaseを停止します。永続化した店舗・商品設定と商品画像、他のrepositoryのNode.js process、無関係なDocker container、build成果物は対象にしません。

通常の変更は`pnpm verify`でformat、lint、型、coverage付きunit test、本番buildをまとめて検査できます。高速なunit testだけを実行する場合は`pnpm test`、coverage下限まで判定する場合は`pnpm test:coverage`を使います。顧客購入または管理注文flowを変更した場合は、ローカルSupabaseとPlaywright Chromiumを用意して`pnpm test:e2e`も実行します。E2E fixtureは固定test tenantと管理userだけを前後に作成・削除し、共有seedや既存tenantを変更しません。SQL migrationやRLSを変更した場合は、これに加えて`pnpm verify:db`を必ず実行します。このcommandはローカルDBをmigrationから再構築してからpgTAPとDB lintを実行するため、開発用データは消去されます。

CIのbranch protectionでは`CI / Fast quality`、`CI / Database integration`、`CI / E2E smoke`をrequired checkにします。すべてを全PRとmain pushで実行し、E2Eはlocal SupabaseとFake providerだけを使います。
