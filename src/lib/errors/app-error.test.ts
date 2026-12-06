import { describe, expect, it } from "vitest";
import { AppError, toPublicError } from "./app-error";

describe("toPublicError", () => {
  it("returns an explicit application error", () => {
    const result = toPublicError(
      new AppError({
        code: "INVALID_INPUT",
        message: "入力が不正です。",
        status: 400,
      }),
      "request_123",
    );

    expect(result).toEqual({
      payload: {
        error: {
          code: "INVALID_INPUT",
          message: "入力が不正です。",
          request_id: "request_123",
        },
      },
      status: 400,
    });
  });

  it("does not expose unexpected error details", () => {
    const result = toPublicError(
      new Error("database password leaked"),
      "request_123",
    );

    expect(result.status).toBe(500);
    expect(JSON.stringify(result.payload)).not.toContain("password");
  });
});
