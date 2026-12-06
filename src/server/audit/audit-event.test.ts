import { describe, expect, it } from "vitest";
import { assertSafeAuditMetadata } from "./audit-event";

describe("audit metadata", () => {
  it("accepts operational identifiers", () => {
    expect(() =>
      assertSafeAuditMetadata({
        provider: "uber",
        result: "accepted",
        retry_count: 1,
      }),
    ).not.toThrow();
  });

  it("rejects sensitive keys at any depth", () => {
    expect(() => assertSafeAuditMetadata({ token: "secret" })).toThrow();
    expect(() =>
      assertSafeAuditMetadata({ customer: { email: "a@example.com" } }),
    ).toThrow();
  });
});
