import { describe, expect, it } from "vitest";
import type { AppError } from "@/lib/errors/app-error";
import {
  createPaymentCheckoutProvider,
  isFakePaymentEnabled,
} from "./payment-checkout-provider";

describe("payment checkout provider", () => {
  it("creates an idempotent local redirect without exposing order data", async () => {
    const provider = createPaymentCheckoutProvider(
      { NODE_ENV: "test", PAYMENT_CHECKOUT_PROVIDER: "fake" },
      { appOrigin: "http://localhost:3000" },
    );

    const checkout = await provider.createCheckout({
      amount: 2_000,
      currency: "JPY",
      customerEmail: "customer@example.invalid",
      idempotencyKey: "checkout_session:payment-1",
      orderId: "order-1",
      paymentId: "payment-1",
      publicReference: "ord_public_1",
    });

    expect(provider.providerName).toBe("fake_payment");
    expect(checkout.providerCheckoutId).toMatch(/^cs_fake_[0-9a-f]{32}$/);
    expect(checkout.redirectUrl).toBe(
      `http://localhost:3000/orders/ord_public_1/fake-payment?session_id=${checkout.providerCheckoutId}`,
    );
    expect(checkout.redirectUrl).not.toContain("customer@example.invalid");

    await expect(
      provider.createCheckout({
        amount: 2_000,
        currency: "JPY",
        customerEmail: "customer@example.invalid",
        idempotencyKey: "checkout_session:payment-1",
        orderId: "order-1",
        paymentId: "payment-1",
        publicReference: "ord_public_1",
      }),
    ).resolves.toEqual(checkout);
  });

  it("refuses the Fake provider in production", () => {
    expect(() =>
      createPaymentCheckoutProvider(
        { NODE_ENV: "production", PAYMENT_CHECKOUT_PROVIDER: "fake" },
        { appOrigin: "https://example.test" },
      ),
    ).toThrowError(
      expect.objectContaining({
        code: "FAKE_PAYMENT_PROVIDER_FORBIDDEN",
        status: 503,
      }) as AppError,
    );
  });

  it("creates the Stripe provider when the server credential is configured", () => {
    const provider = createPaymentCheckoutProvider(
      {
        NODE_ENV: "production",
        STRIPE_SECRET_KEY: "sk_test_checkout_factory",
      },
      { appOrigin: "https://example.test" },
    );

    expect(provider.providerName).toBe("stripe");
  });

  it("fails closed when Stripe is selected without its server credential", () => {
    expect(() =>
      createPaymentCheckoutProvider(
        { NODE_ENV: "production" },
        { appOrigin: "https://example.test" },
      ),
    ).toThrowError(
      expect.objectContaining({
        code: "PAYMENT_PROVIDER_NOT_CONFIGURED",
        details: { keys: ["STRIPE_SECRET_KEY"] },
        status: 503,
      }) as AppError,
    );
  });

  it("enables the Fake completion UI only outside production in Fake mode", () => {
    expect(isFakePaymentEnabled({ NODE_ENV: "test" })).toBe(true);
    expect(
      isFakePaymentEnabled({
        NODE_ENV: "development",
        PAYMENT_CHECKOUT_PROVIDER: "stripe",
      }),
    ).toBe(false);
    expect(
      isFakePaymentEnabled({
        NODE_ENV: "production",
        PAYMENT_CHECKOUT_PROVIDER: "fake",
      }),
    ).toBe(false);
  });
});
