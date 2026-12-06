# 外部連携

ブラウザが直接話す相手は自社バックエンドだけにします。外部サービスの認証情報と、サービス固有の処理はサーバー側に置きます。

## 連携ドキュメント

- [Stripe](stripe.md)：決済プロバイダー候補としてのCheckout、決済状態、Webhook
- [Uber Direct](uber-direct.md)：見積もり、配送作成、状態同期
- [注文受付メール](order-confirmation-email.md)：安全な注文リンク、Fake provider、worker再試行
- [Supabase管理者認証](supabase-admin-auth.md)：Magic Link、PKCE、SSR session、店舗認可
- [プラットフォームとセキュリティ](platform-and-security.md)：Supabase、Vercel、環境変数、秘密情報の扱い
- [外部provider契約テスト](provider-contract-testing.md)：出典付きfixture、公式test modeの手動smoke、secret・test data運用

## 外部連携に共通するルール

- 各サービスの最新の公式ドキュメントを使い、API項目を推測で作らない。
- 後続のコールバックに依存する前に、外部IDを保存する。
- Webhookハンドラーを冪等にする。
- 各サービスの状態は、そのサービスを正として扱う。
- サービス固有のコードをコアドメインロジックから分離する。
