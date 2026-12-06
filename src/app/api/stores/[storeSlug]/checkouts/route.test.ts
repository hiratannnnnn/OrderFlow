import { describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors/app-error";
import { mapOrderRpcError } from "@/server/orders/order-rpc-error";
import { createCheckoutPostHandler } from "./checkout-post-handler";

const body = JSON.stringify({ order: "request" });
const context = { params: Promise.resolve({ storeSlug: "test-store" }) };

describe("checkout route", () => {
  it("returns only public checkout fields and stores the token in a scoped cookie", async () => {
    const start = vi.fn().mockResolvedValue({
      accessToken: {
        expiresAt: new Date("2026-09-02T00:00:00.000Z"),
        hash: "must-not-be-exposed",
        token: "secret-order-token",
      },
      orderReference: "ord_123456789012345678",
      redirectUrl: "https://checkout.example.test/session",
    });
    const handler = createCheckoutPostHandler(() => ({
      appOrigin: "https://orders.example.test",
      guard: { enforce: vi.fn().mockResolvedValue(undefined) },
      start,
    }));

    const response = await handler(
      new Request(
        "https://orders.example.test/api/stores/test-store/checkouts",
        {
          body,
          headers: {
            "content-type": "application/json",
            "idempotency-key": "checkout-request-001",
            "x-request-id": "request-001",
          },
          method: "POST",
        },
      ),
      context,
    );

    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-request-id")).toBe("request-001");
    expect(await response.json()).toEqual({
      data: {
        orderReference: "ord_123456789012345678",
        redirectUrl: "https://checkout.example.test/session",
      },
    });
    const cookie = response.headers.get("set-cookie");
    expect(cookie).toContain(
      "orderflow_order_ord_123456789012345678=secret-order-token",
    );
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Secure");
    expect(cookie).toContain("SameSite=lax");
    expect(cookie).toContain("Path=/api/orders/ord_123456789012345678");
    expect(cookie).not.toContain("must-not-be-exposed");
    expect(start).toHaveBeenCalledWith({
      body: { order: "request" },
      idempotencyKey: "checkout-request-001",
      rawBody: body,
      storeSlug: "test-store",
    });
  });

  it("rejects malformed JSON before starting a checkout", async () => {
    const start = vi.fn();
    const handler = createCheckoutPostHandler(() => ({
      appOrigin: "http://localhost:3000",
      guard: { enforce: vi.fn().mockResolvedValue(undefined) },
      start,
    }));

    const response = await handler(
      new Request("http://localhost:3000/api/stores/test-store/checkouts", {
        body: "{invalid",
        method: "POST",
      }),
      context,
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "REQUEST_BODY_INVALID" },
    });
    expect(start).not.toHaveBeenCalled();
  });

  it("stops before reading or starting checkout when the public guard rejects", async () => {
    const start = vi.fn();
    const enforce = vi.fn().mockRejectedValue(
      new AppError({
        code: "RATE_LIMIT_EXCEEDED",
        details: { retry_after_seconds: 12 },
        message: "too many requests",
        status: 429,
      }),
    );
    const handler = createCheckoutPostHandler(() => ({
      appOrigin: "http://localhost:3000",
      guard: { enforce },
      start,
    }));

    const response = await handler(
      new Request("http://localhost:3000/api/stores/test-store/checkouts", {
        body: "{invalid",
        method: "POST",
      }),
      context,
    );

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("12");
    expect(start).not.toHaveBeenCalled();
    expect(enforce).toHaveBeenCalledWith({
      request: expect.any(Request),
      scope: "checkout",
    });
  });

  it("returns an actionable order rejection without internal operation details", async () => {
    const handler = createCheckoutPostHandler(() => ({
      appOrigin: "http://localhost:3000",
      guard: { enforce: vi.fn().mockResolvedValue(undefined) },
      start: vi
        .fn()
        .mockRejectedValue(
          mapOrderRpcError(
            { message: "ORDER_QUANTITY_LIMIT_EXCEEDED" },
            "begin_checkout",
          ),
        ),
    }));

    const response = await handler(
      new Request("http://localhost:3000/api/stores/test-store/checkouts", {
        body,
        headers: { "x-request-id": "request-quantity-limit" },
        method: "POST",
      }),
      context,
    );

    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({
      error: {
        code: "ORDER_QUANTITY_LIMIT_EXCEEDED",
        message:
          "まとまった数量のご注文は、ご用意する時間や受け渡し方法を確認するため、お電話でご相談を承っています。数量はそのままで、店舗までお気軽にお電話ください。",
        request_id: "request-quantity-limit",
      },
    });
  });
});
