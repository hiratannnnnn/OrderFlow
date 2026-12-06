import { describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors/app-error";
import { createPublicRequestGuard } from "@/server/http/public-request-guard";
import { createDeliveryQuotePostHandler } from "./delivery-quote-post-handler";

const requestUrl =
  "https://orders.example.test/api/stores/test-store/delivery-quotes";
const context = { params: Promise.resolve({ storeSlug: "test-store" }) };
const validBody = {
  deliveryAddress: {
    city: "藤井寺市",
    countryCode: "JP",
    postalCode: "583-0000",
    state: "大阪府",
    streetAddress: ["まぼろし町2-2"],
  },
  requestedDeliveryAt: "2026-08-29T03:00:00.000Z",
};

function jsonRequest(
  body: string = JSON.stringify(validBody),
  headers: Record<string, string> = {},
): Request {
  return new Request(requestUrl, {
    body,
    headers: {
      "content-type": "application/json",
      origin: "https://orders.example.test",
      ...headers,
    },
    method: "POST",
  });
}

describe("delivery quote route", () => {
  it("returns only public quote fields with a non-cacheable contract", async () => {
    const create = vi.fn().mockResolvedValue({
      amount: 850,
      currency: "JPY",
      expiresAt: "2026-08-29T01:15:00.000Z",
      quoteId: "43000000-0000-0000-0000-000000000001",
      requestedDeliveryAt: "2026-08-29T03:00:00.000Z",
    });
    const handler = createDeliveryQuotePostHandler(() => ({
      create,
      guard: { enforce: vi.fn().mockResolvedValue(undefined) },
    }));

    const response = await handler(
      jsonRequest(undefined, { "x-request-id": "request-quote-001" }),
      context,
    );

    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-request-id")).toBe("request-quote-001");
    expect(response.headers.get("set-cookie")).toBeNull();
    const body = await response.json();
    expect(body).toEqual({
      data: {
        amount: 850,
        currency: "JPY",
        expiresAt: "2026-08-29T01:15:00.000Z",
        quoteId: "43000000-0000-0000-0000-000000000001",
        requestedDeliveryAt: "2026-08-29T03:00:00.000Z",
      },
    });
    const serialized = JSON.stringify(body);
    expect(serialized).not.toContain("providerQuoteId");
    expect(serialized).not.toContain("provider_quote_id");
    expect(serialized).not.toContain("storeId");
    expect(serialized).not.toContain("pickupAddress");
    expect(create).toHaveBeenCalledWith({
      body: validBody,
      storeSlug: "test-store",
    });
  });

  it.each([
    ["malformed JSON", "{invalid", 400, "REQUEST_BODY_INVALID"],
    [
      "an oversized JSON body",
      JSON.stringify({ padding: "x".repeat(17_000) }),
      413,
      "REQUEST_BODY_TOO_LARGE",
    ],
  ] as const)(
    "rejects %s before creating a quote",
    async (_name, body, status, code) => {
      const create = vi.fn();
      const handler = createDeliveryQuotePostHandler(() => ({
        create,
        guard: { enforce: vi.fn().mockResolvedValue(undefined) },
      }));

      const response = await handler(jsonRequest(body), context);

      expect(response.status).toBe(status);
      expect(response.headers.get("cache-control")).toBe("no-store");
      await expect(response.json()).resolves.toMatchObject({ error: { code } });
      expect(create).not.toHaveBeenCalled();
    },
  );

  it.each([
    [
      "a non-JSON content type",
      { "content-type": "text/plain", origin: "https://orders.example.test" },
      415,
      "REQUEST_CONTENT_TYPE_INVALID",
    ],
    [
      "a cross-origin request",
      { "content-type": "application/json", origin: "https://attacker.test" },
      403,
      "REQUEST_ORIGIN_INVALID",
    ],
  ] as const)(
    "rejects %s before parsing or side effects",
    async (_name, headers, status, code) => {
      const consume = vi.fn();
      const create = vi.fn();
      const handler = createDeliveryQuotePostHandler(() => ({
        create,
        guard: createPublicRequestGuard({
          appOrigin: "https://orders.example.test",
          rateLimitRepository: { consume },
          rateLimitSecret: "r".repeat(32),
          trustedProxy: "development",
        }),
      }));

      const response = await handler(
        new Request(requestUrl, { body: "{invalid", headers, method: "POST" }),
        context,
      );

      expect(response.status).toBe(status);
      await expect(response.json()).resolves.toMatchObject({ error: { code } });
      expect(consume).not.toHaveBeenCalled();
      expect(create).not.toHaveBeenCalled();
    },
  );

  it("maps a provider failure without exposing its cause or payload", async () => {
    const create = vi.fn().mockRejectedValue(
      new AppError({
        cause: new Error(
          'Authorization: Bearer secret; {"provider_quote_id":"dqt_private"}',
        ),
        code: "DELIVERY_PROVIDER_UNAVAILABLE",
        details: { operation: "create_quote" },
        message: "配送サービスへ一時的に接続できません。",
        status: 503,
      }),
    );
    const handler = createDeliveryQuotePostHandler(() => ({
      create,
      guard: { enforce: vi.fn().mockResolvedValue(undefined) },
    }));

    const response = await handler(
      jsonRequest(undefined, { "x-request-id": "request-quote-503" }),
      context,
    );

    expect(response.status).toBe(503);
    expect(response.headers.get("x-request-id")).toBe("request-quote-503");
    const serialized = JSON.stringify(await response.json());
    expect(serialized).toContain("DELIVERY_PROVIDER_UNAVAILABLE");
    expect(serialized).not.toContain("Bearer secret");
    expect(serialized).not.toContain("dqt_private");
    expect(serialized).not.toContain("stack");
  });

  it("sanitizes an unknown quote failure", async () => {
    const create = vi
      .fn()
      .mockRejectedValue(new Error("customer@example.invalid and secret"));
    const handler = createDeliveryQuotePostHandler(() => ({
      create,
      guard: { enforce: vi.fn().mockResolvedValue(undefined) },
    }));

    const response = await handler(jsonRequest(), context);

    expect(response.status).toBe(500);
    const serialized = JSON.stringify(await response.json());
    expect(serialized).toContain("INTERNAL_ERROR");
    expect(serialized).not.toContain("customer@example.invalid");
    expect(serialized).not.toContain("secret");
    expect(serialized).not.toContain("stack");
  });

  it("returns Retry-After and stops before parsing when rate limited", async () => {
    const create = vi.fn();
    const enforce = vi.fn().mockRejectedValue(
      new AppError({
        code: "RATE_LIMIT_EXCEEDED",
        details: { retry_after_seconds: 19 },
        message: "too many requests",
        status: 429,
      }),
    );
    const handler = createDeliveryQuotePostHandler(() => ({
      create,
      guard: { enforce },
    }));

    const response = await handler(
      new Request(requestUrl, {
        body: "{invalid",
        headers: { "x-request-id": "request-quote-429" },
        method: "POST",
      }),
      context,
    );

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("19");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-request-id")).toBe("request-quote-429");
    await expect(response.json()).resolves.toMatchObject({
      error: {
        code: "RATE_LIMIT_EXCEEDED",
        details: { retry_after_seconds: 19 },
        request_id: "request-quote-429",
      },
    });
    expect(enforce).toHaveBeenCalledWith({
      request: expect.any(Request),
      scope: "delivery_quote",
    });
    expect(create).not.toHaveBeenCalled();
  });
});
