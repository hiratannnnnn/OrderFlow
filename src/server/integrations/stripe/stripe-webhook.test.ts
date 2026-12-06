import Stripe from "stripe";
import { describe, expect, it } from "vitest";
import type { AppError } from "@/lib/errors/app-error";
import { StripeWebhookVerifier } from "./stripe-webhook";

const secret = "whsec_webhook_test_secret";
const orderId = "45000000-0000-4000-8000-000000000001";
const paymentId = "46000000-0000-4000-8000-000000000001";

function payload(type = "checkout.session.completed"): string {
  return JSON.stringify({
    created: 1_787_891_200,
    data: {
      object: {
        amount_total: 2_850,
        client_reference_id: orderId,
        currency: "jpy",
        id: "cs_test_webhook_session_1",
        metadata: { order_id: orderId, payment_id: paymentId },
        object: "checkout.session",
        payment_intent: "pi_webhook_payment_1",
        payment_status: "paid",
      },
    },
    id: "evt_webhook_1",
    object: "event",
    type,
  });
}

function payloadWithSession(
  type: string,
  changes: Record<string, unknown>,
): string {
  const event = JSON.parse(payload(type)) as {
    data: { object: Record<string, unknown> };
  };
  Object.assign(event.data.object, changes);
  return JSON.stringify(event);
}

function signedHeaders(rawBody: string): Headers {
  return new Headers({
    "stripe-signature": Stripe.webhooks.generateTestHeaderString({
      payload: rawBody,
      secret,
      timestamp: Math.floor(Date.now() / 1_000),
    }),
  });
}

describe("StripeWebhookVerifier", () => {
  it("verifies the exact raw body and maps a paid Checkout Session", () => {
    const rawBody = payload();
    const verifier = new StripeWebhookVerifier(secret);

    expect(
      verifier.verify(
        new TextEncoder().encode(rawBody),
        signedHeaders(rawBody),
      ),
    ).toMatchObject({
      amount: 2_850,
      currency: "JPY",
      eventId: "evt_webhook_1",
      eventType: "checkout.session.completed",
      kind: "checkout",
      orderId,
      outcome: "paid",
      paymentId,
      paymentStatus: "paid",
      providerCheckoutId: "cs_test_webhook_session_1",
      providerPaymentId: "pi_webhook_payment_1",
    });
  });

  it("rejects a changed body and never exposes signature details", () => {
    const rawBody = payload();
    const verifier = new StripeWebhookVerifier(secret);

    expect(() =>
      verifier.verify(
        new TextEncoder().encode(`${rawBody} `),
        signedHeaders(rawBody),
      ),
    ).toThrowError(
      expect.objectContaining({
        code: "STRIPE_WEBHOOK_SIGNATURE_INVALID",
        message: expect.not.stringContaining(secret),
        status: 400,
      }) as AppError,
    );
  });

  it("requires the Stripe-Signature header", () => {
    const verifier = new StripeWebhookVerifier(secret);

    expect(() =>
      verifier.verify(new TextEncoder().encode(payload()), new Headers()),
    ).toThrowError(
      expect.objectContaining({
        code: "STRIPE_WEBHOOK_SIGNATURE_INVALID",
        status: 400,
      }) as AppError,
    );
  });

  it("acknowledges a signed event type that is not subscribed", () => {
    const rawBody = payload("customer.created");
    const verifier = new StripeWebhookVerifier(secret);

    expect(
      verifier.verify(
        new TextEncoder().encode(rawBody),
        signedHeaders(rawBody),
      ),
    ).toMatchObject({
      eventId: "evt_webhook_1",
      eventType: "customer.created",
      kind: "ignored",
    });
  });

  it("requires matching internal order metadata", () => {
    const rawBody = payload().replace(
      orderId,
      "47000000-0000-4000-8000-000000000001",
    );
    const verifier = new StripeWebhookVerifier(secret);

    expect(() =>
      verifier.verify(
        new TextEncoder().encode(rawBody),
        signedHeaders(rawBody),
      ),
    ).toThrowError(
      expect.objectContaining({
        code: "STRIPE_WEBHOOK_EVENT_INVALID",
        status: 400,
      }) as AppError,
    );
  });

  it.each([
    ["checkout.session.completed", "unpaid", "ignored"],
    ["checkout.session.async_payment_succeeded", "paid", "paid"],
    ["checkout.session.async_payment_failed", "unpaid", "failed"],
    ["checkout.session.expired", "unpaid", "failed"],
  ])("maps %s with %s to %s", (eventType, paymentStatus, expectedOutcome) => {
    const rawBody = payloadWithSession(eventType, {
      payment_status: paymentStatus,
    });
    const verifier = new StripeWebhookVerifier(secret);

    expect(
      verifier.verify(
        new TextEncoder().encode(rawBody),
        signedHeaders(rawBody),
      ),
    ).toMatchObject({ outcome: expectedOutcome });
  });

  it("rejects an asynchronous success that is not paid", () => {
    const rawBody = payloadWithSession(
      "checkout.session.async_payment_succeeded",
      { payment_status: "unpaid" },
    );
    const verifier = new StripeWebhookVerifier(secret);

    expect(() =>
      verifier.verify(
        new TextEncoder().encode(rawBody),
        signedHeaders(rawBody),
      ),
    ).toThrowError(
      expect.objectContaining({
        code: "STRIPE_WEBHOOK_EVENT_INVALID",
        status: 400,
      }) as AppError,
    );
  });

  it.each([
    [{ id: "pi_expanded_payment" }, "pi_expanded_payment"],
    [null, null],
  ])("normalizes PaymentIntent references", (paymentIntent, expected) => {
    const rawBody = payloadWithSession("checkout.session.completed", {
      payment_intent: paymentIntent,
    });
    const verifier = new StripeWebhookVerifier(secret);

    expect(
      verifier.verify(
        new TextEncoder().encode(rawBody),
        signedHeaders(rawBody),
      ),
    ).toMatchObject({ providerPaymentId: expected });
  });
});
