# プラットフォームとセキュリティ

## Supabase

SupabaseはPostgreSQLデータベースと関連するマネージドサービスを提供します。以下をPostgreSQLの主な永続データとして扱います。

- 商品
- 注文と注文商品
- 配送に必要な顧客情報
- 決済の参照情報
- 配送の参照情報
- 店舗運用の状態

スキーママイグレーションはバージョン管理します。マイグレーションへ反映せず、本番スキーマを手動変更してはいけません。機微情報は最小限にし、決済カード情報は取得・保存・処理しません。

監査ログはuser UUIDまたは名前空間付きsystem actorのどちらか一方を必須とし、service roleからの直接INSERTを許可しません。状態変更RPCが検証したactor contextをtriggerへ渡し、action別metadata allowlistとサイズ上限をDBで強制します。

## Vercel

アプリケーションはVercelへのデプロイを想定します。Vercelには、フロントエンド、サーバーサイドルート、決済プロバイダーWebhookエンドポイント、Uber連携ルート、店舗向け管理UIを配置できます。

すべてのバックグラウンド処理や長時間処理を通常のリクエストハンドラーに入れてよいとは限りません。再試行、キュー、定期的な照合、長時間処理は明示的に設計します。

公開APIのclient識別には、Vercelが上書きしてspoofingを防ぐ`x-vercel-forwarded-for`だけを使用します。通常の`x-forwarded-for`は攻撃者が送った値と区別できないため、rate-limit keyには使いません。[Vercelのrequest headers](https://vercel.com/docs/headers/request-headers)を参照してください。本番は`VERCEL=1`を確認した上で`PUBLIC_API_TRUSTED_PROXY=vercel`だけを許可し、headerがない場合はfail-closedにします。[Vercelのsystem environment variables](https://vercel.com/docs/environment-variables/system-environment-variables)も参照してください。

## 公開HTTP境界

匿名で利用する次の経路は、Supabase PostgreSQL上の原子的な固定窓counterで制限します。Vercel Functionsのメモリ内counterはinstance間で共有されないため使用しません。

| scope | 経路 | 上限 |
| --- | --- | --- |
| `delivery_quote` | 配送見積もりPOST | clientごとに20回/60秒 |
| `checkout` | Checkout POST | clientごとに10回/60秒 |
| `order_access` | メールaccess GET | clientごとに30回/60秒 |
| `order_status` | 注文状況GET | clientごとに120回/60秒 |
| `admin_auth` | 管理者Magic Link送信POST | clientごとに5回/60秒 |

- client IPはDBへ保存せず、scopeとclientだけから作るHMAC-SHA256の43文字base64url hashだけを保存する。resourceをkeyへ含めず、存在しないslugや注文参照のrotationによる上限迂回とbucket行の増加を防ぐ。
- rate-limit DB操作の失敗や不正な応答は503として拒否し、制限を迂回させない。
- 上限超過は`RATE_LIMIT_EXCEEDED`、HTTP 429、`Retry-After`、`retry_after_seconds`を返す。
- 配送見積もりとCheckoutは本文を読む前に、`Content-Type: application/json`と`Origin === APP_ORIGIN`を検証する。単純cross-origin POSTや異なるOriginでは外部providerやDBを呼ばない。
- 全経路へCSPの`frame-ancestors 'none'`、`nosniff`、referrer、permissions headerを付け、productionだけHSTSを追加する。開発HTTPへHSTSを返さず、未確認のsubdomainへ`includeSubDomains`を適用しない。access tokenを受けるredirectは追加で`Referrer-Policy: no-referrer`と`Cache-Control: no-store`を維持する。

固定窓bucketは期限後の次回requestで原子的にresetします。期限切れ行の物理削除は正しさに不要ですが、運用開始後は件数を監視し、必要なら`expires_at` indexを使う定期削除jobを追加します。

## 商品画像（Supabase Storage）

商品画像はデータベースの行にバイナリとして保存せず、Supabase Storageへ保存します。商品レコードにはバケット名とオブジェクトパスなどの参照情報を保存します。

MVPでは、顧客が閲覧する画像は公開読み取り可能なバケット、アップロード・差し替え・削除は認証済みの店舗管理者だけに許可する構成を候補とします。Storageの操作にはRLSポリシーを設定し、Supabaseのservice keyはブラウザへ公開しません。[Supabase Storageのアクセス制御](https://supabase.com/docs/guides/storage/security/access-control)

画像の形式とサイズをサーバー側でも検証します。可能な限り既存ファイルを上書きせず、新しいパスでアップロードしてから商品レコードの参照を更新し、不要になった古い画像を後で削除します。

## 秘密情報と環境変数

秘密情報をコミットしてはいけません。ローカルでは必要に応じて`.env`を使い、秘密ファイルをGitの管理対象外にします。実装済みの基礎変数は以下です。

```text
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
SUPABASE_SECRET_KEY
APP_ORIGIN
PUBLIC_API_RATE_LIMIT_SECRET
PUBLIC_API_TRUSTED_PROXY
ORDERFLOW_PUBLIC_STORE_SLUG
ORDERFLOW_PUBLIC_PHONE
ORDERFLOW_PUBLIC_PHONE_HOURS
```

`PUBLIC_API_RATE_LIMIT_SECRET`は32 byte以上の独立したrandom secretです。他のtoken導出やprovider credentialと共有しません。ローカルは`PUBLIC_API_TRUSTED_PROXY=development`、Vercel本番は`vercel`とし、本番の`APP_ORIGIN`はHTTPSだけを許可します。秘密情報はサーバー側に限定し、Webhookの署名検証は必須とします。

`ORDERFLOW_PUBLIC_STORE_SLUG`、`ORDERFLOW_PUBLIC_PHONE`、`ORDERFLOW_PUBLIC_PHONE_HOURS`は公開トップと法人向け説明に表示する公開情報です。電話番号は数字、空白、括弧、ハイフンから正規化できる場合だけ`tel:`リンクとして表示し、未設定または不正な場合は準備中表示にします。店舗slugが未設定または不正な場合は個人向け注文リンクを表示せず、法人向け動的routeも構成済みslug以外を404にします。

`ORDERFLOW_CUSTOMER_TEST_MODE`は非production専用です。productionでは値が`1`でも開発fixtureや管理リンクを公開しません。

## 本番デプロイ前の手動ゲート

メールaccess URLはtokenをqueryに含み、最初のGETですぐclean URLへ303 redirectします。アプリケーションはquery tokenをlogへ出しませんが、platformの入口で記録される可能性はコードだけでは否定できません。本番公開前にVercel projectのrequest/access log、Observability、Analytics、外部log drainを実リクエストで確認し、query stringが保存・転送されないかredactionされることを証跡付きで確認します。確認できない構成ではメールaccess linkを有効化しません。実tokenや実顧客情報を確認用requestに使ってはいけません。

併せて次を確認します。

1. `APP_ORIGIN`が本番domainのHTTPS originだけである。
2. `PUBLIC_API_TRUSTED_PROXY=vercel`と`PUBLIC_API_RATE_LIMIT_SECRET`がProductionへ設定されている。
3. 429に`Retry-After`があり、異OriginのJSON POSTがprovider・DBの副作用なしで403になる。
4. HSTS、CSP、`X-Content-Type-Options`、`X-Frame-Options`がVercel responseにも残る。
5. rate-limit bucketに平文IP、店舗slug、注文参照、token、PIIがない。
