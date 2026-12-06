# 先方にご用意いただくサービスと情報

## 目的

本番環境を開発者個人ではなく事業者側で所有し、担当者変更後も継続して管理できるようにするための引き渡しチェックリストです。確認日: 2026-09-08。

## 現在の登録状況（2026-09-08）

- Stripeは先方所有アカウントの登録と開発者招待まで完了しており、現時点では問題なく準備できている見込みです。
- Uber Directは登録手続きを進めましたが、現在は認証待ちです。原因を推測せず、Uber Directからの返信を待ちます。
- Uber Directの認証が完了するまで、同じ情報による重複登録は行いません。

原則として、先方が事業用メールアドレスで各サービスを登録し、請求先・本人確認・銀行情報は先方自身で入力します。開発者へID・パスワード・2段階認証コードを渡すのではなく、各サービスの招待機能で必要な権限だけ付与してください。

各サービスがGoogleログインを提供している場合は、先方が現在管理している事業用Googleアカウントで認証して構いません。利用頻度が低いserviceでは、個別passwordを増やすよりGoogle側のMFA・passkey・復旧手段へ認証を集約するほうが管理しやすくなります。このためだけにGoogle Workspaceを新規契約する必要はありません。ただし、退職・異動で失われる個人所有accountや、複数人による同一accountの共有は使用せず、事業者が継続管理できるaccountを使います。

Google認証はログイン方法だけです。service内の契約名義、Owner、請求、Stripeの事業者確認・入金口座、Uber Directの店舗情報等は別途、先方の正式情報で登録します。可能なserviceでは事業者をOwnerとするTeam・Organizationを作り、担当者と開発者は個別accountで招待します。少なくとも2名の復旧可能な管理者、Google側のMFA、復旧先、請求連絡先を設定し、利用頻度が低くても半年ごとにログインと権限を確認します。

候補比較、採用理由、点数、リスク、再評価条件は[外部サービス選定記録](service-selection-record.md)を正とします。本書は、選定後の登録・引き渡し手順に限定します。

## 登録をお願いするサービスと公式リンク

外部サービスはすべてを同時に登録する必要はありません。Stripeは登録・招待済み、Uber Directは認証待ちです。次にResendを準備し、ホスト環境での統合試験へ進む段階でSupabaseとホスティング環境を準備します。既存店舗が通常すでに保有している独自ドメイン、DNS、業務メールは新規契約を前提にせず、現在の環境を確認して利用します。「登録時の課金」はアカウントを作る操作の時点、「本番前に必要」は実際の公開、決済、配送を始めるまでに必要な手続を指します。

