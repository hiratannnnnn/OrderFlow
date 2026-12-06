import Stripe from "stripe";
import { afterEach, describe, expect, it } from "vitest";
import { StripePaymentCheckoutProvider } from "@/server/integrations/stripe/stripe-checkout-provider";

const secretKey = requireTestSecret("STRIPE_SECRET_KEY");
if (!secretKey.startsWith("sk_test_")) {
  throw new Error("STRIPE_SECRET_KEY must be a Stripe test-mode key");
}
const stripe = new Stripe(secretKey, {
  maxNetworkRetries: 0,
  timeout: 10_000,
});
let createdSessionId: string | undefined;

afterEach(async () => {
  if (createdSessionId === undefined) return;
  const sessionId = createdSessionId;
  createdSessionId = undefined;
  await stripe.checkout.sessions.expire(sessionId);
});

describe("Stripe official test-mode contract", () => {
  it("creates and cleans up one synthetic Checkout Session", async () => {
    const runId = crypto.randomUUID();
    const provider = new StripePaymentCheckoutProvider(
      "https://example.invalid",
      {
        create: async (params, options) => {
          const session = await stripe.checkout.sessions.create(
            params,
            options,
          );
          createdSessionId = session.id;
          return session;
        },
      },
    );

    const result = await provider.createCheckout({
      amount: 100,
      currency: "JPY",
      customerEmail: "provider-contract@example.invalid",
      idempotencyKey: `provider_contract:${runId}`,
      orderId: runId,
      paymentId: crypto.randomUUID(),
      publicReference: `provider-contract-${runId}`,
    });
    expect(result.providerCheckoutId).toMatch(/^cs_test_/);
    expect(new URL(result.redirectUrl).hostname).toBe("checkout.stripe.com");
  });
});

function requireTestSecret(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === "") {
    throw new Error(
      `${name} is required; official provider smoke was not executed`,
    );
  }
  return value;
}
