# テスト戦略

## 1. 目的

この文書は、OrderFlowの単体テストと結合テストを、担当者や実行環境が変わっても同じ品質で運用するための基準です。テスト件数やカバレッジだけを目的にせず、注文、決済、配送、店舗境界について、障害が本番へ到達する確率と発見までの時間を下げます。

特に次を保証します。

- 金額、税、受注条件、状態遷移の業務ルールが境界値を含めて再現可能である。
- 店舗境界、認証、RLS、公開レスポンスからの情報漏えいを継続的に検出できる。
- 注文作成、見積もり消費、Webhook、冪等処理が重複・競合・順不同でも不変条件を壊さない。
- Stripe、Uber Direct、Supabaseの障害や契約変更を、自社ドメインの失敗と区別して検出できる。
- ローカルとCIで決定的に動作し、並行する開発者やエージェントの共有状態に依存しない。

この文書は [実装方針と技術決定](implementation-decisions.md) のテスト方針を具体化します。業務状態と不変条件は [ドメインモデル](domain-model.md) を正とします。

## 2. 品質リスクと優先順位

テストはコード量ではなく、失敗時の影響と発生可能性で優先します。

| 優先度 | 対象 | 代表的な障害 | 必須の検証層 |
| --- | --- | --- | --- |
| P0 | 金額、決済、注文作成、冪等性 | 二重請求、誤請求、注文欠損、重複注文 | unit、application、DB integration、HTTP contract |
| P0 | テナント・店舗境界、認証、token、RLS | 他店舗・他顧客データの漏えい、権限昇格 | unit、DB integration、HTTP contract |
| P0 | Webhook、状態遷移 | 重複反映、順不同イベントによる状態巻き戻り | unit、application、DB integration |
| P1 | 配送見積もり・配送依頼 | 期限切れ利用、住所不一致、外部障害時の不整合 | unit、adapter contract、DB integration |
| P1 | 商品・価格・受注期間 | 非公開商品の販売、期間境界の誤判定 | unit、DB integration、HTTP contract |
| P2 | 表示用mapper、公開レスポンス | 表示崩れ、内部IDの露出 | unit、HTTP contract |

P0の変更は正常系だけで完了としません。最低でも、権限違反、重複、期限切れまたは境界値、依存先障害、トランザクションrollbackのうち該当するケースを同じ変更で追加します。

## 3. テスト層と責務

同じ業務ルールを全層で網羅しません。各層は、その層でしか検出できない契約だけを詳しく検証します。

### 3.1 Unit test

対象は純粋なdomain関数、validation、mapper、エラー変換、認可判定です。DB、network、環境変数、実時刻を使用せず、通常は1 test fileを100 ms未満で完了させます。

- 時刻、ID、乱数は引数または生成関数として注入する。
- domain testではmock frameworkを使わず、入力値と戻り値を直接検証する。
- 同値クラス、境界値、許可遷移と禁止遷移をtable-driven testで表現する。
- 例外文言の全文ではなく、公開 `code`、HTTP status、retry可否、非公開detailsの有無を検証する。
- private関数や呼び出し回数ではなく、観測可能な結果と不変条件を検証する。

### 3.2 Application component test

対象はuse caseまたはapplication serviceです。小さなin-memory repository/provider fakeをinterfaceに対して作り、複数のdomain処理と副作用の調停を検証します。

- 成功、依存先失敗、部分失敗、再試行、重複要求を検証する。
- DB SDKや外部SDK全体をmockしない。
- 保存前に外部呼び出しが必要か、外部ID保存後にどの処理へ進むかなど、副作用の順序を検証する。
- fakeはテスト内または対象機能のtest supportへ最小限に置き、実装都合の万能mockを共有しない。

### 3.3 Adapter contract test

対象はSupabase Repository、Stripe/Uber adapter、署名検証、外部payload mapperです。自社interfaceと外部契約の変換だけを検証します。

- RepositoryはRPC名、店舗境界を含む引数、戻り値validation、既知DB errorの変換を検証する。
- providerは公式仕様から得たfixtureでrequest/response、認証、timeout、429、5xx、不正payloadを検証する。
- fixtureには取得元、API versionまたは確認日を記録し、secretと実顧客情報を含めない。
- SDK内部の挙動を再実装するassertや巨大snapshotを避ける。
- 公式sandbox/test modeのcontract testは手動または定期実行とし、通常のPRで外部networkへ依存させない。

### 3.4 Database integration test

対象はmigration、constraint、RLS、grant、trigger、RPC、transaction、lockです。ローカルSupabaseへmigrationを最初から適用し、pgTAPで検証します。

