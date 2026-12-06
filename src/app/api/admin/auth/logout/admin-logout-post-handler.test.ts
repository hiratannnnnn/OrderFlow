import { describe, expect, it, vi } from "vitest";
import { createAdminLogoutPostHandler } from "./admin-logout-post-handler";

const appOrigin = "https://orders.example.test";

describe("admin logout route", () => {
  it("signs out a same-origin session", async () => {
    const signOut = vi.fn().mockResolvedValue(undefined);
    const response = await createAdminLogoutPostHandler(() => ({
      appOrigin,
      signOut,
    }))(
      new Request(`${appOrigin}/api/admin/auth/logout`, {
        headers: { origin: appOrigin, "x-request-id": "request-001" },
        method: "POST",
      }),
    );

    expect(response.status).toBe(204);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(signOut).toHaveBeenCalledOnce();
  });

  it("rejects cross-origin logout without touching the session", async () => {
    const signOut = vi.fn();
    const response = await createAdminLogoutPostHandler(() => ({
      appOrigin,
      signOut,
    }))(
      new Request(`${appOrigin}/api/admin/auth/logout`, {
        headers: { origin: "https://attacker.test" },
        method: "POST",
      }),
    );

    expect(response.status).toBe(403);
    expect(signOut).not.toHaveBeenCalled();
  });
});
