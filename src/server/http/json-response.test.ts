import { describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors/app-error";
import { jsonError } from "./json-response";

describe("jsonError", () => {
  it("adds Retry-After to the stable rate-limit response", async () => {
    const response = jsonError(
      new AppError({
        code: "RATE_LIMIT_EXCEEDED",
        details: { retry_after_seconds: 37 },
        message: "too many requests",
        status: 429,
      }),
      "request-001",
    );

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("37");
    await expect(response.json()).resolves.toMatchObject({
      error: {
        code: "RATE_LIMIT_EXCEEDED",
        details: { retry_after_seconds: 37 },
        request_id: "request-001",
      },
    });
  });
});
