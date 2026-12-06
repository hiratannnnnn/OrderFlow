import { describe, expect, it } from "vitest";
import {
  cartQuantity,
  CustomerApiError,
  earliestPhoneConsultationQuantity,
  isDeliveryQuoteExpired,
  readCustomerApiData,
  requiresPhoneConsultation,
  sanitizeCart,
} from "./customer-order-view";

describe("customer order view helpers", () => {
  it("keeps only available products and safe quantities", () => {
    expect(
      sanitizeCart(
        { available: 2, removed: 1, zero: 0, huge: 1001 },
        new Set(["available", "zero", "huge"]),
      ),
    ).toEqual({ available: 2 });
  });

  it("totals quantities", () => {
    expect(cartQuantity({ a: 2, b: 3 })).toBe(5);
  });

  it("detects expired and invalid delivery quotes", () => {
    const now = new Date("2026-08-29T03:00:00.000Z");

    expect(isDeliveryQuoteExpired("2026-08-29T03:00:01.000Z", now)).toBe(false);
    expect(isDeliveryQuoteExpired("2026-08-29T03:00:00.000Z", now)).toBe(true);
    expect(isDeliveryQuoteExpired("not-a-date", now)).toBe(true);
  });

  it("derives early and definitive phone-consultation guidance from store rules", () => {
    const rules = [
      {
        leadTimeMaxMinutes: 1440,
        leadTimeMinMinutes: 60,
        maxTotalQuantity: 30,
      },
      {
        leadTimeMaxMinutes: 2880,
        leadTimeMinMinutes: 1440,
        maxTotalQuantity: 80,
      },
      {
        leadTimeMaxMinutes: null,
        leadTimeMinMinutes: 2880,
        maxTotalQuantity: null,
      },
    ];
    const now = new Date("2026-09-01T00:00:00.000Z");

    expect(earliestPhoneConsultationQuantity(rules)).toBe(31);
    expect(
      requiresPhoneConsultation({
        now,
        requestedDeliveryAt: new Date("2026-09-01T02:00:00.000Z"),
        rules,
        totalQuantity: 31,
      }),
    ).toBe(true);
    expect(
      requiresPhoneConsultation({
        now,
        requestedDeliveryAt: new Date("2026-09-02T02:00:00.000Z"),
        rules,
        totalQuantity: 31,
      }),
    ).toBe(false);
    expect(
      requiresPhoneConsultation({
        now,
        requestedDeliveryAt: new Date("2026-09-03T02:00:00.000Z"),
        rules,
        totalQuantity: 1_000,
      }),
    ).toBe(false);
  });

  it("reads data and preserves public API errors", async () => {
    await expect(
      readCustomerApiData<{ ok: boolean }>(
        Response.json({ data: { ok: true } }),
      ),
    ).resolves.toEqual({ ok: true });
    await expect(
      readCustomerApiData(
        Response.json(
          { error: { message: "配送できません。" } },
          { status: 422 },
        ),
      ),
    ).rejects.toEqual(new CustomerApiError("配送できません。", 422));
  });
});
