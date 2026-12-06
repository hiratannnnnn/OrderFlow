import { describe, expect, it } from "vitest";
import {
  decodeAdminOrderCursor,
  encodeAdminOrderCursor,
} from "./admin-order-cursor";

const cursor = {
  createdAt: "2026-08-27T08:00:00.000Z",
  id: "b6000000-0000-4000-8000-000000000002",
} as const;

describe("admin order cursor", () => {
  it("round-trips a versioned opaque cursor", () => {
    const encoded = encodeAdminOrderCursor(cursor);

    expect(encoded).not.toContain(cursor.id);
    expect(decodeAdminOrderCursor(encoded)).toEqual(cursor);
  });

  it.each([
    "",
    "not-base64-json",
    Buffer.from('{"version":2}').toString("base64url"),
    Buffer.from(
      '{"version":1,"createdAt":"invalid","id":"not-a-uuid"}',
    ).toString("base64url"),
  ])("rejects malformed or unsupported cursors", (value) => {
    expect(() => decodeAdminOrderCursor(value)).toThrowError(
      expect.objectContaining({ code: "ADMIN_ORDER_QUERY_INVALID" }),
    );
  });
});
