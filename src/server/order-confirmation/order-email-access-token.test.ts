import { describe, expect, it } from "vitest";
import { deriveOrderEmailAccessToken } from "./order-email-access-token";

const accessGrantId = "27000000-0000-4000-8000-000000000001";
const secret = "s".repeat(32);

describe("deriveOrderEmailAccessToken", () => {
  it("derives one stable, URL-safe token for an outbox grant retry", () => {
    const first = deriveOrderEmailAccessToken({ accessGrantId, secret });
    const retry = deriveOrderEmailAccessToken({ accessGrantId, secret });

    expect(first).toBe(retry);
    expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(
      deriveOrderEmailAccessToken({
        accessGrantId: "27000000-0000-4000-8000-000000000002",
        secret,
      }),
    ).not.toBe(first);
  });

  it("rejects malformed grant IDs and short secrets", () => {
    expect(() =>
      deriveOrderEmailAccessToken({ accessGrantId: "invalid", secret }),
    ).toThrow("accessGrantId must be a UUID");
    expect(() =>
      deriveOrderEmailAccessToken({ accessGrantId, secret: "short" }),
    ).toThrow("secret must contain at least 32 bytes");
  });
});
