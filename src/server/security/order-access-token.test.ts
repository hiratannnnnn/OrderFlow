import { describe, expect, it } from "vitest";
import {
  hashOrderAccessToken,
  issueOrderAccessToken,
  verifyOrderAccessToken,
} from "./order-access-token";

describe("order access tokens", () => {
  const now = new Date("2026-08-20T00:00:00.000Z");

  it("stores a hash and verifies the issued token", () => {
    const issued = issueOrderAccessToken({ now, ttlSeconds: 3_600 });

    expect(issued.hash).not.toBe(issued.token);
    expect(issued.hash).toBe(hashOrderAccessToken(issued.token));
    expect(
      verifyOrderAccessToken({
        expectedHash: issued.hash,
        expiresAt: issued.expiresAt,
        now,
        token: issued.token,
      }),
    ).toBe(true);
  });

  it("rejects incorrect and expired tokens", () => {
    const issued = issueOrderAccessToken({ now, ttlSeconds: 1 });

    expect(
      verifyOrderAccessToken({
        expectedHash: issued.hash,
        expiresAt: issued.expiresAt,
        now,
        token: "incorrect",
      }),
    ).toBe(false);
    expect(
      verifyOrderAccessToken({
        expectedHash: issued.hash,
        expiresAt: issued.expiresAt,
        now: new Date("2026-08-20T00:00:01.000Z"),
        token: issued.token,
      }),
    ).toBe(false);
  });
});
