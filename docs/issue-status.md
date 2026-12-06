# GitHub Issueの現況

最終更新: 2026-09-08

この文書は、GitHub Issueと実装のずれを防ぐための索引です。具体的な次の作業は[TODO](../TODO.md)、業務判断は各Issue、実装済みの事実はコードとmigrationを正とします。完了済みの履歴をTODOとして再掲しません。

## 優先順位

### 再開時の順序

1. #48で、必要時の店舗発信電話、店舗の最終確認、注文メール、カード決済の順序を確定する。
2. #48の結果を#40・#41・#29へ反映し、法人向け導線とメール・決済を実装可能なIssueへ分割する。確定までは旧フローを実装しない。
3. #47でSupabase FreeとCloud Run東京の構成を検証し、#46でDB・Storage・通信量を定期確認する運用を定める。
4. #44はStripeの登録・開発者招待まで完了済み。Uber Directの認証結果と招待を待ち、credential・hosted環境が用意できたら#20・#24・#25を実行する。
5. #43の中央台帳を基準に、#48から生じる業務設定とsnapshot・同期testを分割Issueへ反映する。保持期間決定後に#28を進める。

現時点のopen Issue 21件に、実装完了済みの閉じ忘れはありません。部分実装済みIssueは、残る完了条件が別Issueへ完全移管されていないためopenを維持します。

### 顧客導線

