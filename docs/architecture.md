# アーキテクチャと責務の境界

## システム構成

```text
顧客
  ↓
自社注文サイト
  ↓
Vercel上のアプリケーション
  ├─ Supabase：テナント / 店舗 / 商品 / 注文 / 顧客 / 配送状態 / 商品画像
  ├─ 外部決済プロバイダー（Stripeを第一候補）：決済
  └─ Uber Direct API：配送見積もり / 配送依頼 / 配送状態
```

```text
┌──────────────────────────┐
│ 自社アプリケーション     │
│                          │
│ 商品                     │
│ カート                   │
│ 注文ロジック             │
│ 顧客入力                 │
│ 店舗運用UI               │
│ 業務ルール               │
│ 状態のオーケストレーション│
└─────────────┬────────────┘
              │
      ┌───────┴────────┐
      │                │
      ▼                ▼
決済プロバイダー     Uber Direct
      決済              配送
      │                │
      └───────┬────────┘
              ▼
          Supabase
        永続データ
```

## 責務の境界

自社アプリケーションは、テナント・店舗境界、商品、カート、注文ロジック、顧客入力、店舗運用、業務ルール、状態のオーケストレーションを担当します。Supabaseは自社アプリケーションの状態の情報源です。決済状態は採用した決済プロバイダー、配送状態はUber Directを正とします。外部IDと、自社の運用に必要な状態はデータベースに保存します。

## 現時点の技術方針

| 領域 | 想定技術 |
| --- | --- |
| フロントエンド / バックエンド | Next.js App RouterをVercelへデプロイ |
| ランタイム / パッケージマネージャー | Node.js 24系 / pnpm 10.33.0 |
| データベース | Supabase PostgreSQL |
| 画像ストレージ | Supabase Storage |
| 決済 | 外部決済プロバイダー（Stripeを第一候補） |
| 配送 | Uber Direct API（原則必須） |
| 顧客導線 | Webを基本とし、LINE Official Accountは任意 |

App Router、検証基盤、ORMを使わないSupabase clientとSQL関数、業務モデルの基本スキーマは確定しています。Uber Directの見積もりadapterと、配送・決済・メールのnonproduction用Fake provider、メールoutbox workerまで実装済みです。Stripe、Uber Direct配送作成・Webhook、実メールproviderは未実装です。UIライブラリはまだ固定しません。顧客はゲスト注文、管理者はSupabase AuthのメールMagic Link/PKCE認証という方針を採用しています。実装上の理由なしに主要な依存ライブラリを選定してはいけません。

## サーバー境界

権限のある外部APIはサーバーからのみ呼び出します。

```text
ブラウザ → 自社バックエンド → 決済プロバイダー / Uber Direct
```

ブラウザから決済プロバイダーやUber Directを秘密情報付きで直接呼び出してはいけません。業務ロジック、信頼できる価格計算、外部API呼び出し、Webhook処理はサーバー側に置き、UIコンポーネントへ直接埋め込まないでください。

## ホスティングと処理の境界

Vercelには、フロントエンド、サーバーサイドルート、決済プロバイダーWebhookエンドポイント、Uber連携ルート、店舗向け管理UIを配置できます。再試行、キュー、定期的な照合、長時間処理が必要になった場合、それらを同期リクエストの中に隠さず、明示的に設計します。

## コード構成

App Routerを `src/app`、サーバー専用の技術基盤と純粋な業務ロジックを `src/server`、共有設定と生成DB型を `src/lib` に配置しています。受注判定、価格計算、外部provider adapterとFakeを分離しています。実providerを追加する場合もドメインとプロバイダーの境界を明確に保ちます。

```text
src/
  app/
  server/
    domain/
    webhooks/
    idempotency/
    auth/
    audit/
    http/
    security/
  lib/
    config/
    supabase/

supabase/
  migrations/
  tests/database/
```

今後のディレクトリ名は実装に合わせて決めます。重要なのは依存方向です。業務ロジックをUIコンポーネントに埋め込まず、外部サービスごとのコードも分離します。