- 各fileは `begin` / `rollback` で閉じ、実行順に依存しない。
- fixtureのUUID、slug、外部IDはfile固有prefixを使い、別fileや並行作業と衝突させない。
- 成功時の行だけでなく、失敗後に注文、決済、見積もり、outboxが残らないことを検証する。
- `anon`、`authenticated`、`service_role` と、所属店舗・別店舗の組み合わせを検証する。
- 同時実行は単一transactionの疑似検証で代替せず、別connectionから同じ冪等キー、見積もり、jobを競合させる専用testで確認する。
- SQLSTATEだけでなく、アプリケーションが変換する安定したerror codeも固定する。

Checkoutの専用競合testは`checkout_concurrency.test.sql`です。test中だけ`dblink`を有効にして独立worker sessionを作り、両workerがDB lock待ちへ到達したことを`pg_stat_activity`で確認してからbarrierを解放します。短いpollと5秒のdeadlineはbarrier到達の観測とharness異常のfail-fastにだけ使い、実行順やsleep時間で勝者を決めません。fixtureは実行ごとのUUIDで作成し、test用schema、データ、extensionを終了時に除去します。

### 3.5 HTTP integration / Route contract test

対象はRoute Handlerの公開HTTP契約です。application serviceまたはfactoryを差し替えられる境界を用意し、実network serverを起動せずに `Request` / `Response` で高速に検証します。DBまで通す少数のtestは別suiteに分離します。

- method、path parameter、JSON schema、body size、content type、認証、cookieを検証する。
- status、response schema、`code`、`x-request-id`、cache headerを検証する。
- 内部ID、provider payload、stack、secret、不要な個人情報がresponseへ出ないことをnegative assertionする。
- 同一冪等キーのreplayは同一業務結果を返し、payload不一致はconflictになることを検証する。
- 500系でも公開error schemaが崩れず、retry可能な失敗だけが区別されることを検証する。

### 3.6 End-to-end test

E2Eは単体・結合テストを置き換えません。公開APIと主要UIが安定した段階で、商品選択から注文確認、店舗操作、配送完了までの少数の重要flowに限定します。現在は専用tenantと管理userを前後にcleanupし、9商品の表示、数量dialogのkeyboard操作・未確定キャンセル・focus return、複数商品の選択、3ステップtabの段階制御と矢印キー操作、開発用フォーム自動入力、配送見積もり、Fake決済、注文後の商品一覧復帰、Mailpitの実Magic Link、SSR管理session、注文確認、調理開始・完了をPlaywrightで確認します。加えて、未認証、別店舗への水平権限昇格、logout後のsession無効化、未知メールのuser非生成、管理認証rate limitを独立したE2Eで検証します。P0ルールの組み合わせは下位層で検証します。

E2Eのassertは画面自身の成功表示だけを根拠にしません。永続化を伴う重要操作は、test専用の独立したDB観測から最終状態、actor、監査件数、遷移metadataを照合し、replayが重複監査を作らないことまで確認します。失敗系ではstatusとerror codeに加え、禁止された副作用がないことと、responseへ内部ID・tenant ID・入力メールが露出しないことをnegative assertionします。

共有fixture、rate-limit bucket、メール受信箱はtest間で明示的に分離または対象scopeだけを初期化します。主要E2Eは`--repeat-each=2`でも成功することを定期的に確認し、反復失敗を待機時間やretryで隠さず、順序依存、曖昧なselector、共有状態として原因を除去します。

### 3.7 公開Route契約test対応表

公開・未認証入口は次のtestで追跡します。成功と代表失敗に加え、該当する`x-request-id`、cache、cookie、`Retry-After`、clean redirect、内部情報非露出を固定します。管理session必須APIとCronは別の認証・認可contract testで追跡します。

| Route | 契約test | 主な固定内容 |
| --- | --- | --- |
| `GET /api/health` | `src/app/api/health/route.test.ts` | status、request ID、no-store |
| `GET /api/stores/:storeSlug/menu` | `src/app/api/stores/[storeSlug]/menu/route.test.ts` | 成功、slug、既知・未知error、public cache、内部store ID非露出 |
| `POST /api/stores/:storeSlug/delivery-quotes` | `src/app/api/stores/[storeSlug]/delivery-quotes/route.test.ts` | malformed・oversize JSON、Content-Type・Origin、provider error、429、情報非露出 |
| `POST /api/stores/:storeSlug/checkouts` | `src/app/api/stores/[storeSlug]/checkouts/route.test.ts` | 成功、malformed JSON、guard先行、429、scoped HttpOnly Cookie |
| `POST /api/webhooks/stripe` | `src/app/api/webhooks/stripe/route.test.ts` | raw body維持、署名失敗、未購読event、body上限、情報非露出 |
| `GET /api/orders/:publicReference` | `src/app/api/orders/[publicReference]/route.test.ts` | Cookie、no-store、access失敗、PII・provider ID非露出 |
| `GET /orders/:publicReference/access` | `src/app/orders/[publicReference]/access/route.test.ts` | token除去redirect、Cookie、無効token、no-referrer |
| `POST /api/orders/:publicReference/fake-payment` | `src/app/api/orders/[publicReference]/fake-payment/route.test.ts` | 成功redirect、production相当の無効化、Origin |
| `POST /api/admin/auth/otp` | `src/app/api/admin/auth/otp/admin-otp-post-handler.test.ts` | 列挙耐性、入力、guard、メール非反射 |
| `GET /auth/callback` | `src/app/auth/callback/auth-callback-get-handler.test.ts` | PKCE交換、local redirect、code除去、失敗sanitization |

