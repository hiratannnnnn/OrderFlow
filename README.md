# OrderFlow — 注文・配送管理システム

複数の食品・スイーツ店舗向けに、専用の注文システムを構築します。顧客の注文体験と業務ロジックは自社で管理し、決済と実配送は専門の外部サービスへ委ねます。

## プロジェクトの文脈

詳細な背景、スコープ、決定事項、制約は [`docs/`](docs/README.md) にまとめています。まずは以下を参照してください。

1. [TODO / 作業再開ガイド](TODO.md)
2. [作業コンテキスト](docs/context.md)
3. [プロジェクト概要とスコープ](docs/project-brief.md)
4. [アーキテクチャと責務の境界](docs/architecture.md)
5. [実装方針と技術決定](docs/implementation-decisions.md)
6. [バックエンド実装方針](docs/backend-implementation.md)
7. [ドメインモデルと状態機械](docs/domain-model.md)
8. [注文ライフサイクルと店舗運用](docs/order-lifecycle.md)
9. [外部連携](docs/integrations/README.md)
10. [開発ガイドと実装順序](docs/development.md)
11. [実装横断レビュー（2026-08-27）](docs/review-2026-08-27.md)

## 想定アーキテクチャ

```text
顧客
  ↓
自社注文サイト（Vercel）
  ├─ Supabase：テナント / 店舗 / 商品 / 注文 / 顧客 / 配送状態
  ├─ 外部決済プロバイダー（Stripeを第一候補）：決済
  └─ Uber Direct API：配送見積もり / 配送依頼 / 配送状態
```

LINE Official Account はWeb注文サイトへの導線として利用できますが、コアシステムの必須要素にはしません。

## MVPのゴール

最初のバージョンでは、以下の一連の流れを確実に動かします。

```text
顧客が商品を選択
        ↓
配送可否と送料を確定
        ↓
顧客が外部決済プロバイダーのホスト型画面で支払い
        ↓
店舗が支払い済みの注文を受け、商品を準備
        ↓
店舗がUber Directの配送を手動で依頼
        ↓
顧客が商品を受け取り、完了を記録
```

MVPでは、広範なEC機能や配送の自動化よりも、小さく、状態を追跡しやすい業務フローを優先します。

## リポジトリの状態

Next.jsとSupabaseの基盤、商品・価格・受注条件・注文・決済・配送・outboxの業務スキーマを実装済みです。顧客向けには商品選択、session cart、配送見積もり、hosted Checkout遷移、注文状況画面があります。店舗向けにはMagic Link認証、注文一覧・詳細、調理操作、商品一覧・作成・編集画面があります。

開発中の配送見積もりは、Uber Directアカウントを準備できるまで非production限定のローカルFake providerでも検証できます。実連携は公式Test modeで認証、住所判定、料金、地域制約、Webhook契約を最終確認します。

メールリンクはGET時に消費せず、Checkout用とメール用tokenを分離しています。注文確定outbox、lease・backoff付きworker、非production用Fakeメール、Cron認証endpoint、明示的再送まで実装済みです。StripeはCheckout Session作成adapterと署名検証付きWebhookまで実装済みです。実メールproviderとscheduler、Stripe sandbox疎通、Uber Directの配送作成・Webhookは未実装です。Fake providerはproductionで拒否します。

主要な注文flowは、専用fixtureを使うPlaywright smokeで商品選択、配送見積もり、Fake決済、注文状況、実Magic Linkによる管理ログイン、注文確認、調理開始・完了まで確認します。Vercel log、hosted Supabase、外部provider test modeは別の手動gateとして追跡し、未決定の例外状態遷移と配送mappingは推測で実装しません。正確な再開地点は[TODO](TODO.md)、Issue分類は[GitHub Issueの現況](docs/issue-status.md)を参照してください。

顧客画面と管理者画面を手動で試す場合は、次の一コマンドでfixtureと開発サーバーをまとめて起動できます。

```bash
pnpm dev
```

表示されたルートURLをブラウザで開くと、顧客注文、管理者ログイン、開発メール受信箱を一つの開発メニューから選べます。この受信箱はローカルSupabaseに同梱されたMailpitで、管理者ログイン用のMagic Linkを外部へ送信せず確認するために使います。注文受付メールは現在Fake providerのため実送信されません。注文後に別ターミナルで`pnpm worker:email`を実行すると初回注文受付メールjobの状態遷移だけを処理できます。管理者ログインでは画面に表示されたfixtureメールを入力し、開発メール受信箱のMagic Linkを開きます。注文詳細から再送を予約した後は、もう一度`pnpm worker:email`を実行すると再送jobの状態遷移を処理します。`Ctrl+C`でfixtureを削除し、このコマンドがSupabaseを起動した場合はSupabaseも停止します。

別ターミナルで起動したものも含め、OrderFlow workspaceの開発サーバー、顧客テストfixture、ローカルSupabaseをまとめて終了する場合は次を使います。

```bash
pnpm clean
```

`pnpm dev:stop`も同じ操作です。この`clean`はbuild成果物の削除ではなく、ローカル実行環境の停止専用です。他のworkspaceのNode.jsプロセスやDocker containerは停止しません。
