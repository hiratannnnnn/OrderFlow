# 外部サービス選定記録

> **2026-09-08更新:** 月額約8,000円の固定構成は採用せず、Supabase Freeと低コストな日本リージョンのホスティングから始める方向へ変更しました。本文に残るVercel Pro、Supabase Pro、月額約8,000円の記述は以前の比較記録です。現在の候補と検証は[#47](https://github.com/hiratannnnnn/orderflow/issues/47)を正とします。

## 文書情報

| 項目 | 内容 |
| --- | --- |
| 文書の目的 | 本システムで利用する外部サービスについて、候補比較、選定理由、費用、リスク、採用条件を先方の承認に耐える形で記録する |
| 対象 | Hosting、DB・認証・Storage、オンライン決済、配送、自動送信メール |
| 対象外 | 既存の独自ドメイン・DNS・業務メール。現在の環境で要件を満たせない場合だけ別途選定する |
| 評価基準日 | 2026-09-06 |
| 価格換算 | 1 USD = 150円。税、為替、従量課金は別途 |
| 文書状態 | 選定案。先方承認、契約審査、本番疎通の完了をもって運用確定 |

料金、規約、提供地域は変更されるため、契約操作の直前にも公式ページを再確認します。本資料の点数は製品の一般的な優劣ではなく、現在のOrderFlow注文システムに対する適合度です。

## 結論

| 分野 | 選定サービス | 判断 | 主な理由 | 新規登録時 | 本番利用時の主な費用 |
| --- | --- | --- | --- | --- | --- |
| Hosting | Vercel Pro | 初期リリースで採用 | 最初は構築・運用が簡単なVercelで安全にデプロイする。他の高度な構成で費用を下げられる可能性は、実測後に再評価 | 14日Pro trialはカード不要 | 20 USD／月から、超過従量 |
| DB・認証・Storage | Supabase Pro | 採用 | 注文管理には永続DBが必須。その代表的なmanaged PostgreSQLとして、Auth、RLS、API、Storageも一体提供し、現行DB・権限制御をそのまま運用可能 | Freeは0 USD、upgradeまでカード不要 | 25 USD／月から、Spend Cap初期有効 |
| オンライン決済 | Stripe | 採用 | ホスト型Checkout、Webhook、冪等性を含む実装・DB・テストが完了済み | 登録、初期費、月額費0円。支払用カード不要 | 国内カード決済成功額の3.6% |
| 配送 | Uber Direct | 採用（公開前確認あり） | 自社注文をUber Eatsへ掲載せず配送でき、self-serve test APIと日本向け料金が公開され、現行adapter・Webhookを実装済み | 登録時0円、カードは後から登録可能 | 初期費・月額最低利用料なし。1配送690円から、距離等で変動 |
| 自動送信メール | Resend | 採用（公開前確認あり） | Node.js API、SMTP、送信冪等キー、署名付きWebhookを一つの契約で扱える。初期は無料枠内の見込みだが、利用範囲により超過し得る | Freeはbilling情報・カード不要 | 月3,000通・1日100通まで0 USD。Proは20 USD／月で月50,000通・日次上限なし |

採用サービスについて、公開前に次を確認します。これは他社比較とは別の、実運用を開始するための確認事項です。

- Uber Direct: 店舗住所と代表的な配送先で提供可否、車両、積載量、料金、予約配送、キャンセル条件を確認し、production承認を得る。
- Resend: メール本文・metadata・log等が米国に保存されること、標準のメールデータ保持が30日であること、DPA・subprocessor・削除手順を先方が承認する。

Uber Directの圏外・取扱不能へ備える配送手段は別途開拓します。料金と連携条件が合わないPickGo・ハコベルを当然の代替候補とはしません。Resendのデータ条件を満たせない場合はAmazon SESの東京regionを中心に再設計します。

## 今回、新規契約しないもの

既存店舗が通常すでに利用している次の環境は、新しいサービスを押し付けず、現状確認を先に行います。

| 環境 | 確認事項 |
| --- | --- |
| 独自ドメイン・DNS | 現在のドメイン、DNS管理会社、管理担当者、DNS record追加方法、更新担当者 |
| 業務メール | 注文窓口、確定メールのFrom、顧客返信のReply-To、閲覧担当者、担当者変更時の引き継ぎ方法 |

システムが送るメールはResend、顧客からの返信は既存業務メールで受けます。既存環境で送受信・権限管理・引き継ぎができないと分かった場合だけ、Google WorkspaceやMicrosoft 365等を別途比較します。

## 選定方法

### 必須条件

次のいずれかを満たさない候補は、点数にかかわらず採用しません。

1. 日本の事業者が契約・利用できる。
2. 本件に必要なAPIまたは安全な管理画面操作を提供する。
3. secretをブラウザへ公開せず、署名検証等を使ってサーバー間連携できる。
4. 事業者側が契約、請求、データ、管理者権限を所有できる。
5. 本番利用条件と従量課金の確認手段がある。

### 評価軸

| 評価軸 | 重み | 評価内容 |
| --- | ---: | --- |
| 要件適合 | 30% | 業務フロー、必要機能、API、セキュリティ要件を満たすか |
| 現行実装との適合 | 25% | 既存コード、DB、テストを維持できるか。切替時の再実装・移行量 |
| 運用性 | 15% | 管理画面、監視、障害対応、権限委譲、開発者向け資料 |
| 費用・予測可能性 | 15% | 初期・固定・従量費、無料枠、Spend Cap、見積もり透明性 |
| Security・データ管理 | 10% | 認証、権限、署名、backup、データ保存地域・保持 |
| 継続性 | 5% | 日本での提供継続性、企業・ecosystem、代替手段 |

各項目を5点満点で採点し、`重み × 点数 ÷ 5`の合計を100点満点とします。点数だけで自動決定せず、必須条件、未解決リスク、切替費用も判断に含めます。

## 1. Hosting

### 要件

- Next.js App Router、Server Components、Route Handlers、middleware等を本番運用できる。
- Git連携、production・preview分離、環境変数、custom domain、HTTPSを提供する。
- Webhook endpoint、管理画面、顧客画面を同一構成で運用できる。
- teamへ開発者を招待でき、事業者がOwner・請求を保持できる。
- 公開APIのclient識別とログの取扱いを検証できる。

### 比較

| 候補 | 料金・登録 | Next.js対応 | 本件への影響 | 主なリスク |
| --- | --- | --- | --- | --- |
| **Vercel Pro** | 20 USD／月、20 USDのusage creditを含む。14日trialはカード不要、継続はcardのみ | Next.jsを保守するVercelがzero-configurationで対応 | 現行のdeploy想定、system environment、`x-vercel-forwarded-for`を維持できる | 超過従量。request logへtoken queryが残らないことを本番前に確認する必要 |
| AWS Amplify Hosting | 固定月額なしの従量制。build 0.01 USD／分、転送0.15 USD／GB、SSR request 0.30 USD／100万件、SSR時間0.20 USD／GB-hour等。AWS account登録時に支払情報 | AWS公式のmanaged SSR対応はNext.js 12〜15。本件のNext.js 16.3.1は対象外 | 低trafficでは最安になり得るが、現行versionのまま標準対応として採用できない | custom adapterまたはNext.js 15へのdowngradeが必要。access logにはURL path・queryの機微情報が平文で残るため、現在のtoken付き導線も変更が必要 |
| Netlify Pro | 20 USD／月から。Freeはカード不要・商用利用可能 | OpenNext adapterで主要Next.js機能をzero-configuration対応 | trusted proxy、header、deploy、Cron・logの再検証が必要 | 新料金はcredit制。credit上限時の停止とauto recharge運用が必要 |
| Cloudflare Workers Paid | 最低5 USD／月、従量。Freeあり | 2026-09時点の推奨経路vinextはbeta。Next.js API surfaceをVite上で再実装 | runtime、build、Node互換、header、画像、Cron、全E2Eを再検証 | 安価だが互換層がbetaで、現時点の本番移行リスクが高い |

### 評価

| 候補 | 要件30 | 実装25 | 運用15 | 費用15 | Data10 | 継続5 | 合計 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Vercel Pro** | 30 | 25 | 15 | 9 | 8 | 4 | **91** |
| Netlify Pro | 24 | 15 | 12 | 12 | 8 | 4 | **75** |
| Cloudflare Workers | 18 | 10 | 9 | 15 | 8 | 4 | **64** |

AWS Amplify Hostingは現行Next.js 16.3.1が公式対応範囲外のため、必須条件を満たさない候補として採点対象外です。

### 判断

Vercelでなければ本システムが動かないわけではありません。低trafficならAWSを含む他の構成でインフラ月額を下げられる可能性があります。

先方には、「まずは構築・デプロイ・日常運用が簡単なVercelで開始させてほしい。ただしVercelでなければ動かないわけではなく、利用量が少ない場合は、AWS等の少し高度な構成で固定費を下げられる可能性がある」と説明します。

初期リリースはVercel Proを採用します。現在の公開APIはVercelが上書きする`x-vercel-forwarded-for`を信頼境界にしており、他環境への移行にはproxy header、rate limit、Cron、log、preview、deploy、障害監視の再設計と全E2Eが必要です。表示上のインフラ料金だけでなく、その移行・運用費も含めて判断します。

これはVercelへの恒久固定ではありません。リリース後3か月のrequest数、転送量、build時間、function実行時間、運用工数を記録し、利用可能な代替構成の同条件見積もりと移行工数を比較します。12か月の予測削減額が移行・保守費を上回り、代替環境でsecurity試験と本番相当E2Eを通過した場合に切り替えます。

一次情報: [Vercel Pricing](https://vercel.com/pricing)、[Vercel Pro trial](https://vercel.com/docs/plans/pro-plan/trials)、[Next.js on Vercel](https://vercel.com/docs/frameworks/full-stack/nextjs)、[AWS Amplify Pricing](https://aws.amazon.com/amplify/pricing/)、[AmplifyのNext.js対応範囲](https://docs.aws.amazon.com/amplify/latest/userguide/ssr-amplify-support.html)、[Amplify access log](https://docs.aws.amazon.com/amplify/latest/userguide/using-access-logs.html)、[Netlify Pricing](https://www.netlify.com/pricing/)、[Next.js on Netlify](https://docs.netlify.com/build/frameworks/framework-setup-guides/nextjs/overview/)、[Cloudflare Workers Pricing](https://developers.cloudflare.com/workers/platform/pricing/)、[Next.js on Cloudflare Workers](https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/)。

## 2. DB・認証・Storage

注文内容、商品、確定価格、顧客、決済、配送、操作履歴を関連づけ、重複処理や不正な状態遷移を防ぐため、永続的なrelational databaseは本システムの必須要素です。Supabaseは単なる保存先ではなく、PostgreSQLを中心にAuth、Row Level Security、Data API、Storage等をまとめた代表的なBackend as a Serviceです。

### 要件

- 注文、商品、価格snapshot、決済、配送、auditをtransactionと制約で一貫管理できる。
- PostgreSQL migrationとDB testをversion管理できる。
- 店舗membershipとroleをRLSで強制できる。
- Magic Link認証と商品画像Storageを提供する。
- 東京region、backup、usage cap、管理者MFAを設定できる。

### 比較

| 候補 | 料金・登録 | Data model・機能 | 本件への影響 | 主なリスク |
| --- | --- | --- | --- | --- |
| **Supabase Pro** | 25 USD／月から。Freeは2 project、cardはupgrade時。ProはSpend Cap初期有効 | Managed PostgreSQL、Auth、Storage、RLS。東京region。Proは日次backupを7日保持 | 現行SQL migration、RPC、trigger、RLS、DB testを維持 | DB backupはStorage object本体を含まない。細かなproject roleは上位plan制約あり |
| さくらのクラウド データベース | PostgreSQL 10GB・1core・2GBが月2,750円（税込）。会員登録だけでは課金されず、resource作成後に課金 | 国内事業者のPostgreSQL／MariaDB appliance。自動backup、冗長化option、network制限を提供 | SQLの一部は移行可能だが、Supabase Auth、JWT連携RLS、Data API、Storageは含まれないため別途構築・再実装 | DB単体では約1,000円／月安いが、network、認証、API、object storage、監視を含む総額と運用負担で比較が必要。非冗長構成は障害時に10〜15分程度の自動復旧目安 |
| Firebase SQL Connect | Cloud SQLは9.37 USD／月から。Spark trial後はBlazeとbilling accountが必要 | PostgreSQLだが、GraphQL schema・connectorとCloud SQLを利用。Auth・Storage等はresource別 | Supabase API、RLS、RPC、migration、Auth、Storageを再設計・移行 | 複数resourceの請求・region・権限管理。90日trial後のarchivalに注意 |
| AWS Amplify backend | Serviceごとの従量課金。AWS登録時に支払情報が必要 | Cognito、AppSync、DynamoDB、S3、Lambda等の組合せ | relational schema、RLS、RPCを複数AWS serviceへ全面再設計 | 柔軟性は高いが、IAM、監視、backup、費用項目が分散し初期運用が重い |

### 評価

| 候補 | 要件30 | 実装25 | 運用15 | 費用15 | Data10 | 継続5 | 合計 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Supabase Pro** | 30 | 25 | 12 | 12 | 8 | 4 | **91** |
| さくらのクラウドDB | 18 | 10 | 9 | 9 | 10 | 5 | **61** |
| Firebase SQL Connect | 18 | 5 | 9 | 12 | 10 | 5 | **59** |
| AWS Amplify backend | 18 | 5 | 6 | 9 | 10 | 5 | **53** |

### 判断

Supabase Proを採用します。本件ではDB自体をなくすことはできません。そのDB候補として、さくらのクラウド、AWS、Firebase等も選べますが、SupabaseはPostgreSQLだけでなく認証・権限制御・API・Storageを一契約で提供する点が本件に適しています。

さくらのクラウドは国内事業者・国内基盤を優先する場合の有力候補ですが、Supabaseと同種の一体型serviceではありません。最小DB料金はSupabaseより約1,000円／月低い一方、現在利用するAuth、JWTと連動するRLS、Data API、Storageを別serviceまたは自作で補う必要があります。その再実装・security review・運用費を含めると、初期規模でさくらへ変更する費用上の優位はありません。

したがって、日本国内にも利用可能なDB serviceはあるものの、機能、開発費、security、運用負担、将来の保守性まで総合すると、少々月額が高くても、世界的に広く利用されdocumentationとecosystemが充実したSupabaseを選ぶほうが本件には適切と判断します。これは海外serviceを無条件に優先する判断ではなく、国内serviceで不足する機能を補う総費用まで比較した結果です。

本件の重要な安全性はアプリコードだけでなく、PostgreSQL constraint、transaction、RLS、security-definer RPC、DB testに実装済みです。さくら、Firebase、AWSへの変更は接続先の差し替えではなく、注文整合性と認可の再設計になります。

本番projectは東京regionを選び、Proの日次backupに加えてStorage objectの別backup方針を決めます。PITRが必要となる注文量・復旧目標になった場合はadd-onまたは別backupを再評価します。

一次情報: [Supabase Pricing](https://supabase.com/pricing)、[Billing FAQ](https://supabase.com/docs/guides/platform/billing-faq)、[Available Regions](https://supabase.com/docs/guides/platform/regions)、[Supabase Auth](https://supabase.com/docs/guides/auth)、[Database Backups](https://supabase.com/docs/guides/platform/backups)、[RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)、[さくらのクラウド データベース](https://cloud.sakura.ad.jp/products/database-appliance/)、[さくらのクラウドDB仕様](https://manual.sakura.ad.jp/cloud/appliance/database/about.html)、[さくらのクラウド料金・登録](https://cloud.sakura.ad.jp/payment/)、[Firebase Pricing](https://firebase.google.com/pricing)、[Firebase SQL Connect Pricing](https://firebase.google.com/docs/sql-connect/pricing)、[AWS Amplify Pricing](https://aws.amazon.com/amplify/pricing/)。

## 3. オンライン決済

### 要件

- 電話調整後に確定した注文ごとの実額でhosted checkoutを作成できる。
- 自社システムがcard番号・security codeを取得・保存しない。
- redirectではなく署名検証済みWebhookを支払確定の正とする。
- 冪等作成、Webhook再送・重複・順不同、返金、照合に対応できる。
- 初期固定費がなく、小規模から開始できる。

### 比較

| 候補 | 標準料金 | Hosted checkout・Webhook | 本件への影響 | 主な特徴 |
| --- | --- | --- | --- | --- |
| **Stripe** | 初期・月額0円。国内card 3.6%。Payment Links／Checkout追加料0円 | Checkout Session、署名付きWebhook、冪等requestを提供 | adapter、署名検証、DB処理、fixture、route testまで実装済み | 対応決済手段が広く、銀行振込は1.5%。card料率はPAY.JPより0.3pt高い |
| PAY.JP Standard | 導入・月額0円。card 3.3% | Checkout v2とWebhookを提供 | provider adapter、Webhook verifier、DB event mapping、fixture、全E2Eを再実装 | 国内事業者、標準card料率が低い。月商400万円以上向け有料planあり |
| Square | Account作成・維持・解約0円。online 3.6% | Payment Link APIとWebhookを提供 | Stripeと同様に決済境界を再実装 | 店頭POSとonline決済を一体運用する場合に強い |

### 評価

| 候補 | 要件30 | 実装25 | 運用15 | 費用15 | Data10 | 継続5 | 合計 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Stripe** | 30 | 25 | 15 | 9 | 10 | 5 | **94** |
| PAY.JP | 30 | 5 | 12 | 15 | 8 | 4 | **74** |
| Square | 24 | 5 | 12 | 9 | 10 | 5 | **65** |

### 手数料差

| 月間card決済額 | Stripe 3.6% | PAY.JP 3.3% | 差額 |
| ---: | ---: | ---: | ---: |
| 100,000円 | 3,600円 | 3,300円 | 300円／月 |
| 1,000,000円 | 36,000円 | 33,000円 | 3,000円／月 |
| 4,000,000円 | 144,000円 | 132,000円 | 12,000円／月 |

### 判断

Stripeを採用します。PAY.JPは料率面で有力ですが、Stripe固有のCheckout・Webhook・DB function・監査・testがすでに実装済みです。初期売上では月額差が再実装・再監査・再テストを上回る根拠がありません。

ただし、これは永久固定ではありません。月間card決済額が400万円程度へ到達、または12か月の予測手数料差が安全な切替費用を上回る場合、PAY.JPを再見積もりします。その際はcard brand別料率、審査、入金cycle、返金、3D Secure、障害時照合まで実取引条件で比較します。

一次情報: [Stripe Pricing](https://stripe.com/jp/pricing)、[Stripe Checkout](https://docs.stripe.com/payments/checkout)、[Stripe Webhooks](https://docs.stripe.com/webhooks)、[PAY.JP Pricing](https://pay.jp/plan)、[PAY.JP Checkout v2](https://docs.pay.jp/v2/guide/payments/checkout)、[Square Pricing](https://squareup.com/jp/ja/pricing)、[Square Checkout API](https://developer.squareup.com/docs/checkout-api)。

## 4. 配送

### 要件

- 自社site・電話で受けた注文を、marketplaceへ掲載せず配送できる。
- 配送前にquoteを取得し、距離等に応じた送料を顧客へ提示できる。
- 配送作成、予約、追跡、status update、cancelをAPIで扱える。
- 店舗住所で利用でき、食品、大口数量、必要車両、受け渡し条件に適合する。
- 配送不能時に店舗が代替手配・連絡できる。

### 比較

| 比較対象 | 料金・契約 | API・提供形態 | 本件への影響 | 結論 |
| --- | --- | --- | --- | --- |
| **Uber Direct** | 初期費・月額最低利用料なし、1配送690円から。account作成時はcardをskipできるがproduction前に必要 | self-serve dashboard、test mode、quote・delivery・tracking API | quote、delivery client、署名付きWebhook、DB処理を実装済み | **採用**。料金、導入しやすさ、連携要件を合わせると実質唯一の初期選択肢。公開前に店舗住所からの提供可否、実額、車両、積載量を確認 |
| PickGo法人・配送API | 法人・API料金は問い合わせ。本件で確認した料金水準はUber Directより大幅に高い | 全国のdriver network、法人web、配送API | 新規契約交渉とprovider adapter・Webhook／polling・DB mappingの実装が必要 | **不採用比較**。現在の候補・圏外時の既定fallbackにはしない |
| ハコベル運送手配 | 距離制・時間制、見積もり・法人契約。本件で確認した料金水準は1配送約5,000円 | webで車両を手配。公開資料上、今回必要なlast-mile self-serve APIを確認できない | 注文サイトとの自動連携を前提にできない | **不採用比較**。費用と運用が本件の通常配送に合わず、現在の候補にはしない |

### 判断

Uber Directを採用します。PickGoとハコベルは比較の結果、不採用であり、現時点の代替候補ではありません。ただし、食品・大口注文は重量、容積、温度、車両、受け渡し時間に左右されるため、公開前に次を確認します。

1. 店舗から代表的な近距離・中距離配送先へのquote。
2. 想定する最大箱数、重量、容積を運べる車両。
3. 予約配送可能期間と集荷時間の精度。
4. 店舗都合・顧客都合・driver未確保時のcancel料。
5. 配送事故、遅延、商品破損時の責任分界とsupport窓口。

Uber Directの圏外または取扱不能となる注文では、自動で他社へ切り替えず、店舗が顧客へ連絡して配送方法を個別調整します。並行して、電話手配、店舗配送、地域配送事業者等を含む別の配送手段を開拓します。

一次情報: [Uber Direct日本向け案内](https://merchants.ubereats.com/jp/ja/services/uber-direct/)、[Uber Direct Get Started](https://developer.uber.com/docs/deliveries/get-started)、[PickGo](https://pickgo.town/)、[PickGo FAQ](https://pickgo.town/faq)、[ハコベル利用ガイド](https://www.hacobell.com/guide/1/1)、[Wolt日本サービス終了](https://press.wolt.com/ja-JP/262095-wolt/)。

## 5. 自動送信メール

### 要件

- 電話調整後、店舗の手動triggerで注文確定内容と安全な決済導線を送る。
- Supabase AuthのMagic LinkをSMTPで送れる。
- API・SMTP、独自domain認証、署名付きWebhook、bounce把握を提供する。
- retry時の二重送信を抑止できる。
- 初期送信量は1日100通未満、将来増加可能。
- PII、本文、logの保存地域・保持期間を説明し、削除・監査方針を決められる。

### 比較

| 候補 | 料金・登録 | 機能・運用 | Data取扱い・リスク |
| --- | --- | --- | --- |
| **Resend** | Free 0 USD、月3,000通・1日100通、billing情報不要。Pro 20 USD／月 | Node.js API、SMTP、24時間保持の送信冪等key、署名付きWebhook。導入が最も単純 | 送信regionに東京を選べるが、本文、metadata、log、account dataは米国保存。標準メールデータ保持30日 |
| Postmark | Developer planは期間制限なし・月100通。有料化時はcardのみ | API、SMTP、transactional stream、Webhook。transactional emailに特化 | 有料枠が初期から必要になりやすい。Data保存条件とDPAを別途精査 |
| Amazon SES | 2026-07以降の新規accountはEssentials開始。1,000通0.16 USDから。AWS accountに支払情報が必要 | API、SMTP、event連携。大量送信単価が低くAWSのIAM・監視を利用可能 | 新規accountはsandboxで宛先制限、200通／日、1通／秒。production access申請、IAM、event・bounce実装が必要 |

### 評価

| 候補 | 要件30 | 実装25 | 運用15 | 費用15 | Data10 | 継続5 | 合計 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Resend** | 30 | 20 | 15 | 15 | 4 | 3 | **87** |
| Amazon SES | 24 | 10 | 6 | 15 | 10 | 5 | **70** |
| Postmark | 24 | 15 | 12 | 9 | 6 | 4 | **70** |

### 判断

Resendを採用します。現在の送信量、Node.js、Supabase Auth SMTP、retry設計には最も適合し、固定費0円で開始できます。一方、米国へのメールdata保存は点数で相殺してよい事項ではないため、公開前に先方の明示承認を得ます。

Free枠は、送受信を合計して1日100通かつ月3,000通です。複数のTo、CC、BCCへ送る場合は宛先ごとに1通として数えます。本件で枠を消費する主な処理は、顧客への注文確定・決済案内、店舗による手動再送、管理者ログイン時のSupabase Auth Magic Linkです。管理画面のページを開くたびに送信するのではなく、未ログイン時にMagic Linkを要求したときだけ1通を消費します。

送信量は次の式で監視します。

```text
1日のResend使用量
= 顧客向け注文メールの宛先数
  + 手動再送の宛先数
  + 管理者が要求したMagic Link数
  + その他のAuth通知数
  + Resendで受信機能を使う場合の受信数
```

| 想定 | 注文メール | 再送 | 管理者Magic Link | 1日合計 | 30日換算 | Free枠判定 |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| 小規模 | 5 | 2 | 5 | 12 | 360 | 十分余裕あり |
| 通常想定 | 20 | 2 | 5 | 27 | 810 | 余裕あり |
| 多い日が継続 | 50 | 5 | 10 | 65 | 1,950 | 枠内だが監視が必要 |

初期はFreeで問題ないと判断します。ただし100通は目標値ではなくhard limitなので、日70通または月2,100通（枠の70%）で警告し、突発的な再送やlogin集中を吸収できる余裕を残します。この水準を継続して超える見込みになった時点で、停止する前にPro 20 USD／月へ切り替えます。顧客と店舗の両方へ同じ注文メールを送る設計を追加すると宛先数が倍になるため、その変更時にも再試算します。

Supabase標準のメール送信機能はproduction向けではなく、送信先制限と現在2通／時の制限があります。そのためproductionではResendをcustom SMTPとして設定します。custom SMTP設定後もSupabase Auth側には初期30通／時のrate limitがあるため、管理者数と通常のlogin頻度には十分ですが、必要以上のMagic Link再要求はアプリ側のrate limitでも抑止します。

本文には注文確定に必要な情報だけを含め、不要なPIIを減らします。open・click trackingは無効化し、Webhook eventはallowlistした最小情報だけを自社DBへ保存します。Resend上の30日保持を超えるdelivery監査が必要なら、自社DB側の保持期間を別途定めます。

米国保存が許容されない場合はAmazon SESの東京regionを候補にし、production access、IAM最小権限、DKIM、bounce・complaint、Webhook相当のevent処理、retryを実装してから切り替えます。「SESなら全dataが必ず日本だけに残る」とはこの時点で断定せず、AWSの契約・subprocessor・利用resourceを含めて確認します。

一次情報: [Resend Pricing](https://resend.com/docs/knowledge-base/what-is-resend-pricing)、[Resend Quotas](https://resend.com/docs/knowledge-base/account-quotas-and-limits)、[Resend Terms](https://resend.com/legal/terms-of-service)、[Idempotency Keys](https://resend.com/docs/dashboard/emails/idempotency-keys)、[Resend Regions and Data Residency](https://resend.com/docs/dashboard/domains/regions)、[Resend Retention](https://resend.com/docs/dashboard/webhooks/how-to-store-webhooks-data)、[Supabase custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp)、[Postmark Pricing FAQ](https://postmarkapp.com/support/article/1285-pricing-billing-faq)、[Amazon SES Pricing](https://aws.amazon.com/jp/ses/pricing/)、[SES Sandbox](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html)。

## 費用見込み

### 初期リリース

| 区分 | 費用 |
| --- | ---: |
| Vercel Pro（商用本番用Team・Project） | 20 USD／月 |
| Supabase Pro 1 Organization・Micro 1 project | 25 USD／月 |
| Resend Free | 0 USD／月 |
| **追加固定費合計** | **45 USD／月、約6,750円＋税** |
| Stripe | 決済成功額の3.6% |
| Uber Direct | 配送ごとのquote。1配送690円から |

予算上は為替・税・少額超過を含め、固定費を月8,000円前後とします。既存ドメインと既存業務メールの現在の費用は、本システムによる追加費用に含めません。

費用式は次のとおりです。

```text
月間外部サービス費
= Hosting固定費（初期はVercel）
  + Supabase固定費・超過
  + Resend固定費・超過
  + Stripe対象決済額 × 適用手数料率
  + Uber Direct実配送quote合計
```

## 契約・導入の実務手順

### 先方に承認いただく事項

1. 選定サービス、固定費、従量費、為替変動。
2. 各accountを先方の事業用address・事業者名義で所有すること。
3. Stripeの本人確認・売上入金口座、Uber Directの支払cardを先方自身が入力すること。
4. Supabase本番dataを東京regionに置くこと。
5. Resendによる米国data保存、DPA、標準保持期間。
6. Uber Directの実地検証結果と配送事故時の責任分界。
7. 各サービスの請求責任者、技術Owner、障害連絡先。

### 登録順序

| 優先 | 操作 | 開発上の理由 | 課金・card |
| ---: | --- | --- | --- |
| P0 | Stripe account・sandbox作成 | 決済API・Webhook・返金の実接続を最優先で確認 | 登録時0円、支払用card不要 |
| P0 | Uber Direct account・Test mode作成 | 配送API、対象地域、実際のresponseと料金条件を最優先で確認 | 登録時0円。production前にcard |
| P1 | Resend Free account作成 | Fake／Mailpitの次にAPI・SMTP・Webhookの実送信を確認 | Freeはcard・billing情報不要 |
| P2 | Supabase Organization・東京region project作成、開発者招待 | 開発中はDockerのlocal Supabaseを使い、hosted統合時に作成 | Free作成時card不要。Pro upgrade時にcard |
| P3 | Vercel account・Team・Project作成、開発者招待 | 開発中はlocal Next.jsを使い、公開準備時に14日trialを開始 | trial時card不要。Pro継続前にcard |

### 本番利用の完了条件

- Vercel: Production deploy、custom domain、environment、security header、log redactionを確認。
- Supabase: Pro、東京region、MFA、RLS、backup、Storage backup、secret登録を確認。
- Stripe: sandbox smoke、Webhook署名・再送、金額照合、返金手順、本番審査を確認。
- Uber Direct: test quote、production quote、実配送、追跡、cancel、Webhook、supportを確認。
- Resend: domain認証、From・Reply-To、Magic Link、署名付きWebhook、bounce、二重送信抑止、保持方針を確認。

account作成だけでは導入完了としません。上記を証跡付きで確認し、秘密値はメール、chat、Issueへ貼らず、先方または権限担当者がsecret管理画面へ直接登録します。

## 再評価のtrigger

| サービス | 再評価する条件 |
| --- | --- |
| Vercel | リリース後3か月の実測に基づくAWSの12か月予測削減額が移行・保守費を上回る、月額・従量費が予算超過、必要なlog redactionを実現できない、代替環境の互換・security試験が完了 |
| Supabase | RPO/RTOが日次backupで不足、Storage backup要件増加、権限分離にTeam planが必要、法務上のdata条件変更 |
| Stripe | 月間card決済額が約400万円以上、年間手数料差が切替費用を上回る、必要な支払方法・審査条件を満たさない |
| Uber Direct | 店舗・配送先が圏外、最大荷量を運べない、見積価格・cancel・事故対応が許容外、driver確保率が不足 |
| Resend | 米国data保存を承認できない、1日100通・月3,000通を継続超過、保持・監査・support要件がFree／Proで不足 |

再評価時は料金表だけで切り替えず、migration、再実装、data移行、security review、運用手順、sandbox・本番E2Eを含む総費用で決定します。