## 4. 必須テストマトリクス

新機能は該当する行を満たします。該当しない項目はPRで理由を説明します。

| 観点 | Unit / application | DB integration | HTTP / adapter |
| --- | --- | --- | --- |
| 正常系 | 業務結果、保存内容 | 永続化結果、snapshot | status、schema、header |
| 境界値 | 直前、境界、直後 | 有効期間、最大値、constraint | body size、日時、文字列長 |
| 権限 | role判定 | grant、RLS、別店舗 | cookie/token、公開項目 |
| 重複 | 同じkeyのreplay | unique、lock、競合 | 同じ結果、payload不一致 |
| 順不同 | 古いevent、終端後event | 状態巻き戻り拒否 | provider event mapping |
| 期限 | clock固定 | DB時刻境界 | 期限切れ公開error |
| 障害 | fakeの失敗注入 | rollback、outbox整合性 | timeout、429、5xx、不正payload |
| 情報保護 | error sanitization | 平文token非保存 | secret/PII/internal ID非露出 |

主要領域の追加要件は次のとおりです。

- Checkout: ブラウザ指定金額の無視、DB価格再計算、見積もり一回消費、同一key同一payloadのreplay、同一key異payloadの409、途中失敗の全rollback。
- Payment Webhook: 署名不正、event重複、古いevent、金額・通貨・注文不一致、DB更新失敗後の再処理。
- Delivery: 住所fingerprint不一致、期限切れ、配送不可、provider timeout、見積額と顧客請求額のsnapshot分離。
- Admin: 未認証、membershipなし、別店舗membership、許可操作、禁止状態遷移、監査記録。
- Order access: 生token非保存、hash比較、期限、cookie属性、public reference総当たりへの耐性、顧客に不要な項目の非公開。

## 5. Test dataと並行開発の分離

テストが隣の開発者・エージェントや別CI workerを妨げないことを完了条件に含めます。

- 既存の未commit fileは他作業者の所有物として扱い、テスト追加のために移動、整形、削除しない。
- sourceに対応するtestは同じdirectoryへ新規追加し、共有fixtureや設定変更は必要性が確定してから別変更にする。
- DB fixtureは実顧客に見えない `.invalid` email、予約済み電話番号、架空住所だけを使う。
- UUIDはtest fileごとに割り当てたprefix、可読なslugはsuite固有prefixを使う。固定値を使う場合も他suiteと共有しない。
- 外部sandboxではrun IDをmetadataやidempotency keyへ含める。cleanupは自分のrun IDだけを対象にし、全件削除を禁止する。
- `process.env`、fake timer、module mockを変更したtestは `afterEach` で必ず復元する。同一file内でも実行順依存を作らない。
- unit testは並列安全を必須とする。共有DBを使うsuiteは直列化ではなくschema/fixture分離を優先し、やむを得ない直列化は理由を記録する。
- port、temp directory、出力artifactはOSまたはtest runnerに一意値を割り当てさせる。固定portやrepository内の一時fileを共有しない。

## 6. 判定基準

### Coverage

2026-08-26の参考値は、Vitest 15 files / 79 tests、statements 86.80%、branches 79.26%、functions 91.17%、lines 89.80%です。これは品質目標そのものではなく、急な劣化を検出するbaselineです。2026-09-01時点では`pnpm test:coverage`が69 files / 335 testsを実行し、statements 89.44%、branches 81.39%、functions 90.49%、lines 92.25%です。

次の基準を運用します。

1. 全体閾値を statements 85%、branches 78%、functions 90%、lines 88% とし、`vitest.config.ts`とCIで退行を拒否する。
2. 変更行は lines 90%、branches 85%を目標とし、未到達なら未検証リスクをPRへ明記する。
3. P0の純粋domain、認可、冪等性、Webhook判定は lines/statements 95%、branches 90%、functions 100%を最低目安とする。
4. generated code、型定義、framework wiringは除外理由を設定へ明記する。テストしにくいという理由だけで除外しない。

Coverageを満たすだけの到達不能入力や実装追従assertは追加しません。重大な条件分岐にはmutation testを定期的に適用し、assertが分岐の誤りを実際に検出するか確認します。

