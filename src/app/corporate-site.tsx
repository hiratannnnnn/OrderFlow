import Link from "next/link";
import type { ReactNode } from "react";
import type { CorporateSiteConfig } from "@/lib/corporate-site-config";
import styles from "./corporate-site.module.css";

export function CorporateHeader({
  currentPage,
  onlineOrderingAvailable,
  storeSlug,
}: {
  currentPage: "business" | "home";
  onlineOrderingAvailable: boolean;
  storeSlug: string;
}) {
  return (
    <header className={styles.header}>
      <Link
        aria-current={currentPage === "home" ? "page" : undefined}
        className={styles.brand}
        href="/"
      >
        <span className={styles.brandMark} aria-hidden="true">
          O
        </span>
        <span>
          <strong>OrderFlow</strong>
          <small>Demo Store</small>
        </span>
      </Link>
      <nav aria-label="メインナビゲーション" className={styles.navigation}>
        <Link
          aria-current={currentPage === "business" ? "page" : undefined}
          href={`/business/${storeSlug}`}
        >
          法人・大口注文
        </Link>
        {onlineOrderingAvailable ? (
          <Link href={`/order/${storeSlug}`}>個人のお客様</Link>
        ) : null}
      </nav>
    </header>
  );
}

export function PhoneConsultation({
  config,
  compact = false,
}: {
  config: CorporateSiteConfig;
  compact?: boolean;
}) {
  return (
    <div className={compact ? styles.phoneCompact : styles.phonePanel}>
      {config.phoneHref === null || config.phoneDisplay === null ? (
        <>
          <span className={styles.phoneUnavailable}>電話受付は準備中です</span>
          <small>電話番号と受付時間が決まり次第、こちらでご案内します。</small>
        </>
      ) : (
        <>
          <a className={styles.primaryButton} href={config.phoneHref}>
            法人・大口注文を電話で相談する
          </a>
          <span className={styles.phoneNumber}>{config.phoneDisplay}</span>
          <small>{config.phoneHours}</small>
        </>
      )}
    </div>
  );
}

export function CorporateFooter({
  currentPage,
  onlineOrderingAvailable,
  showAdminLink,
  storeSlug,
}: {
  currentPage: "business" | "home";
  onlineOrderingAvailable: boolean;
  showAdminLink: boolean;
  storeSlug: string;
}) {
  return (
    <footer className={styles.footer}>
      <div>
        <strong>OrderFlow</strong>
        <p>まとまったご注文も、いつものご注文も。</p>
      </div>
      <div className={styles.footerLinks}>
        <Link
          aria-current={currentPage === "business" ? "page" : undefined}
          href={`/business/${storeSlug}`}
        >
          法人・大口注文
        </Link>
        {onlineOrderingAvailable ? (
          <Link href={`/order/${storeSlug}`}>個人のお客様</Link>
        ) : null}
        {showAdminLink ? <Link href="/admin/login">店舗管理</Link> : null}
      </div>
    </footer>
  );
}

export function PublicSiteFrame({
  children,
  currentPage,
  onlineOrderingAvailable,
  showAdminLink = false,
  storeSlug,
}: {
  children: ReactNode;
  currentPage: "business" | "home";
  onlineOrderingAvailable: boolean;
  showAdminLink?: boolean;
  storeSlug: string;
}) {
  return (
    <div className={styles.site}>
      <a className={styles.skipLink} href="#main-content">
        本文へ移動
      </a>
      <CorporateHeader
        currentPage={currentPage}
        onlineOrderingAvailable={onlineOrderingAvailable}
        storeSlug={storeSlug}
      />
      {children}
      <CorporateFooter
        currentPage={currentPage}
        onlineOrderingAvailable={onlineOrderingAvailable}
        showAdminLink={showAdminLink}
        storeSlug={storeSlug}
      />
    </div>
  );
}

export { styles as corporateSiteStyles };
