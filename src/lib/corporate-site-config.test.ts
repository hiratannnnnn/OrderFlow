import { describe, expect, it } from "vitest";
import { getCorporateSiteConfig } from "./corporate-site-config";

describe("getCorporateSiteConfig", () => {
  it("normalizes configured public contact details", () => {
    expect(
      getCorporateSiteConfig({
        ORDERFLOW_PUBLIC_PHONE: "072-123-4567",
        ORDERFLOW_PUBLIC_PHONE_HOURS: "平日 10:00〜17:00",
        ORDERFLOW_PUBLIC_STORE_SLUG: "fujiidera",
      }),
    ).toEqual({
      onlineOrderingAvailable: true,
      phoneDisplay: "072-123-4567",
      phoneHref: "tel:0721234567",
      phoneHours: "平日 10:00〜17:00",
      storeSlug: "fujiidera",
    });
  });

  it("does not publish invalid contact values", () => {
    expect(
      getCorporateSiteConfig({
        ORDERFLOW_PUBLIC_PHONE: "電話番号未定",
        ORDERFLOW_PUBLIC_STORE_SLUG: "../admin",
      }),
    ).toEqual({
      onlineOrderingAvailable: false,
      phoneDisplay: null,
      phoneHref: null,
      phoneHours: "受付時間は準備中です",
      storeSlug: "orderflow",
    });
  });

  it.each(["ab", "a".repeat(64)])(
    "does not publish a store slug outside the DB length boundary: %s",
    (storeSlug) => {
      expect(
        getCorporateSiteConfig({ ORDERFLOW_PUBLIC_STORE_SLUG: storeSlug }),
      ).toMatchObject({
        onlineOrderingAvailable: false,
        storeSlug: "orderflow",
      });
    },
  );

  it("keeps the existing customer E2E store available in test mode", () => {
    expect(
      getCorporateSiteConfig({ ORDERFLOW_CUSTOMER_TEST_MODE: "1" }).storeSlug,
    ).toBe("e2e-customer-store");
  });

  it("never enables the E2E store in production", () => {
    expect(
      getCorporateSiteConfig({
        ORDERFLOW_CUSTOMER_TEST_MODE: "1",
        NODE_ENV: "production",
      }),
    ).toMatchObject({
      onlineOrderingAvailable: false,
      storeSlug: "orderflow",
    });
  });
});
