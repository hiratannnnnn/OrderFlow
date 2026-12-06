const STORE_SLUG_PATTERN = /^(?=.{3,63}$)[a-z0-9]+(?:-[a-z0-9]+)*$/;
const PHONE_PATTERN = /^\+?[0-9]{10,15}$/;

export type CorporateSiteConfig = Readonly<{
  onlineOrderingAvailable: boolean;
  phoneDisplay: string | null;
  phoneHref: string | null;
  phoneHours: string;
  storeSlug: string;
}>;

export function getCorporateSiteConfig(
  input: Readonly<Record<string, string | undefined>>,
): CorporateSiteConfig {
  const phoneDisplay = normalizeOptionalText(input.ORDERFLOW_PUBLIC_PHONE);
  const phoneHref =
    phoneDisplay === null ? null : normalizePhoneHref(phoneDisplay);
  const configuredStoreSlug = normalizeOptionalText(
    input.ORDERFLOW_PUBLIC_STORE_SLUG,
  );
  const hasConfiguredStore =
    configuredStoreSlug !== null &&
    STORE_SLUG_PATTERN.test(configuredStoreSlug);
  const customerTestMode =
    input.NODE_ENV !== "production" &&
    input.ORDERFLOW_CUSTOMER_TEST_MODE === "1";

  return {
    onlineOrderingAvailable: hasConfiguredStore || customerTestMode,
    phoneDisplay: phoneHref === null ? null : phoneDisplay,
    phoneHref,
    phoneHours:
      normalizeOptionalText(input.ORDERFLOW_PUBLIC_PHONE_HOURS) ??
      "受付時間は準備中です",
    storeSlug: hasConfiguredStore
      ? configuredStoreSlug
      : customerTestMode
        ? "e2e-customer-store"
        : "orderflow",
  };
}

function normalizeOptionalText(value: string | undefined): string | null {
  const normalized = value?.trim();
  return normalized ? normalized : null;
}

function normalizePhoneHref(value: string): string | null {
  const compact = value.replace(/[\s()-]/g, "");
  return PHONE_PATTERN.test(compact) ? `tel:${compact}` : null;
}
