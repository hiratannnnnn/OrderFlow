import { describe, expect, it } from "vitest";
import {
  decideIdempotency,
  hashRequestBody,
  validateIdempotencyKey,
} from "./idempotency";

describe("idempotency", () => {
  it("hashes the exact request body", () => {
    expect(hashRequestBody('{"quantity":1}')).not.toBe(
      hashRequestBody('{"quantity":2}'),
    );
  });

  it("requires a bounded safe key", () => {
    expect(validateIdempotencyKey("order:abc_123")).toBe("order:abc_123");
    expect(() => validateIdempotencyKey("short")).toThrow();
  });

  it("rejects reuse with a different request", () => {
    expect(
      decideIdempotency({
        existingRequestHash: "first",
        incomingRequestHash: "second",
        status: "completed",
        responseStatus: 201,
      }),
    ).toEqual({ kind: "conflict" });
  });

  it("replays a completed response", () => {
    expect(
      decideIdempotency({
        existingRequestHash: "same",
        incomingRequestHash: "same",
        responseBody: { id: "order_1" },
        responseStatus: 201,
        status: "completed",
      }),
    ).toEqual({
      kind: "replay",
      responseBody: { id: "order_1" },
      responseStatus: 201,
    });
  });
});
