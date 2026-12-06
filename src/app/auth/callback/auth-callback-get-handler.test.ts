import { describe, expect, it, vi } from "vitest";
import { createAuthCallbackGetHandler } from "./auth-callback-get-handler";

const appOrigin = "https://orders.example.test";

describe("admin auth callback", () => {
  it("exchanges the PKCE code and redirects only to a local admin path", async () => {
    const exchange = vi.fn().mockResolvedValue(undefined);
    const handler = createAuthCallbackGetHandler(() => ({
      appOrigin,
      exchange,
    }));

    const response = await handler(
      new Request(
        `${appOrigin}/auth/callback?code=secret-code&next=%2Fadmin%2Forders`,
      ),
    );

    expect(exchange).toHaveBeenCalledWith("secret-code");
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(`${appOrigin}/admin/orders`);
    expect(response.headers.get("location")).not.toContain("secret-code");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
  });

  it.each([
    "https://attacker.test/phish",
    "//attacker.test/phish",
    "/admin\\@attacker.test",
    "/administrator",
    "/customer",
  ])("rejects an unsafe post-login destination", async (next) => {
    const response = await createAuthCallbackGetHandler(() => ({
      appOrigin,
      exchange: vi.fn().mockResolvedValue(undefined),
    }))(
      new Request(
        `${appOrigin}/auth/callback?code=secret-code&next=${encodeURIComponent(next)}`,
      ),
    );
    expect(response.headers.get("location")).toBe(`${appOrigin}/admin`);
  });

  it("uses one clean failure redirect for a missing or rejected code", async () => {
    const exchange = vi.fn().mockRejectedValue(new Error("sensitive detail"));
    const response = await createAuthCallbackGetHandler(() => ({
      appOrigin,
      exchange,
    }))(new Request(`${appOrigin}/auth/callback?code=invalid`));

    expect(response.headers.get("location")).toBe(
      `${appOrigin}/admin/login?error=authentication_failed`,
    );
    expect(response.headers.get("location")).not.toContain("invalid");
  });
});
