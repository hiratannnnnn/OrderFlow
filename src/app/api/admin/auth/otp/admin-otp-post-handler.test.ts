import { describe, expect, it, vi } from "vitest";
import { createAdminOtpPostHandler } from "./admin-otp-post-handler";

const url = "https://orders.example.test/api/admin/auth/otp";

function request(body: unknown): Request {
  return new Request(url, {
    body: JSON.stringify(body),
    headers: {
      "content-type": "application/json",
      origin: "https://orders.example.test",
      "x-request-id": "request-001",
    },
    method: "POST",
  });
}

describe("admin OTP route", () => {
  it("returns the same accepted contract without echoing the email", async () => {
    const send = vi.fn().mockResolvedValue(undefined);
    const enforce = vi.fn().mockResolvedValue(undefined);
    const response = await createAdminOtpPostHandler(() => ({
      guard: { enforce },
      send,
    }))(request({ email: "admin@example.invalid" }));

    expect(response.status).toBe(202);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ data: { accepted: true } });
    expect(send).toHaveBeenCalledWith("admin@example.invalid");
    expect(enforce).toHaveBeenCalledWith({
      request: expect.any(Request),
      scope: "admin_auth",
    });
  });

  it("rejects invalid input before requesting email delivery", async () => {
    const send = vi.fn();
    const response = await createAdminOtpPostHandler(() => ({
      guard: { enforce: vi.fn().mockResolvedValue(undefined) },
      send,
    }))(request({ email: "not-an-email", extra: true }));

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "ADMIN_AUTH_REQUEST_INVALID" },
    });
    expect(send).not.toHaveBeenCalled();
  });
});
