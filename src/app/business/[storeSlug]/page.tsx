import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCorporateSiteConfig } from "@/lib/corporate-site-config";
import {
  corporateSiteStyles as styles,
  PhoneConsultation,
  PublicSiteFrame,
} from "../../corporate-site";

export const metadata: Metadata = {
  title: "法人・大口注文のご案内 | OrderFlow",
  description:
    "法人・大口注文の相談から内容確認、事前決済、お届けまでの流れをご案内します。",
};

export default async function BusinessOrderPage({
  params,
}: {
  params: Promise<{ storeSlug: string }>;
}) {
  const { storeSlug } = await params;
  const config = getCorporateSiteConfig(process.env);
  if (storeSlug !== config.storeSlug) notFound();
  const customerTestMode =
    process.env.NODE_ENV !== "production" &&
    process.env.ORDERFLOW_CUSTOMER_TEST_MODE === "1";

  return (
    <PublicSiteFrame
      currentPage="business"
      onlineOrderingAvailable={config.onlineOrderingAvailable}
      showAdminLink={customerTestMode}
      storeSlug={storeSlug}
    >
      <main className={styles.page} id="main-content">
        <section className={styles.businessHero}>
          <p className={styles.eyebrow}>BUSINESS ORDER</p>
          <h1>法人・大口注文のご案内</h1>
          <p className={styles.businessLead}>
            お電話でご希望を伺い、店舗からお送りする注文内容を確認してからお支払いいただく流れです。
          </p>
          <PhoneConsultation config={config} />
        </section>

        <section className={styles.section} aria-labelledby="prepare-title">
          <header className={styles.sectionHeader}>
            <p className={styles.eyebrow}>BEFORE CALLING</p>
            <h2 id="prepare-title">ご相談時に伺うこと</h2>
            <p>
              すべて決まっていなくても問題ありません。分かる範囲をご用意いただくと、ご案内がスムーズです。
            </p>
          </header>
          <ul className={styles.checkList}>
            <li>ご希望の商品と、おおよその数量</li>
            <li>お届けを希望する日時</li>
            <li>お届け先の住所と、受け渡し方法</li>
            <li>会社名、ご担当者名、連絡先メールアドレス・電話番号</li>
          </ul>
          <p className={styles.notice}>
            対応可否、商品、価格、送料、納期は、ご相談内容を確認したうえで個別にご案内します。
          </p>
        </section>

        <section className={styles.softSection} aria-labelledby="detail-title">
          <header className={styles.sectionHeader}>
            <p className={styles.eyebrow}>HOW IT WORKS</p>
            <h2 id="detail-title">安心して確認できる注文手順</h2>
          </header>
          <div className={styles.detailsGrid}>
            <article className={styles.detailCard}>
              <h3>1. 店舗が注文内容を作成</h3>
              <p>
                電話で合意した商品、数量、金額、お届け日時を店舗スタッフが注文内容としてまとめます。
              </p>
            </article>
            <article className={styles.detailCard}>
              <h3>2. メールで内容を確認</h3>
              <p>
                ご担当者宛ての安全なリンクから、商品、金額、配送先などをご確認いただきます。
              </p>
            </article>
            <article className={styles.detailCard}>
              <h3>3. 原則として事前決済</h3>
              <p>
                内容に問題がなければオンラインで決済します。修正が必要な場合は、決済前に店舗へご連絡ください。
              </p>
            </article>
          </div>
        </section>

        <section className={styles.consultation}>
          <div>
            <p className={styles.eyebrow}>CONTACT</p>
            <h2>法人・大口注文をご相談ください。</h2>
            <p>
              個人のお客様は、通常の商品一覧からそのままご注文いただけます。
            </p>
            {config.onlineOrderingAvailable ? (
              <Link
                className={styles.secondaryButton}
                href={`/order/${storeSlug}`}
              >
                個人向けの商品一覧を見る
              </Link>
            ) : null}
          </div>
          <PhoneConsultation compact config={config} />
        </section>
      </main>
    </PublicSiteFrame>
  );
}
