import { describe, expect, it, vi } from "vitest";
import type { AppError } from "@/lib/errors/app-error";
import {
  type StripeCheckoutGateway,
  StripePaymentCheckoutProvider,
} from "./stripe-checkout-provider";
import { parseStripeCheckoutEnv, parseStripeWebhookEnv } from "./stripe-env";

const input = {
  amount: 2_850,
  currency: "JPY",
  customerEmail: "customer@example.invalid",
  idempotencyKey: "checkout_session:payment-1",
  orderId: "order-1",
  paymentId: "payment-1",
  publicReference: "ord_public_1",
};

describe("StripePaymentCheckoutProvider", () => {
  it("creates a hosted payment Session from trusted totals and internal metadata", async () => {
    const create = vi.fn().mockResolvedValue({
      id: "cs_test_session_1",
      url: "https://checkout.stripe.com/c/pay/cs_test_session_1",
    });
    const provider = new StripePaymentCheckoutProvider(
      "https://orders.example.test",
      { create } as StripeCheckoutGateway,
    );

    await expect(provider.createCheckout(input)).resolves.toEqual({
      providerCheckoutId: "cs_test_session_1",
      redirectUrl: "https://checkout.stripe.com/c/pay/cs_test_session_1",
    });
    expect(provider.providerName).toBe("stripe");
    expect(create).toHaveBeenCalledWith(
      {
        cancel_url:
          "https://orders.example.test/orders/ord_public_1?payment=cancelled",
        client_reference_id: "order-1",
        customer_email: "customer@example.invalid",
        line_items: [
          {
            price_data: {
              currency: "jpy",
              product_data: { name: "OrderFlow order" },
              unit_amount: 2_850,
            },
            quantity: 1,
          },
        ],
        metadata: { order_id: "order-1", payment_id: "payment-1" },
        mode: "payment",
        payment_intent_data: {
          metadata: { order_id: "order-1", payment_id: "payment-1" },
        },
        success_url:
          "https://orders.example.test/orders/ord_public_1?payment=complete&session_id={CHECKOUT_SESSION_ID}",
      },
      { idempotencyKey: "checkout_session:payment-1" },
    );

    const serializedRequest = JSON.stringify(create.mock.calls[0]);
    expect(serializedRequest).not.toContain("card_number");
    expect(serializedRequest).not.toContain("customer_phone");
  });

  it.each([
    [{ id: "invalid", url: "https://checkout.stripe.com/pay" }, "invalid ID"],
    [{ id: "cs_test_valid", url: null }, "missing redirect URL"],
    [
      { id: "cs_test_valid", url: "https://attacker.test/pay" },
      "untrusted redirect host",
    ],
    [
      { id: "cs_test_valid", url: "http://checkout.stripe.com/pay" },
      "non-HTTPS redirect",
    ],
  ])("rejects a provider response with %s", async (response, _reason) => {
    const provider = new StripePaymentCheckoutProvider(
      "https://orders.example.test",
      { create: vi.fn().mockResolvedValue(response) },
    );

    await expect(provider.createCheckout(input)).rejects.toMatchObject({
      code: "PAYMENT_PROVIDER_RESPONSE_INVALID",
      status: 503,
    } satisfies Partial<AppError>);
  });

  it("maps SDK failures without exposing provider or customer details", async () => {
    const cause = new Error(
      "sk_test_secret customer@example.invalid provider-private-code",
    );
    const provider = new StripePaymentCheckoutProvider(
      "https://orders.example.test",
      { create: vi.fn().mockRejectedValue(cause) },
    );

    await expect(provider.createCheckout(input)).rejects.toMatchObject({
      cause,
      code: "PAYMENT_PROVIDER_UNAVAILABLE",
      details: { operation: "create_checkout_session" },
      message: expect.not.stringContaining("customer@example.invalid"),
      status: 503,
    } satisfies Partial<AppError>);
  });

  it("reports only the missing credential name", () => {
    expect(() => parseStripeCheckoutEnv({})).toThrowError(
      expect.objectContaining({
        code: "PAYMENT_PROVIDER_NOT_CONFIGURED",
        details: { keys: ["STRIPE_SECRET_KEY"] },
      }) as AppError,
    );
  });

  it("validates the independent Stripe webhook signing secret", () => {
    expect(
      parseStripeWebhookEnv({
        STRIPE_WEBHOOK_SECRET: "whsec_test_signing_secret",
      }),
    ).toEqual({ STRIPE_WEBHOOK_SECRET: "whsec_test_signing_secret" });
    expect(() => parseStripeWebhookEnv({})).toThrowError(
      expect.objectContaining({
        code: "PAYMENT_PROVIDER_NOT_CONFIGURED",
        details: { keys: ["STRIPE_WEBHOOK_SECRET"] },
      }) as AppError,
    );
  });
});