| 優先 | 推奨サービス・公式リンク | 用途 | 登録時の課金・支払情報 | 本番前に必要 |
| --- | --- | --- | --- | --- |
| **P0** | [Stripeアカウント作成](https://dashboard.stripe.com/register) | sandboxで事前決済、決済リンク、返金を検証 | 登録・初期・月額費は0円。登録者自身の支払用カードは不要。売上受取用の銀行口座、事業情報、代表者・本人確認情報が必要。決済成功時等に従量課金 | 本番利用申請、銀行口座、表示名、特商法・問い合わせ情報、本人確認 |
| **P0** | [Uber Directアカウント作成](https://direct.uber.com/) | Test modeで配送見積もり、配送依頼、追跡を検証 | アカウント作成時の課金はなく、支払情報は一旦スキップ可能。本番credential取得・実配送前に有効なクレジットカードが必要。初期費・月額最低利用料はなく配送ごとに課金 | 利用地域の提供可否、カード、集荷先、連絡先、production承認 |
| **P1** | [Resendアカウント作成](https://resend.com/signup) / [料金](https://resend.com/pricing) | 注文確認、決済リンク、管理者Magic Linkの実送信を検証 | Freeは0 USD、月3,000通・1日100通でbilling情報不要。Proは20 USD／月で月50,000通・日次上限なし。有料planへ変更すると有効なカードが必要 | 送信subdomain、SPF・DKIM、From・Reply-To、送信量監視 |
| **P2** | [Supabaseアカウント作成](https://supabase.com/dashboard/sign-up) / [料金](https://supabase.com/pricing) | hosted環境のDB、Auth、商品画像、注文情報 | 当初はFree（月0 USD）で開始し、利用状況を定期確認する | 事業者所有Organization、本番Project、日本リージョン、使用量監視 |
| **P3** | [Google Cloud Run](https://cloud.google.com/run) / [料金](https://cloud.google.com/run/pricing) | Next.jsのhosted統合試験と本番公開の第一候補 | 東京リージョン、従量課金、無料枠を利用できる。最終採用は検証後に決定 | 事業者所有Project、請求設定、独自ドメイン構成、開発者招待 |

### 登録をお願いする時期

1. **現在:** Stripeは登録・開発者招待済み。Uber Directは認証結果の返信を待つ。
2. **決済・配送のsandbox接続後:** Resend Freeを作成し、注文メールAPI、Supabase Auth向けSMTP、Webhookを確認する。それまではFake providerとMailpitで開発できる。
3. **hosted統合試験開始時:** Supabase hosted projectを作成する。それまではDocker上のlocal SupabaseでDB・Auth・Storage・E2Eを開発できる。
4. **公開準備時:** Cloud Run東京を第一候補としてホスティングを検証し、独自ドメインと認証を含む構成を確定する。

Stripe WebhookはStripe CLIでlocalへ転送できます。Uber Directの受信Webhookを含む完全なend-to-end smokeには外部から到達できるHTTPS URLが必要になるため、その部分だけは公開検証環境の作成後、または承認した一時的な検証endpointで実施します。これはUber DirectアカウントとTest mode credentialの取得を先に進めることを妨げません。

Stripeの技術検証は、開発者がすでに所有するsandboxでも先行できます。このsandboxでは実顧客情報と本番決済を扱いません。先方所有のStripe accountは登録と開発者招待まで完了しているため、今後は用途に応じてsandboxを使い分け、本番接続は公開前の確認後に行います。

Stripe Webhookのlocal検証ではngrokや一時的な公開URLを原則として使いません。初回にStripe CLIをinstallして`stripe login`を行い、Webhookを試す開発sessionごとにapplicationと次のlistenerを起動します。

```bash
stripe listen --forward-to localhost:3000/api/webhooks/stripe
```

転送先はlocalのportを変えない限り同じであり、Stripe DashboardへURLを毎回登録し直す必要はありません。listener起動時に表示された`whsec_...`をそのsessionの`STRIPE_WEBHOOK_SECRET`として使用し、現在のlocal設定と異なる場合は更新してapplicationを再起動します。Stripe CLI用の署名secretと、DashboardでVercel等の公開endpointへ発行される署名secretは別物で、相互に流用しません。本番では固定HTTPS URLを一度登録し、URL変更またはsecret rotation時だけ更新します。参考: [Stripe Webhookのlocal listener](https://docs.stripe.com/webhooks#local-listener)、[Stripe Webhook署名の確認](https://docs.stripe.com/webhooks/signature)。

登録画面は、事業用メールアドレス、法人名・店舗名、所在地、担当者氏名、電話番号を手元に揃えてから進めます。

### 新規登録せず、既存環境を確認するもの

| 既存環境 | 確認する内容 | 不足していた場合だけ検討する候補 |
| --- | --- | --- |
| 独自ドメイン・DNS | 現在のドメイン、DNS管理会社、管理担当者、レコード追加方法 | [XServerドメイン](https://www.xserver.ne.jp/domain/)、[Cloudflare Registrar](https://developers.cloudflare.com/registrar/) |
| 業務メール | 注文窓口、確定メールのFrom、返信を受けるReply-To、担当者間の引き継ぎ方法 | [Google Workspace](https://workspace.google.com/intl/ja/)、[Microsoft 365](https://www.microsoft.com/ja-jp/microsoft-365/business/microsoft-365-plans-and-pricing) |

既存メールがGmail、Microsoft 365、レンタルサーバーのメール等のどれであっても、必要な送受信と引き継ぎができれば新しいメールサービスは契約しません。システムからの自動送信はResend、顧客からの返信受信は既存業務メールという役割分担にします。

### 登録後にこちらへ共有してほしい情報

| サービス | 共有してほしい情報 |
| --- | --- |
| 独自ドメイン・DNS | 使用するドメイン、DNS管理サービス名、希望する公開URL。DNS変更は管理画面への招待または先方によるレコード登録で対応 |
| Google Cloud | Project名、Cloud Run service名、production URL、請求先の設定状況 |
| Supabase | Organization名、Project名、Project URL、publishable key。secret keyは公開環境のsecret設定へ直接登録 |
| Stripe | Account名／ID、sandbox準備完了の連絡、決済明細の表示名、問い合わせ先。API secretとWebhook secretはsecret設定へ直接登録 |
| Uber Direct | Customer ID、Client ID、対象店舗、配送地域、正式な集荷情報。Client SecretとWebhook signing keyはsecret設定へ直接登録 |
| 既存の業務メール | `orders@...`、`support@...`等の正式アドレス、担当者、返信ルール、営業時間外の対応 |
| Resend | 送信者名、From、Reply-To、送信subdomain、保持期間の承認。API／SMTP credentialとWebhook secretはsecret設定へ直接登録 |

Google CloudとSupabaseは共有accountを使わず、各担当者を個別に招待します。Supabaseの細かなproject単位権限はプランによる制約があるため、契約前に必要人数と権限を確認します。参考: [Google CloudのIAM](https://cloud.google.com/iam/docs/overview)、[SupabaseのAccess Control](https://supabase.com/docs/guides/platform/access-control)。

GitHub Organizationの新規契約・先方移管は、初期リリースの準備対象に含めません。

## 他社サービスとの比較

価格だけでなく、このシステムで必要な機能、現在の実装との適合、先方による引き継ぎやすさで比較します。ここに掲載する他社サービスには、将来候補だけでなく、採用しなかった理由を明確にするための不採用比較も含みます。

| 分野 | 推奨 | 主な比較候補 | 判断 |
| --- | --- | --- | --- |
| ドメイン（新規取得が必要な場合のみ） | XServerドメイン等、先方が管理しやすい国内事業者 | [Cloudflare Registrar](https://developers.cloudflare.com/registrar/) | 既存ドメインをそのまま使うのが第一選択。新規取得が必要なら、XServerは日本語窓口と複数の支払方法が利点。Cloudflareは原価販売で安価だが、取得時に既定の支払方法が必要で、Cloudflareのnameserverを使う制約がある |
| Next.js hosting | Cloud Run東京を第一候補として検証 | Vercel、Netlify等 | 小規模時の固定費を抑え、日本リージョンで実行できる候補として検証する。最終採用は#47の動作・費用確認後に決める |
| DB・Auth・Storage | Supabase Freeから開始 | [Firebase](https://firebase.google.com/pricing) | 本件は注文・決済・配送の関係をPostgreSQL schema、SQL migration、RLSで実装済みであるためSupabaseを継続する。使用量を定期確認し、必要になった時点で有料化を判断する |
| オンライン決済 | Stripe | [Square](https://squareup.com/jp/ja/pricing) | 両社ともアカウント作成・月額固定費0円、標準オンラインカード決済は3.6%。Squareは店頭POSとの一体運用が強み。本件は注文ごとの可変金額、安全な決済画面、決済完了の確認、現在の実装との適合からStripeを採用する |
| 自社注文の配送 | Uber Direct | [PickGo](https://pickgo.town/)、[ハコベル](https://www.hacobell.com/guide/1/1)（いずれも不採用比較） | Uber Directは初期費・月額最低利用料なし、1配送690円からで、現在の要件に合う連携手段もある。PickGoとハコベルは本件では料金・契約・連携条件が合わず、代替候補ではない。現時点ではUber Directが実質唯一の初期選択肢。ただし圏外や取扱不能時に備え、電話手配等を含む別の配送手段は今後開拓する |
| 業務メール（既存環境で不足する場合のみ） | 現在の業務メールを継続 | [Google Workspace](https://workspace.google.com/intl/ja/)、[Microsoft 365 Business Basic](https://www.microsoft.com/ja-jp/microsoft-365/business/microsoft-365-plans-and-pricing)、[Zoho Mail](https://www.zoho.com/jp/mail/zohomail-pricing.html) | 既存の注文窓口で送受信と担当者間の引き継ぎができれば追加契約しない。不足が判明した場合に、現在の社内基盤と担当者の操作経験に合わせて選ぶ |
| 自動送信メール | Resend | [Postmark](https://postmarkapp.com/pricing)、[Amazon SES](https://aws.amazon.com/jp/ses/pricing/) | ResendはFreeでbilling情報不要、Node.js API・SMTPを少ない設定で始められる。初期は無料枠内の見込みだが、注文、再送、管理者ログイン、通知へ利用範囲を広げると超える可能性がある。Proは20 USD／月（約3,000円）で月50,000通・日次上限なし。SESは安いが初期設定と運用が増えるため、初期規模ではResendを優先する |

比較候補へ変更する場合は、アカウント費だけでなく、移行実装、データ移行、権限再設計、操作手順の作成と再テストも見積もります。特にSupabaseからFirebase、Stripeから別決済基盤への変更は単なる設定変更ではありません。

## 初期リリースの最小料金構成

2026-09-08時点では、月額約8,000円の固定構成を採用せず、小規模な利用量に合わせて無料枠と従量課金を使う方向です。円換算は予算確認用に`1 USD = 150円`、税別で概算します。

| サービス | 初期構成 | 月額目安 |
| --- | --- | ---: |
| ホスティング | Cloud Run東京を第一候補として検証。最小インスタンス0 | 利用量に応じた従量課金。開始時は無料枠内の可能性が高い |
| Supabase | Freeで開始し、DB・Storage・通信量を定期確認 | 0円 |
| Resend | 初期はFree（月3,000通・1日100通）。超過前にPro（月50,000通・日次上限なし） | 0円。Pro移行後は約3,000円 |
| Stripe | 標準料金 | 固定費0円、国内カード決済成功額の3.6% |
| Uber Direct | 配送ごとのAPI見積もり。日本向け表示は1配送690円から | 固定費として計上せず、原則として顧客へ送料請求 |

簡単な試算では、開始直後のインフラ料金は月数十円から数百円程度に収まる可能性があります。これは正式な見積額ではなく、アクセス数、画像量、キャッシュ、為替、税によって変わります。予備込み月500円を当初の目安とし、実測後に更新します。既存ドメインと既存業務メールの現在の契約費は、このシステムによる追加費用に含めません。

Supabase FreeのDB・Storage・通信量と、ホスティングのリクエスト・処理時間・転送量を定期確認します。Resendも初期段階では無料枠内を想定し、上限へ近づく前に有料プランへの変更を判断します。詳細な検証は[#47](https://github.com/hiratannnnnn/orderflow/issues/47)で追跡します。

料金・登録条件の根拠: [Vercel Pricing](https://vercel.com/pricing)、[Vercel Pro trial](https://vercel.com/docs/plans/pro-plan/trials)、[Vercel Pro billing](https://vercel.com/docs/plans/pro-plan/billing)、[Supabase Pricing](https://supabase.com/pricing)、[Supabase Billing FAQ](https://supabase.com/docs/guides/platform/billing-faq)、[Resend Pricing](https://resend.com/docs/knowledge-base/what-is-resend-pricing)、[Resend Terms](https://resend.com/legal/terms-of-service)、[Stripe Pricing](https://stripe.com/jp/pricing)、[Uber Direct日本向け案内](https://merchants.ubereats.com/jp/ja/services/uber-direct/)、[Uber Direct Get Started](https://developer.uber.com/docs/deliveries/get-started)。

## Uber Eatsとの費用比較

日本向けのUber公式料金では、Uber EatsマーケットプレイスでUberの配達パートナーを利用する場合、店舗のサービス手数料は売上の35%です。一方、Uber Directは売上に対する割合手数料がなく、距離等に応じた配送料がかかります。参考: [Uber Eats事業者向け料金](https://merchants.ubereats.com/jp/ja/pricing/)。

本システムでは、カード決済にStripeの3.6%がかかります。Uber Directの見積配送料を顧客へ明示して原則顧客負担にすれば、店舗が商品売上に対して負担する割合手数料は主にStripeの3.6%です。ただし、送料を含む合計額をStripeで決済する場合、その送料部分にもStripe手数料がかかります。

商品売上50,000円の単純比較:

| 方式 | 店舗側の主な費用 | 商品売上に対する費用例 |
| --- | --- | ---: |
| Uber Eats | 売上の35% | 17,500円 |
| 本システム | Stripe 3.6% | 1,800円 |
| Uber Direct | 距離等に応じた配送料 | APIで都度見積もり。原則顧客へ請求 |

この例では、配送料と本システムの固定費を除く差額は15,700円です。Uber Eatsとの差は31.4ポイントなので、月額固定費を約8,000円とすると、月の商品売上が約26,000円で単純な手数料差が固定費相当になります。

ただし、Uber Eatsの35%にはマーケットプレイス内の集客、注文画面、決済、配達員手配等が含まれます。本システムは新規顧客を自動的に連れてくるものではなく、法人営業、電話、紹介、既存顧客等による集客と一次対応は店舗側で行います。そのため、特に自力で獲得できる法人・大口注文で、店舗に残る金額を増やすための構成として評価します。

実際の比較は次の式で行います。

```text
本システムによる概算削減額
= 商品売上 × (35% - 3.6%)
  - 月額固定費
  - 店舗が負担するUber Direct配送料
  - 独自集客・電話対応等の追加運用費
```

Uber Directの配送料は固定単価ではありません。対象店舗と代表的な配送先でTest modeまたは本番見積もりを取得し、顧客請求額、Stripe手数料分の扱い、見積もり後の価格変動を確認してから最終的な送料ルールを決めます。

## Gmailは利用できるか

### 結論

用途を分ければ利用できます。

- **既存の業務メールを使う用途**: 店舗スタッフが読む問い合わせ、電話相談後の返信、顧客対応。例: `orders@example.jp`、`support@example.jp`
- **Gmail単独を推奨しない用途**: 注文確認、決済リンク、管理者Magic Linkなど、システムが自動送信する重要メール

既に店舗が利用している正式な業務メールを継続し、新規契約は求めません。個人用の`@gmail.com`を複数人で共有しているなど、引き継ぎや監査に問題があると判明した場合だけ改善案を検討します。いずれのサービスでも、担当者間でパスワードを共有せず、個別ユーザー、group、委任などで運用します。

Google WorkspaceのSMTP relayでアプリから送信すること自体は可能ですが、送信上限、spam判定、OAuthまたはrelay設定を考慮する必要があります。GoogleはSMTP relayについて1ユーザーあたり24時間に最大10,000メッセージ等の上限を示しており、通常の個人Gmailは1日500通超などで送信停止になる場合があります。注文メールには配信失敗・bounce・complaint・再試行・冪等性・Webhookの運用も必要なため、通常の受信箱と自動送信基盤を分けます。参考: [Google Workspace SMTP relay](https://support.google.com/a/answer/2956491)、[Gmailの送信制限](https://support.google.com/mail/answer/22839)、[Gmail APIの利用上限](https://developers.google.com/workspace/gmail/api/reference/quota)。

## 自動送信メールの推奨案

現時点の第一候補は **Resend** です。採用確定ではなく、契約条件、個人データの取扱い、保存場所・保持期間を確認して[#29](https://github.com/hiratannnnnn/orderflow/issues/29)で決定します。

候補とする理由:

- Node.js APIで注文メールを送信できる
- Supabase Auth用のSMTPも同じサービスで提供できる
- APIとSMTPの両方で冪等キーを利用できる
- 署名付きWebhookで配信・bounce等を検証できる
- SPF・DKIM用に独自の送信subdomainを分離できる

公式資料: [Email API](https://resend.com/docs/api-reference/emails/send-email)、[SMTP](https://resend.com/docs/send-with-smtp)、[Webhook署名検証](https://resend.com/docs/webhooks/verify-webhooks-requests)、[送信ドメイン管理](https://resend.com/docs/dashboard/domains/introduction)。

構成案:

```text
既存の業務メール
└─ orders@example.jp / support@example.jp
   └─ 人が読む・返信する

Resend
└─ notify.example.jp
   ├─ orders@notify.example.jp: 注文確認・決済リンク
   └─ auth@notify.example.jp: Supabase AuthのMagic Link
```

自動メールの`Reply-To`は、先方が現在運用している正式な業務メールの`orders@...`等へ向けます。認証・注文リンクを書き換える可能性を避けるため、open/click trackingは無効のままにします。Supabaseもproductionでは独自SMTPを推奨しており、標準送信は宛先とrate limitが制限されます。参考: [Supabase Custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp)、[Supabase Production Checklist](https://supabase.com/docs/guides/deployment/going-into-prod)。

## こちらへ渡してほしい業務情報

### 店舗・公開情報

- 正式な店舗名、運営会社名、所在地
- 公開電話番号、法人相談の受付曜日・時間
- 顧客問い合わせ先メールアドレス
- 公開ドメインと希望URL
- 特定商取引法表記、プライバシーポリシー、利用規約、キャンセル・返金規定の承認者

### 商品・受注

- 商品名、説明、税込価格、税率、販売単位、表示順
- 商品画像の原本とWeb掲載許可
- 原材料、アレルギー、保存方法、消費期限
- 法人・大口注文の最低数量、最低金額、必要なリードタイム
- 個別見積、数量割引、送料調整を認める範囲と、操作・承認できる担当者
- 電話前の事前入力項目、決済期限、変更・キャンセル・返金ルール

### 配送

- Uber Directへ登録する正式な集荷住所
- 集荷担当者名と電話番号
- 営業時間、休業日、配達員向けの入店・受け渡し指示
- 配送対象地域、店頭受取・分割配送・代替配送の可否
- Uber予約配送を作成する時期と、配送失敗時の連絡担当者

### 運用・個人情報

- 店舗管理画面を使う全担当者の個別メールアドレスと役割
- 新規注文、決済失敗、配送失敗を受け取る担当者とエスカレーション先
- 注文・相談・監査・メール配信記録の保持期間
- 顧客情報を閲覧できる役割
- 個人情報事故、返金、配達事故の一次対応責任者

## 渡してはいけないもの

次の情報をメール、チャット、Issue、Gitリポジトリへ貼り付けないでください。

- 各サービスのログインパスワード
- 2段階認証コード、復旧コード、秘密鍵
- Stripeの本人確認書類、銀行口座の認証情報
- API Secret、service-role key、Webhook signing secretの平文
- 実顧客の注文情報を含むテストデータ

秘密情報をGmail本文へ貼り付け、受信後に双方で削除する方法は、通常手順として採用しません。削除しても、転送、通知、端末上のcopy、同期先、backup等から確実に回収できたことを証明できないためです。Gmailの情報保護modeも、期限設定とaccess取消、転送・copy・download等の抑止には使えますが、Google自身がscreen shot、写真、悪意あるprogramによる取得までは防げないと説明しています。参考: [Gmailの情報保護mode](https://support.google.com/mail/answer/7674059)。

先方へterminal操作を依頼せず、次の順で対応します。

1. **利用者招待:** 先方が本番account、契約、請求を所有したまま、開発者自身のaccountをserviceのTeamへ招待する。設定や障害対応を円滑にするため、技術作業に必要な広いAdminまたはDeveloper権限を付与する場合がある。開発者は事業者確認、銀行口座、カード、請求、入出金、売上受取、返金判断、契約名義・所有権の入力・変更・運用を行わない。ログインpassword、MFA code、API secret自体は送らない。作業完了後は継続保守に必要な権限へ見直す。
2. **管理画面へ直接入力:** 招待で解決できない場合は、対面または画面共有で開発者が場所を案内し、先方がVercel等のsecret入力欄へ直接貼り付ける。先方にはbrowser操作だけを依頼し、terminal、`.env`、Gitは触らせない。
3. **期限付き暗号化link:** local smoke等のため開発者への受け渡し自体が避けられない場合に限り、end-to-end暗号化、短い有効期限、閲覧回数制限、手動削除を備えたone-time linkを使う。受領後は直ちにsecret storeへ登録し、linkを無効化する。本番secretは疎通後にrotationする。候補の[Bitwarden Send](https://bitwarden.com/help/create-send/)は暗号化textをlinkで共有でき、削除日時と閲覧回数を制限できる。

Gmailは、招待メール、登録完了、Account ID、設定場所、作業日時等の**秘密ではない連絡**だけに使います。障害等で上記手段を使えず業務を止められない場合でも、Gmail本文で許容する例外は、実データへaccessできない短命なsandbox credentialに限定し、情報保護modeと別経路の確認を使ったうえで、受領直後にrotationします。production secret、password、MFA・復旧code、本人確認資料は例外に含めません。

### Stripe登録ミーティングで行うこと

Stripeについては、当面のlocal検証を開発者所有sandboxで行えるため、現時点で先方からsecret keyを受け渡してもらう必要はありません。ただし、先方accountのsandbox設定、API key、Webhook、event log、接続エラーを開発者自身で確認できるよう、登録ミーティング中に先方から開発者のStripe login用メールアドレスをTeam memberとして招待してもらいます。これにより、その後の設定確認のたびに先方へ画面共有やsecret転送を依頼せずに済みます。

ミーティングでは次の分担にします。

1. 先方が自社のメールアドレスでStripe accountを作成し、Ownerを保持する。
2. 先方が事業者情報、代表者確認、入金口座、請求・法務情報を入力する。開発者はこれらの情報を受領・保存しない。
3. `Settings` → `Team and security` → `Add member`から、開発者のStripe login用メールアドレスを招待する。
4. 最初は先方account内の特定sandboxに必要なroleだけを付与し、Checkout、Webhook、event logを接続する。本番接続時にlive accountのDeveloper roleが必要になった場合だけ追加する。
5. 本番接続後、保守で必要な権限を確認し、不要なroleは縮小または解除する。

StripeのDeveloper roleはAPI key、event、決済、顧客、返金等へ広くaccessできるため、単に「設定が楽だから」という理由で無期限に付与しません。一方、統合担当者がTeamにいれば、API key、Webhook endpoint、署名secret、Webhook delivery logを自分で設定・診断できるため、初期接続と障害対応は大幅に進めやすくなります。先方はOwnerのままとし、所有権変更、password共有、MFA code共有は行いません。参考: [StripeのTeam招待](https://docs.stripe.com/get-started/account/teams)、[Stripeのrole](https://docs.stripe.com/get-started/account/teams/roles)、[Stripe sandboxのaccess管理](https://docs.stripe.com/sandboxes/dashboard/manage-access)、[Stripe API keyの管理](https://docs.stripe.com/keys)、[GitHub Actions Secrets](https://docs.github.com/en/actions/concepts/security/secrets)。

### Uber Direct登録ミーティングで行うこと

Uber Directの新規organization作成には、Uber loginに加えて会社名、会社・店舗所在地、業種、管理者氏名、メールアドレス、電話番号、利用規約・API利用規約への同意が必要です。Stripeの開発者所有sandboxとは異なり、先方の正式情報を使うため、開発者が試しに仮organizationを完成させず、先方との登録ミーティングで作成します。既存のUber Direct organizationやUber担当者とのmanaged契約がある場合は、重複登録せず既存環境を確認します。

先方がorganizationのAdminを保持し、Dashboardの`Users`から開発者のUber login用メールアドレスをAdminとして招待します。招待された開発者は`welcome@uber.com`のlinkを開き、招待先メールアドレスとメールで届く4桁codeで本人確認します。招待参加時のphone入力はoptionalであり、Uberの案内どおりskipします。Google等で作成済みのUber loginがある場合も、権限はGoogle account自体ではなく、招待された同じメールアドレスのUber userへ追加されます。

Uber DirectにはStripeのDeveloper roleに相当する専用roleがありません。`Employee`は配送作成・履歴確認向けで、Developer sectionやuser管理を含む統合作業には`Admin`が必要です。そのため登録・接続中は開発者をAdminにし、接続後に継続保守の必要性を確認して縮小または解除します。Admin画面上で請求機能が見える場合でも、支払方法、請求、入出金等の金銭情報は先方だけが入力・変更し、開発者は操作しません。開発者はDeveloper sectionからTest modeの`Customer ID`、`Client ID`、`Client Secret`を自分で確認してsecret storeへ登録し、先方へGmail等で転送を依頼しません。

Test mode credentialでは実配送は作成されず、account作成時のbilling入力はskipできます。production credentialと実配送の前に、先方が有効な支払方法と必要な契約情報を設定します。受信Webhookは外部から到達できるHTTPS URLが必要なため、公開検証環境を用意した後に設定します。参考: [Uber Direct Get Started](https://developer.uber.com/docs/deliveries-jp/get-started)、[Uber Direct accountとuser追加](https://help.uber.com/merchants-and-restaurants/article/uber-direct---accounts-set-up?nodeId=98f1b865-4920-4532-af40-b3fe523d97ff)、[Uber Direct organization role](https://developer.uber.com/docs/deliveries/api-reference/org)。

StripeとUber Directの先方所有account、開発者招待、secret非転送、権限見直しは[#44](https://github.com/hiratannnnnn/orderflow/issues/44)で追跡します。credential取得後の公式Test mode疎通は[#20](https://github.com/hiratannnnnn/orderflow/issues/20)の担当であり、登録作業と混同しません。

## アカウント作成後に連絡してほしい内容

秘密値そのものではなく、次を連絡してください。

- サービス名と、登録が完了した環境（sandbox / production）
- Organization、Team、Project、Accountの表示名またはID
- 招待を送信した相手と付与したrole
- 独自ドメイン、送信subdomain、公開URL
- DNSレコードの登録担当者
- 請求・契約・障害連絡の担当者
- API、SMTP、Webhookのsecretをどのsecret管理画面へ登録したか
- sandboxでの疎通を開始してよいか

Stripeはsandbox keyで実課金なしにテストでき、Uber DirectもTest mode credentialでは実配送を発生させず統合確認ができます。参考: [Stripe API keys](https://docs.stripe.com/keys)、[Uber Direct Get Started](https://developer.uber.com/docs/deliveries/get-started)。
