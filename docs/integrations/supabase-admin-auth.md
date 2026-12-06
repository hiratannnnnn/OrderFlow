# Supabase管理者認証

## 採用する方式

店舗管理者はSupabase AuthのメールMagic Link、PKCE、CookieベースのSSR sessionで認証します。このリポジトリで「メールOTP」と呼んできた範囲は、数値コード入力ではなく`signInWithOtp`が送るMagic Linkを使います。パスワード認証と管理者の自己登録は提供しません。

- `POST /api/admin/auth/otp`はメールアドレスを受け、登録有無にかかわらず同じ202応答を返す。
- `shouldCreateUser: false`とSupabase Authのsignup無効化を併用し、未登録メールからuserを作らない。
- `/auth/callback`はPKCE codeをsessionへ交換し、同一originの`/admin`配下だけへ303 redirectする。
- `proxy.ts`は管理経路で`getClaims()`を呼び、期限が近いsession cookieをrequestとresponseの両方へ反映する。
- Server Componentと管理APIは認可時に`getUser()`でAuthへ照会し、`getSession()`のローカル値を信頼しない。
- logoutはsame-origin POSTだけを許可し、local sessionを破棄する。

認証レスポンス、callback、管理画面は`no-store`です。認証code、session token、メールアドレスをログや監査metadataへ保存しません。Magic Link送信は公開APIと同じ共有DB rate limitを使い、clientごとに5回/60秒へ制限します。

## 店舗認可とactor

認証と店舗認可は別です。検証済みuser IDで、user session clientから対象店舗のactiveな`admin_memberships`を取得します。RLSで別userのmembershipを不可視にし、application層でも対象store IDを照合します。roleは`owner`、`manager`、`staff`だけです。

注文受付メール再送APIと調理状態変更APIは、bodyからactor IDを受けません。検証済みsessionのuser IDをmembershipで認可し、そのIDをservice-role RPCへ渡します。RPCもactive membershipを再検証し、監査へactorを記録します。これにより、ブラウザ、application、DBの三境界で店舗外操作となりすましを拒否します。

## ローカルとホスト環境の設定

ローカルSupabaseは`supabase/config.toml`でsignupを無効化し、次のcallbackだけを許可しています。

```text
http://127.0.0.1:3000/auth/callback
http://localhost:3000/auth/callback
```

管理者userはSupabase Dashboardまたは権限を限定した管理手順で事前作成し、その後に対象店舗のmembershipを作成します。公開signup APIから作成しません。

ホスト済みdevelopment Projectでは、AuthのSite URLとRedirect URLsへ実際の`APP_ORIGIN`および`APP_ORIGIN/auth/callback`を完全一致で登録し、signupを無効化します。メールテンプレートのcallbackがPKCE codeをアプリへ返すことも確認します。ローカルのunit・HTTP contract・RLSテストは完了していますが、ホスト済みSupabaseからの実メール送信とsession cookie確立は未確認です。

## 実装済み境界

- `/admin/login`
- `POST /api/admin/auth/otp`
- `GET /auth/callback`
- `POST /api/admin/auth/logout`
- `/admin`のmembership一覧
- `GET /api/admin/stores/{storeId}/orders`
- `GET /api/admin/stores/{storeId}/orders/{orderId}`
- `POST /api/admin/stores/{storeId}/orders/{orderId}/confirmation-resend`
- `POST /api/admin/stores/{storeId}/orders/{orderId}/preparation`

管理注文一覧は状態filterと最大50件のopaque keyset cursorを持ち、連絡先・配送先PIIは詳細だけで返します。どちらも検証済みuser sessionとapplication membershipを通り、authenticated専用RPCでも`auth.uid()`のactive membershipを再検証します。provider ID、token、tenant内部情報はpayloadへ含めません。

商品・配送の管理APIと各管理画面は未実装です。監査はuser actorとnamespacedなWebhook・Cron・system actorを排他的に表し、状態変更RPCがtransaction-local contextを設定してtriggerへ渡します。service roleによる監査行の直接追加は禁止しています。[#26](https://github.com/hiratannnnnn/orderflow/issues/26)には、まだ存在しない手動配送依頼APIへ検証済み管理者actorを接続する作業だけを残します。
