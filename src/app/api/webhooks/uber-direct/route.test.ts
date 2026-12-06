import { describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors/app-error";
import type { VerifiedUberWebhookEvent } from "@/server/integrations/uber-direct/uber-webhook";
import { createUberWebhookPostHandler } from "./uber-webhook-post-handler";

const deliveryEvent = {
  eventId: "86000000-0000-4000-8000-000000000001",
  eventType: "dapi.status_changed",
  externalId: "85000000-0000-4000-8000-000000000001",
  isReturning: false,
  kind: "delivery_status",
  occurredAt: new Date("2026-09-02T00:00:00.000Z"),
  payloadHash: "h".repeat(43),
  providerDeliveryId: "uber-delivery-1",
  providerStatus: "EN_ROUTE_TO_PICKUP",
} satisfies Extract<VerifiedUberWebhookEvent, { kind: "delivery_status" }>;

describe("Uber webhook route", () => {
  it("preserves exact signed bytes and acknowledges only after durable receipt", async () => {
    const rawBody = '{ "signed": "\\u3042" }';
    const verify = vi.fn().mockReturnValue(deliveryEvent);
    const receive = vi.fn().mockResolvedValue({ decision: "received" });
    const handler = createUberWebhookPostHandler(() => ({ receive, verify }));

    const response = await handler(
      new Request("https://orders.example.test/api/webhooks/uber-direct", {
        body: rawBody,
        headers: {
          "content-type": "application/json; charset=utf-8",
          "x-request-id": "uber-request-001",
          "x-uber-signature": "signed",
        },
        method: "POST",
      }),
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-request-id")).toBe("uber-request-001");
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(new TextDecoder().decode(verify.mock.calls[0]?.[0])).toBe(rawBody);
    expect(receive).toHaveBeenCalledWith(deliveryEvent, "uber-request-001");
  });

  it("acknowledges an unknown signed event without touching delivery state", async () => {
    const receive = vi.fn();
    const handler = createUberWebhookPostHandler(() => ({
      receive,
      verify: vi.fn().mockReturnValue({
        eventId: "86000000-0000-4000-8000-000000000002",
        eventType: "dapi.some_future_event",
        kind: "ignored",
        occurredAt: new Date(),
        payloadHash: "i".repeat(43),
      }),
    }));

    const response = await handler(
      new Request("https://orders.example.test/api/webhooks/uber-direct", {
        body: "{}",
        headers: { "content-type": "application/json" },
        method: "POST",
      }),
    );

    expect(response.status).toBe(200);
    expect(receive).not.toHaveBeenCalled();
  });

  it("returns 500 so Uber retries when durable receipt fails", async () => {
    const handler = createUberWebhookPostHandler(() => ({
      receive: vi.fn().mockRejectedValue(
        new AppError({
          code: "UBER_WEBHOOK_PROCESSING_FAILED",
          message: "配送Webhookイベントを受信できませんでした。",
          status: 500,
        }),
      ),
      verify: vi.fn().mockReturnValue(deliveryEvent),
    }));

    const response = await handler(
      new Request("https://orders.example.test/api/webhooks/uber-direct", {
        body: "{}",
        headers: { "content-type": "application/json" },
        method: "POST",
      }),
    );

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "UBER_WEBHOOK_PROCESSING_FAILED" },
    });
  });

  it("does not expose signature material in a verification failure", async () => {
    const receive = vi.fn();
    const handler = createUberWebhookPostHandler(() => ({
      receive,
      verify: vi.fn().mockImplementation(() => {
        throw new AppError({
          code: "UBER_WEBHOOK_SIGNATURE_INVALID",
          message: "配送Webhook署名が正しくありません。",
          status: 400,
        });
      }),
    }));

    const response = await handler(
      new Request("https://orders.example.test/api/webhooks/uber-direct", {
        body: "{}",
        headers: {
          "content-type": "application/json",
          "x-uber-signature": "private-signature-material",
        },
        method: "POST",
      }),
    );

    expect(response.status).toBe(400);
    expect(JSON.stringify(await response.json())).not.toContain(
      "private-signature-material",
    );
    expect(receive).not.toHaveBeenCalled();
  });

  it("rejects declared oversized bodies before loading secrets or clients", async () => {
    const resolveOptions = vi.fn();
    const handler = createUberWebhookPostHandler(resolveOptions);
    const response = await handler(
      new Request("https://orders.example.test/api/webhooks/uber-direct", {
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

  it("rejects non-JSON bodies before verification", async () => {
    const resolveOptions = vi.fn();
    const handler = createUberWebhookPostHandler(resolveOptions);
    const response = await handler(
      new Request("https://orders.example.test/api/webhooks/uber-direct", {
        body: "signed-body",
        headers: { "content-type": "text/plain" },
        method: "POST",
      }),
    );

    expect(response.status).toBe(400);
    expect(resolveOptions).not.toHaveBeenCalled();
  });

  it("measures actual body bytes when Content-Length is missing", async () => {
    const resolveOptions = vi.fn();
    const handler = createUberWebhookPostHandler(resolveOptions);
    const response = await handler(
      new Request("https://orders.example.test/api/webhooks/uber-direct", {
        body: "x".repeat(256 * 1_024 + 1),
        headers: { "content-type": "application/json" },
        method: "POST",
      }),
    );

    expect(response.status).toBe(413);
    expect(resolveOptions).not.toHaveBeenCalled();
  });
});