| Issue | 位置付け |
| --- | --- |
| [#48](https://github.com/hiratannnnnn/orderflow/issues/48) | オンライン完結を基本とし、必要時だけ店舗から電話する前提で、最終確認、注文メール、カード決済の順序を確定する最優先の業務要件Issue |
| [#40](https://github.com/hiratannnnnn/orderflow/issues/40) | #48の共通フローを法人向けの入力項目・期限・価格・送料・例外処理へ反映し、実装Issueへ分割する |
| [#41](https://github.com/hiratannnnnn/orderflow/issues/41) | 旧決済例外案。#48で決済順序を確定後、必要性と内容を再評価するまで先行実装しない |
| [#42](https://github.com/hiratannnnnn/orderflow/issues/42) | 公開トップ、法人説明、安全な個人向け副導線、本文skip link、現在地の`aria-current`、主要keyboard browser testまで実装済み。正式文言・連絡先・素材、実screen reader、本番相当確認が残る公開入口UI Issue |

### 店舗管理

| Issue | 位置付け |
| --- | --- |
| [#45](https://github.com/hiratannnnnn/orderflow/issues/45) | 認証済み店舗担当者が機能追加・改善要望を送信するP2フォーム。要望をDBで安全に受け付け、開発者が確認・匿名化してから必要に応じてGitHub Issueへ整理する。緊急連絡窓口や公開Issueへの自動投稿にはしない |

### 実装を広げる前のgate

実装を広げる前のrepository内gateは[#18](https://github.com/hiratannnnnn/orderflow/issues/18)、[#17](https://github.com/hiratannnnnn/orderflow/issues/17)、[#16](https://github.com/hiratannnnnn/orderflow/issues/16)まで完了しました。以後は下記の外部連携・運用gateを、該当機能と同じ変更で閉じます。

### 設定管理

| Issue | 位置付け |
| --- | --- |
| [#43](https://github.com/hiratannnnnn/orderflow/issues/43) | [可変パラメータ台帳](configuration-parameters.md)を作成し、現行の業務設定、技術安全値、外部仕様、未決定値、正となる保存場所を棚卸し済み。#40確定後に法人注文versionのsnapshotと、設定変更時の同期testを分割Issueへ反映する |

### インフラと利用量

| Issue | 位置付け |
| --- | --- |
| [#47](https://github.com/hiratannnnnn/orderflow/issues/47) | Supabaseを継続し、Freeから開始する。Cloud Run東京を第一候補に、小規模時の動作、料金、運用、可視化方法を検証する |
| [#46](https://github.com/hiratannnnnn/orderflow/issues/46) | 売上・traffic増加を前提に、SupabaseのDB・Storage・通信量と無料枠の仕様変更を定期確認する |

### 外部連携と運用

| Issue | 位置付け |
| --- | --- |
| [#44](https://github.com/hiratannnnnn/orderflow/issues/44) | Stripeは先方所有accountの登録と開発者招待まで完了。Uber Directは認証結果待ちで、認証後に招待とcredential準備を続ける外部準備gate |
| [#29](https://github.com/hiratannnnnn/orderflow/issues/29) | ローカルworker・管理再送UI・実session/DB E2Eは完了。実providerと実行基盤は整備を続けるが、業務上の送信triggerは#48のメール・決済順序確定後に固定する |
| [#19](https://github.com/hiratannnnnn/orderflow/issues/19) | Uber raw body署名検証、Route、durable inbox、重複・改ざん・配送作成との到着順逆転は実装済み。残る状態適用、provider event時刻の順不同規則、再処理 |
| [#9](https://github.com/hiratannnnnn/orderflow/issues/9) | Uber adapter、Fake、DB予約、結果不明block、actor監査、provider実行use caseは実装済み。残る再見積もりcontext、手動API、timeout照合と定期照合 |
| [#20](https://github.com/hiratannnnnn/orderflow/issues/20) | 出典付き匿名fixture、403・429・5xx分類、通常CIから分離した手動workflowは実装済み。残るStripe sandbox・Uber Direct test modeのcredential設定と実疎通 |
| [#28](https://github.com/hiratannnnnn/orderflow/issues/28) | PII、技術record、放棄注文の保持・匿名化・cleanup |
| [#21](https://github.com/hiratannnnnn/orderflow/issues/21) | 顧客購入から実Magic Link管理ログイン、注文確認、調理開始・完了、監査証跡、認証・水平権限・rate limitの失敗系まではbrowser E2E済み。手動配送依頼API実装後の管理配送操作を残す |

### 本番環境で閉じるgate

| Issue | repository外で必要な確認 |
| --- | --- |
| [#24](https://github.com/hiratannnnnn/orderflow/issues/24) | #47でホストを確定後、採用環境の入口・監視・logにメールquery tokenやPIIが残らないことを確認するよう対象を更新する |
| [#25](https://github.com/hiratannnnnn/orderflow/issues/25) | ホスト済みSupabaseでRedirect URL、メールtemplate、実Magic Link、SSR Cookie sessionをsmokeする |
| [#26](https://github.com/hiratannnnnn/orderflow/issues/26) | 手動配送依頼APIを実装するとき、検証済み管理者actorを既存の監査境界へ接続する |

## 業務判断待ち

- [#48](https://github.com/hiratannnnnn/orderflow/issues/48): 必要時だけ店舗から電話する前提で、店舗確認、注文成立、注文メール、カード決済の順序と例外を確定する。
- [#40](https://github.com/hiratannnnnn/orderflow/issues/40): #48の結果を法人向けの入力項目、期限、価格変更権限、送料差額、予約作成時期、修正・キャンセルへ反映する。
- [#1](https://github.com/hiratannnnnn/orderflow/issues/1): 即時価格変更UIと価格履歴保存は実装済み。残るのは予約変更、履歴表示、承認の店舗運用であり、既存モデルを戻すIssueではない。
- [#4](https://github.com/hiratannnnnn/orderflow/issues/4): 店舗の実運用、操作担当、例外対応。
- [#12](https://github.com/hiratannnnnn/orderflow/issues/12): #2・#4を受けた未確定状態だけを追加する。現在の独立した注文・決済・準備・配送状態を一つへ戻さない。

## 完了として整理したIssue

- [#2](https://github.com/hiratannnnnn/orderflow/issues/2): 注文成立のタイミングに関する未決事項を#48へ集約し、重複を避けるためクローズ。
- [#38](https://github.com/hiratannnnnn/orderflow/issues/38): 顧客から店舗へ電話する通常導線を廃止し、店舗発信の必要時確認を扱う#48へ統合してクローズ。
- [#8](https://github.com/hiratannnnnn/orderflow/issues/8): JPEG・PNG・WebP／5MiBのMVP仕様、非公開Storage bucket、管理画面upload・preview・差し替え・削除、membership再検証、顧客向け同一オリジン配信、補償削除と旧object cleanupを実装。
- [#37](https://github.com/hiratannnnnn/orderflow/issues/37): 開発メニュー上でMailpitを「開発メール受信箱」と表現し、ローカルSupabase同梱・外部送信なし・Magic Linkと注文メール確認用であることを明記。
- [#36](https://github.com/hiratannnnnn/orderflow/issues/36): token保護された注文状況payloadへ公開store slugを追加し、注文状況から商品一覧へ戻る導線を実装。内部store IDは非露出のまま維持。
- [#35](https://github.com/hiratannnnnn/orderflow/issues/35): 商品、お届け先、注文確認を一度に表示せず、段階制御・矢印キー操作・見積期限切れ時の復帰を備えた3ステップtabへ再設計。
- [#34](https://github.com/hiratannnnnn/orderflow/issues/34): 店名をOrderFlow Demo Storeへ統一し、水色基調の中央hero、比較しやすい商品grid、step tab、form、確認panel、dialog、注文状況をresponsive・focus・reduced motion込みで整備。
- [#33](https://github.com/hiratannnnnn/orderflow/issues/33): 商品数量をnative modal dialogで選択し、未確定キャンセル、Escape、初期focus、起点へのfocus return、0点削除を実装。
- [#32](https://github.com/hiratannnnnn/orderflow/issues/32): 注文拒否10 codeを再見積もり・日時・数量・再読込などの具体案内へ変換し、内部operation非露出をunit・HTTP契約testで固定。
- [#31](https://github.com/hiratannnnnn/orderflow/issues/31): 開発fixtureを中立的な名称のセット商品候補9件へ更新し、productionに出ない配送先・日時・顧客情報の自動入力を追加。
- [#30](https://github.com/hiratannnnnn/orderflow/issues/30): 顧客注文・注文状況画面、入力・focus・見積期限切れUXを実装し、390px幅のPlaywrightでキーボード商品選択、配送見積もり、二重click防止、Fake決済、paid/confirmed表示まで完走済み。
- [#7](https://github.com/hiratannnnnn/orderflow/issues/7): application認可、RLS、authenticated RPC、service-role RPCのstore境界、水平権限昇格testを実装済み。
- [#10](https://github.com/hiratannnnnn/orderflow/issues/10): 用途別token、hash保存、期限・失効、非消費型メールlink交換、HttpOnly Cookie、顧客payload最小化を実装済み。platform log確認だけは#24へ集約。
- [#22](https://github.com/hiratannnnnn/orderflow/issues/22): 最終試行中のメールjobをactiveとして保護済み。
- [#23](https://github.com/hiratannnnnn/orderflow/issues/23): `confirmed`かつpaid以外の準備遷移をdomain、RPC、triggerで拒否済み。
- [#27](https://github.com/hiratannnnnn/orderflow/issues/27): 未定義の商品optionを公開Checkout schemaから除外し、Repositoryはoptionを送らず、公開注文作成RPCもoptionと未知fieldを拒否する。信頼済みoptionモデルを将来追加するまで注文snapshotは空配列にする。
- [#18](https://github.com/hiratannnnnn/orderflow/issues/18): statements 85%、branches 78%、functions 90%、lines 88%のcoverage gateと、fresh reset・pgTAP・DB lintを行う独立CI jobを実装済み。両jobは全PRとmain pushで実行し、外部credentialを必要としない。
- [#17](https://github.com/hiratannnnnn/orderflow/issues/17): test専用`dblink`の別sessionをDB lock barrierへ同期させ、同一keyの同一・異payload、同一見積もり、provider失敗後の再試行、遅い制約違反の全rollbackを33 pgTAPで検証済み。実行固有fixtureをcleanupし、連続実行でも結果が変わらない。
- [#16](https://github.com/hiratannnnnn/orderflow/issues/16): 公開メニューをtest可能なhandler境界へ分離し、配送見積もり・healthと合わせて13 HTTP契約testを追加。既存のCheckout、注文status・access、Fake決済、管理認証入口testと合わせ、公開経路のstatus、schema、header、cookie、guard順序、情報非露出を固定済み。

## 互換性・暫定処理の判断

- `sb_publishable_` / `sb_secret_`に加えて旧JWT形式のSupabase keyを受ける処理は、ローカルCLIと既存Projectの移行互換性です。新規環境ではpublishable/secret keyを使い、旧形式を推奨しません。
- `system:legacy_database`は監査actor列追加前の既存行を、actorなしのまま残さないためのmigration backfillです。新しい実行時処理が使うactorではありません。
- Fake payment、delivery、email providerは開発・test専用の明示的なadapterです。productionでfail-closedするため、実providerの代替や確認済み扱いにはしません。
- `fake-order-flow.integration.test.ts`は複数HTTP境界の値渡しを確認しますが、applicationをmockするためE2Eではありません。名称上の`integration`を根拠に#17・#21を完了扱いにしません。
