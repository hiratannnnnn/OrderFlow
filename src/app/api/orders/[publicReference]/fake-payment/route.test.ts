import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { createFakePaymentPostHandler } from "./fake-payment-post-handler";

const publicReference = "ord_123456789012345678";
const accessToken = "a".repeat(43);
const sessionId = `cs_fake_${"b".repeat(32)}`;
const context = { params: Promise.resolve({ publicReference }) };

function request(options: { origin?: string } = {}) {
  return new NextRequest(
    `https://orders.example.test/api/orders/${publicReference}/fake-payment`,
    {
      body: new URLSearchParams({ sessionId }),
      headers: {
        cookie: `orderflow_order_${publicReference}=${accessToken}`,
        origin: options.origin ?? "https://orders.example.test",
        "x-request-id": "request-001",
      },
      method: "POST",
    },
  );
}

describe("fake payment route", () => {
  it("completes an authorized Fake session and redirects to the clean order page", async () => {
    const complete = vi.fn().mockResolvedValue({
      orderStatus: "confirmed",
      paymentStatus: "paid",
      publicReference,
    });
    const handler = createFakePaymentPostHandler(() => ({
      appOrigin: "https://orders.example.test",
      complete,
      enabled: true,
    }));

    const response = await handler(request(), context);

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(
      `https://orders.example.test/orders/${publicReference}?payment=complete`,
    );
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(complete).toHaveBeenCalledWith({
      accessToken,
      providerCheckoutId: sessionId,
      publicReference,
      requestId: "request-001",
    });
  });

  it("is not available when the Fake provider is disabled", async () => {
    const complete = vi.fn();
    const handler = createFakePaymentPostHandler(() => ({
      appOrigin: "https://orders.example.test",
      complete,
      enabled: false,
    }));

    const response = await handler(request(), context);

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "FAKE_PAYMENT_NOT_FOUND" },
    });
    expect(complete).not.toHaveBeenCalled();
  });

  it("rejects cross-origin form submissions", async () => {
    const complete = vi.fn();
    const handler = createFakePaymentPostHandler(() => ({
      appOrigin: "https://orders.example.test",
      complete,
      enabled: true,
    }));

    const response = await handler(
      request({ origin: "https://attacker.example" }),
      context,
    );

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "FAKE_PAYMENT_ORIGIN_INVALID" },
    });
    expect(complete).not.toHaveBeenCalled();
  });
});