### Flaky test

- unit、application、DB testの自動retryは禁止する。失敗は原因を修正する。
- E2EのretryはCI環境由来の調査用に最大1回とし、初回失敗も記録する。
- 失敗時はseed、run ID、request ID、スクリーンショット、traceをsecret/PIIなしで保存する。
- flaky testを無期限にskipしない。隔離にはissue、owner、期限、守れなくなる要件を記録する。

### Performance

- `pnpm test` は外部serviceなしで実行し、PRの高速feedbackを維持する。
- 個別unit testへ実時間のsleep、polling、network retryを入れない。fake clockで進める。
- 遅いsuiteはtest名ではなく実行レーンで分離し、通常testを直列化して隠さない。

## 7. CIレーン

| レーン | 実行契機 | 内容 | 失敗時 |
| --- | --- | --- | --- |
| Fast quality | 全PR、main push | format、lint、typecheck、unit/application/adapter、build、coverage | merge不可 |
| DB integration | 全PR、main push | Supabase起動、fresh reset、pgTAP、DB lint、並行性test | merge不可 |
| E2E smoke | 主要flow変更PR、main push | Fake providerによる購入主要flow | merge不可 |
| Provider contract | 手動、定期、provider変更 | 公式test mode、署名、payload契約 | release判定、通常PRを不安定化させない |
| Extended regression | nightly | 全E2E、競合、mutation、長時間障害test | 翌営業日までにtriage |

Fast quality、DB integration、E2E smokeにはpath filterを設定しません。migration以外にも共通auth、生成DB型、Repository、test infrastructureが契約へ影響し、required check自体が現れないPRを作らないためです。branch protectionでは3jobすべてをrequired checkにします。

Provider contractのオフラインfixtureはFast qualityで毎回実行します。実network smokeは`Provider contract` workflowの手動実行に限定し、GitHub Environmentの承認とtest credentialを要求します。credential不足はskipせず失敗として表示します。具体的な実行・更新手順は[外部provider契約テスト](integrations/provider-contract-testing.md)を参照してください。

## 8. Test case記述規約

- test名は「条件 → 観測可能な結果」を表し、実装関数名の言い換えにしない。
- Arrange / Act / Assertを空行で分け、1 testは1つの業務上の理由で失敗するようにする。
- parameterized testのcase名に境界値を表示する。
- 業務結果は個別propertyで明示的にassertし、巨大snapshotへ埋めない。
- error testは `code` とstatusを必須にし、機密値がmessage/detailsへ含まれないことも検証する。
- bug修正は、修正前に失敗する最小の回帰testを追加する。
- 現在日時に依存するcaseではUTCの固定instantと店舗timezoneを明示し、DSTを扱う地域を追加する場合は切替境界も追加する。

## 9. Definition of Done

機能変更は次を満たして完了です。

- 要件と不変条件が、適切な最下層のtestで検証されている。
- P0/P1なら失敗系と境界値が正常系と同じ変更に含まれる。
- schema、RLS、RPC変更にはpgTAPがあり、fresh migrationから成功する。
- 公開API変更にはstatus、schema、error code、認証、情報非露出のtestがある。
- 外部provider変更にはfixture provenanceと異常responseのcontract testがある。
- testは単独、順序入替、並列実行で結果が変わらず、実時刻や外部networkに依存しない。
- `pnpm verify` が成功し、DB変更時はローカルSupabase起動後の `pnpm verify:db` も成功する。
- Coverage閾値を満たし、skip、retry、除外には追跡可能な理由と期限がある。
- test log、fixture、artifactにsecret、平文token、実顧客情報がない。

## 10. 導入順序

共有設定への変更を小さく保つため、次の順で導入します。

1. 新規Route HandlerごとにHTTP contract testを追加し、依存生成をtestから差し替えられる狭いcomposition boundaryを設ける。
2. CheckoutとWebhookについてapplication fakeとDB integrationを揃え、重複、競合、rollbackをP0 gateにする。
3. [x] Vitest coverage閾値を現状baselineで有効化し、coverage付きcommandをCIへ追加する。
4. [x] DB integrationを独立CI jobにし、fresh reset、pgTAP、DB lintをrequired checkにする。
5. [x] 専用tenant・管理user fixtureを前後にcleanupするPlaywrightで、顧客購入から実Magic Link管理ログインと調理完了までのsmokeを追加する。
6. [x] 出典付きfixture contract testと、通常CIから分離した手動公式test mode workflowを追加する。実credentialによる初回疎通と定期実行の可否判断は残す。
7. P0モジュールへmutation testを導入し、四半期ごと、または金額・状態遷移変更時に実行する。

共有設定、CI、共通fixtureの変更は機能実装と分離し、並行作業中の未commit fileへ重ねません。
