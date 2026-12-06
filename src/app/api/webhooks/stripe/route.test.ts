import { describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors/app-error";
import type { VerifiedStripeWebhookEvent } from "@/server/integrations/stripe/stripe-webhook";
import { createStripeWebhookPostHandler } from "./stripe-webhook-post-handler";

const checkoutEvent = {
  amount: 2_850,
  currency: "JPY",
  eventId: "evt_webhook_1",
  eventType: "checkout.session.completed",
  kind: "checkout",
  occurredAt: new Date("2026-08-28T00:00:00.000Z"),
  orderId: "45000000-0000-4000-8000-000000000001",
  outcome: "paid",
  payloadHash: "h".repeat(43),
  paymentId: "46000000-0000-4000-8000-000000000001",
  paymentStatus: "paid",
  providerCheckoutId: "cs_test_webhook_session_1",
  providerPaymentId: "pi_webhook_payment_1",
} satisfies Extract<VerifiedStripeWebhookEvent, { kind: "checkout" }>;

describe("Stripe webhook route", () => {
  it("preserves the raw body through verification and acknowledges processing", async () => {
    const rawBody = '{ "signed": true }';
    const verify = vi.fn().mockReturnValue(checkoutEvent);
    const process = vi.fn().mockResolvedValue({
      decision: "processed",
      orderStatus: "confirmed",
      paymentStatus: "paid",
    });
    const handler = createStripeWebhookPostHandler(() => ({ process, verify }));

    const response = await handler(
      new Request("https://orders.example.test/api/webhooks/stripe", {
        body: rawBody,
        headers: {
          "content-type": "application/json",
          "stripe-signature": "t=123,v1=signed",
          "x-request-id": "request-webhook-001",
        },
        method: "POST",
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-request-id")).toBe("request-webhook-001");
    expect(response.headers.get("set-cookie")).toBeNull();
    await expect(response.json()).resolves.toEqual({
      decision: "processed",
      received: true,
    });
    expect(new TextDecoder().decode(verify.mock.calls[0]?.[0])).toBe(rawBody);
    expect(process).toHaveBeenCalledWith(checkoutEvent, "request-webhook-001");
  });

  it("acknowledges an unsupported but verified event without using the database", async () => {
    const process = vi.fn();
    const handler = createStripeWebhookPostHandler(() => ({
      process,
      verify: vi.fn().mockReturnValue({
        eventId: "evt_ignored",
        eventType: "customer.created",
        kind: "ignored",
        occurredAt: new Date(),
        payloadHash: "h".repeat(43),
      }),
    }));

    const response = await handler(
      new Request("https://orders.example.test/api/webhooks/stripe", {
        body: "{}",
        headers: { "content-type": "application/json" },
        method: "POST",
      }),
    );

    expect(response.status).toBe(200);
    expect(process).not.toHaveBeenCalled();
    await expect(response.json()).resolves.toMatchObject({
      decision: "ignored",
    });
  });

  it("returns a generic client error for an invalid signature", async () => {
    const process = vi.fn();
    const handler = createStripeWebhookPostHandler(() => ({
      process,
      verify: vi.fn().mockImplementation(() => {
        throw new AppError({
          code: "STRIPE_WEBHOOK_SIGNATURE_INVALID",
          message: "Webhook署名が正しくありません。",
          status: 400,
        });
      }),
    }));

    const response = await handler(
      new Request("https://orders.example.test/api/webhooks/stripe", {
        body: "{}",
        headers: {
          "content-type": "application/json",
          "stripe-signature": "invalid-secret-detail",
        },
        method: "POST",
      }),
    );

    expect(response.status).toBe(400);
    expect(JSON.stringify(await response.json())).not.toContain(
      "invalid-secret-detail",
    );
    expect(process).not.toHaveBeenCalled();
  });

  it("rejects an oversized body before resolving webhook dependencies", async () => {
    const resolveOptions = vi.fn();
    const handler = createStripeWebhookPostHandler(resolveOptions);
    const response = await handler(
      new Request("https://orders.example.test/api/webhooks/stripe", {
        headers: {
          "content-length": String(256 * 1_024 + 1),
          "content-type": "application/json",
        },
        method: "POST",
      }),
    );

    expect(response.status).toBe(413);
    expect(resolveOptions).not.toHaveBeenCalled();
  });

  it("rejects a non-JSON content type before reading the body", async () => {
    const resolveOptions = vi.fn();
    const handler = createStripeWebhookPostHandler(resolveOptions);
    const response = await handler(
      new Request("https://orders.example.test/api/webhooks/stripe", {
        body: "signed-body",
        headers: { "content-type": "text/plain" },
        method: "POST",
      }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "STRIPE_WEBHOOK_REQUEST_INVALID" },
    });
    expect(resolveOptions).not.toHaveBeenCalled();
  });

  it("measures the actual body when Content-Length is absent", async () => {
    const resolveOptions = vi.fn();
    const handler = createStripeWebhookPostHandler(resolveOptions);
    const response = await handler(
      new Request("https://orders.example.test/api/webhooks/stripe", {
        body: "x".repeat(256 * 1_024 + 1),
        headers: { "content-type": "application/json" },
        method: "POST",
      }),
    );

    expect(response.status).toBe(413);
    expect(resolveOptions).not.toHaveBeenCalled();
  });
});
