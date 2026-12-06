import type { Metadata } from "next";
import Link from "next/link";
import { getCorporateSiteConfig } from "@/lib/corporate-site-config";
import {
  corporateSiteStyles as styles,
  PhoneConsultation,
  PublicSiteFrame,
} from "./corporate-site";

export const metadata: Metadata = {
  title: "OrderFlow | 法人・大口注文",
  description:
    "会議、イベント、差し入れなどの法人・大口注文をご相談いただけます。",
};

export default function HomePage() {
  const customerTestMode =
    process.env.NODE_ENV !== "production" &&
    process.env.ORDERFLOW_CUSTOMER_TEST_MODE === "1";
  const config = getCorporateSiteConfig(process.env);

  return (
    <PublicSiteFrame
      currentPage="home"
      onlineOrderingAvailable={config.onlineOrderingAvailable}
      showAdminLink={customerTestMode}
      storeSlug={config.storeSlug}
    >
      <main className={styles.page} id="main-content">
        <section className={styles.hero}>
          <div className={styles.heroContent}>
            <p className={styles.eyebrow}>FOR BUSINESS &amp; EVENTS</p>
            <h1>
              まとまったご注文に、
              <br />
              おいしい安心を。
            </h1>
            <p className={styles.heroLead}>
              会議やイベント、差し入れなどの法人・大口注文を承ります。
              ご希望の商品や数量、お届け日時を伺いながら、店舗スタッフが一緒に内容を整えます。
            </p>
            <PhoneConsultation config={config} />
            <div className={styles.heroActions}>
              <Link
                className={styles.secondaryButton}
                href={`/business/${config.storeSlug}`}
              >
                ご注文の流れを見る
              </Link>
              {config.onlineOrderingAvailable ? (
                <Link
                  className={styles.secondaryButton}
                  href={`/order/${config.storeSlug}`}
                >
                  個人のお客様はこちら
                </Link>
              ) : null}
            </div>
          </div>
        </section>

        <section className={styles.section} aria-labelledby="use-cases-title">
          <header className={styles.sectionHeader}>
            <p className={styles.eyebrow}>SCENES</p>
            <h2 id="use-cases-title">さまざまな場面に合わせて</h2>
            <p>
              商品や数量、配送について、まずはご希望をお聞かせください。
              正式な条件と金額は相談後の注文内容でご確認いただけます。
            </p>
          </header>
          <ul className={styles.useCases}>
            <li>
              <span className={styles.useCaseIcon} aria-hidden="true">
                01
              </span>
              <h3>会議・研修</h3>
              <p>参加人数や休憩時間に合わせた、配りやすい商品のご相談に。</p>
            </li>
            <li>
              <span className={styles.useCaseIcon} aria-hidden="true">
                02
              </span>
              <h3>イベント・催事</h3>
              <p>開催日時や会場へのお届けを含めた、まとまったご注文に。</p>
            </li>
            <li>
              <span className={styles.useCaseIcon} aria-hidden="true">
                03
              </span>
              <h3>ご挨拶・差し入れ</h3>
              <p>取引先や社内への贈りものなど、用途に合わせたご相談に。</p>
            </li>
          </ul>
        </section>

        <section className={styles.softSection} aria-labelledby="flow-title">
          <header className={styles.sectionHeader}>
            <p className={styles.eyebrow}>ORDER FLOW</p>
            <h2 id="flow-title">ご相談からお届けまで</h2>
          </header>
          <ol className={styles.steps}>
            <li>
              <strong>電話で相談</strong>
              <span>商品、数量、ご希望日時、配送先をお伺いします。</span>
            </li>
            <li>
              <strong>内容を確認</strong>
              <span>店舗が作成した注文内容をメールから確認します。</span>
            </li>
            <li>
              <strong>事前決済</strong>
              <span>
                原則として、内容確認後にオンラインでお支払いいただきます。
              </span>
            </li>
            <li>
              <strong>ご指定先へお届け</strong>
              <span>ご希望日時に合わせて準備し、配送を手配します。</span>
            </li>
          </ol>
        </section>

        <section className={styles.consultation}>
          <div>
            <p className={styles.eyebrow}>LET&apos;S TALK</p>
            <h2>まずは、ご希望をお聞かせください。</h2>
            <p>
              まだ商品や数量が決まっていなくても構いません。
              ご利用場面とご希望日時からご相談いただけます。
            </p>
          </div>
          <PhoneConsultation compact config={config} />
        </section>

        {customerTestMode ? (
          <section
            aria-labelledby="development-menu-heading"
            className={styles.development}
          >
            <p className={styles.eyebrow}>DEVELOPMENT</p>
            <h2 id="development-menu-heading">開発メニュー</h2>
            <p>
              管理者メール: <strong>e2e-admin@example.invalid</strong>
            </p>
            <div className={styles.developmentActions}>
              <Link href={`/order/${config.storeSlug}`}>顧客注文を開く</Link>
              <Link href="/admin/login">管理者ログインを開く</Link>
              <a href="http://127.0.0.1:54324" rel="noreferrer" target="_blank">
                開発メール受信箱を開く
              </a>
            </div>
          </section>
        ) : null}
      </main>
    </PublicSiteFrame>
  );
}
