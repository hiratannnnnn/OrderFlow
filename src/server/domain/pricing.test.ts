import { describe, expect, it } from "vitest";
import { calculateOrderPricing } from "./pricing";

describe("calculateOrderPricing", () => {
  it("calculates tax included JPY amounts as integers", () => {
    expect(
      calculateOrderPricing({
        customerDeliveryFee: 1_000,
        items: [
          {
            productId: "cream-puff",
            productName: "Cream puff",
            quantity: 1,
            taxRateBasisPoints: 800,
            unitPrice: 500,
          },
        ],
      }),
    ).toEqual({
      customerDeliveryFee: 1_000,
      items: [
        {
          lineTotal: 500,
          productId: "cream-puff",
          productName: "Cream puff",
          quantity: 1,
          taxAmount: 37,
          taxRateBasisPoints: 800,
          unitPrice: 500,
        },
      ],
      subtotal: 500,
      taxTotal: 37,
      total: 1_500,
    });
  });

  it("rounds included tax per line to the nearest yen", () => {
    const result = calculateOrderPricing({
      customerDeliveryFee: 0,
      items: [
        {
          productId: "rounded",
          productName: "Rounded item",
          quantity: 1,
          taxRateBasisPoints: 1_000,
          unitPrice: 115,
        },
      ],
    });

    expect(result.items[0]?.taxAmount).toBe(10);
  });

  it("sums multiple immutable line snapshots", () => {
    const result = calculateOrderPricing({
      customerDeliveryFee: 900,
      items: [
        {
          options: [{ name: "cream", value: "vanilla" }],
          productId: "first",
          productName: "First",
          quantity: 2,
          taxRateBasisPoints: 800,
          unitPrice: 500,
        },
        {
          productId: "second",
          productName: "Second",
          quantity: 3,
          taxRateBasisPoints: 800,
          unitPrice: 200,
        },
      ],
    });

    expect(result).toMatchObject({
      customerDeliveryFee: 900,
      subtotal: 1_600,
      total: 2_500,
    });
    expect(result.items[0]?.options).toEqual([
      { name: "cream", value: "vanilla" },
    ]);
  });

  it("rejects non-integer and unsafe monetary inputs", () => {
    expect(() =>
      calculateOrderPricing({ customerDeliveryFee: -1, items: [] }),
    ).toThrow(TypeError);
    expect(() =>
      calculateOrderPricing({
        customerDeliveryFee: 0,
        items: [
          {
            productId: "invalid",
            productName: "Invalid",
            quantity: 0,
            taxRateBasisPoints: 800,
            unitPrice: 500,
          },
        ],
      }),
    ).toThrow(TypeError);
    expect(() =>
      calculateOrderPricing({
        customerDeliveryFee: 0,
        items: [
          {
            productId: "unsafe",
            productName: "Unsafe",
            quantity: Number.MAX_SAFE_INTEGER,
            taxRateBasisPoints: 800,
            unitPrice: 2,
          },
        ],
      }),
    ).toThrow(RangeError);
  });
});
