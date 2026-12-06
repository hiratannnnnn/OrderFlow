import { describe, expect, it, vi } from "vitest";
import type { AppError } from "@/lib/errors/app-error";
import { createPublicRequestGuard } from "./public-request-guard";

const appOrigin = "https://orders.example.test";

function request(headers: Record<string, string> = {}): Request {
  return new Request(`${appOrigin}/api/stores/test-store/checkouts`, {
    body: "{}",
    headers,
    method: "POST",
  });
}

describe("public request guard", () => {
  it("accepts a same-origin JSON write and stores only an opaque rate-limit key", async () => {
    const consume = vi.fn().mockResolvedValue({
      allowed: true,
      remaining: 9,
      retryAfterSeconds: 60,
    });
    const guard = createPublicRequestGuard({
      appOrigin,
      rateLimitRepository: { consume },
      rateLimitSecret: "r".repeat(32),
      trustedProxy: "vercel",
    });

    await guard.enforce({
      request: request({
        "content-type": "application/json; charset=utf-8",
        origin: appOrigin,
        "x-forwarded-for": "198.51.100.99",
        "x-vercel-forwarded-for": "203.0.113.10",
      }),
      scope: "checkout",
    });

    expect(consume).toHaveBeenCalledWith({
      keyHash: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
      limit: 10,
      scope: "checkout",
      windowSeconds: 60,
    });
    expect(JSON.stringify(consume.mock.calls)).not.toContain("203.0.113.10");
  });

  it.each([
    [{ origin: appOrigin }, "REQUEST_CONTENT_TYPE_INVALID", 415],
    [
      { "content-type": "text/plain", origin: appOrigin },
      "REQUEST_CONTENT_TYPE_INVALID",
      415,
    ],
    [
      { "content-type": "application/json", origin: "https://attacker.test" },
      "REQUEST_ORIGIN_INVALID",
      403,
    ],
  ] as const)(
    "rejects an invalid write request before rate limiting",
    async (headers, code, status) => {
      const consume = vi.fn();
      const guard = createPublicRequestGuard({
        appOrigin,
        rateLimitRepository: { consume },
        rateLimitSecret: "r".repeat(32),
        trustedProxy: "vercel",
      });

      await expect(
        guard.enforce({
          request: request(headers),
          scope: "checkout",
        }),
      ).rejects.toMatchObject({ code, status } satisfies Partial<AppError>);
      expect(consume).not.toHaveBeenCalled();
    },
  );

  it("does not let a spoofed x-forwarded-for value rotate the Vercel key", async () => {
    const consume = vi.fn().mockResolvedValue({
      allowed: true,
      remaining: 9,
      retryAfterSeconds: 60,
    });
    const guard = createPublicRequestGuard({
      appOrigin,
      rateLimitRepository: { consume },
      rateLimitSecret: "r".repeat(32),
      trustedProxy: "vercel",
    });

    for (const spoofedIp of ["198.51.100.1", "198.51.100.2"]) {
      await guard.enforce({
        request: request({
          "content-type": "application/json",
          origin: appOrigin,
          "x-forwarded-for": spoofedIp,
          "x-vercel-forwarded-for": "203.0.113.10",
        }),
        scope: "checkout",
      });
    }

    expect(consume.mock.calls[0]?.[0].keyHash).toBe(
      consume.mock.calls[1]?.[0].keyHash,
    );
  });

  it("fails closed when the trusted Vercel client header is absent", async () => {
    const consume = vi.fn();
    const guard = createPublicRequestGuard({
      appOrigin,
      rateLimitRepository: { consume },
      rateLimitSecret: "r".repeat(32),
      trustedProxy: "vercel",
    });

    await expect(
      guard.enforce({
        request: request({
          "content-type": "application/json",
          origin: appOrigin,
          "x-forwarded-for": "198.51.100.1",
        }),
        scope: "checkout",
      }),
    ).rejects.toMatchObject({
      code: "REQUEST_CLIENT_IDENTITY_INVALID",
      status: 400,
    } satisfies Partial<AppError>);
    expect(consume).not.toHaveBeenCalled();
  });

  it("returns a stable 429 contract when the bucket is exhausted", async () => {
    const guard = createPublicRequestGuard({
      appOrigin,
      rateLimitRepository: {
        consume: vi.fn().mockResolvedValue({
          allowed: false,
          remaining: 0,
          retryAfterSeconds: 37,
        }),
      },
      rateLimitSecret: "r".repeat(32),
      trustedProxy: "development",
    });

    await expect(
      guard.enforce({
        request: request({
          "content-type": "application/json",
          origin: appOrigin,
        }),
        scope: "delivery_quote",
      }),
    ).rejects.toMatchObject({
      code: "RATE_LIMIT_EXCEEDED",
      details: { retry_after_seconds: 37 },
      status: 429,
    } satisfies Partial<AppError>);
  });

  it("uses a stricter dedicated policy for admin authentication", async () => {
    const consume = vi.fn().mockResolvedValue({
      allowed: true,
      remaining: 4,
      retryAfterSeconds: 60,
    });
    const guard = createPublicRequestGuard({
      appOrigin,
      rateLimitRepository: { consume },
      rateLimitSecret: "r".repeat(32),
      trustedProxy: "development",
    });

    await guard.enforce({
      request: request({
        "content-type": "application/json",
        origin: appOrigin,
      }),
      scope: "admin_auth",
    });

    expect(consume).toHaveBeenCalledWith(
      expect.objectContaining({
        limit: 5,
        scope: "admin_auth",
        windowSeconds: 60,
      }),
    );
  });
});
