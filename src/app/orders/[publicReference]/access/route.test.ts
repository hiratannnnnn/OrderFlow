import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors/app-error";
import { createOrderAccessGetHandler } from "./order-access-get-handler";

const publicReference = "ord_123456789012345678";
const accessToken = "a".repeat(43);
const context = { params: Promise.resolve({ publicReference }) };

describe("order access route", () => {
  it("sets a scoped cookie and immediately removes the token from the URL", async () => {
    const establish = vi.fn().mockResolvedValue({
      accessToken,
      expiresAt: new Date("2026-09-02T00:00:00.000Z"),
    });
    const handler = createOrderAccessGetHandler(() => ({
      appOrigin: "https://orders.example.test",
      establish,
      guard: { enforce: vi.fn().mockResolvedValue(undefined) },
    }));

    const response = await handler(
      new NextRequest(
        `https://orders.example.test/orders/${publicReference}/access?token=${accessToken}`,
        { headers: { "x-request-id": "request-001" } },
      ),
      context,
    );

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(
      `https://orders.example.test/orders/${publicReference}`,
    );
    expect(response.headers.get("location")).not.toContain(accessToken);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(response.headers.get("x-request-id")).toBe("request-001");
    const cookie = response.headers.get("set-cookie");
    expect(cookie).toContain(
      `orderflow_order_${publicReference}=${accessToken}`,
    );
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Secure");
    expect(cookie).toContain("SameSite=lax");
    expect(establish).toHaveBeenCalledWith({ accessToken, publicReference });

    const repeatedResponse = await handler(
      new NextRequest(
        `https://orders.example.test/orders/${publicReference}/access?token=${accessToken}`,
      ),
      context,
    );
    expect(repeatedResponse.status).toBe(303);
    expect(establish).toHaveBeenCalledTimes(2);
  });

  it("also removes an invalid token from the browser URL", async () => {
    const establish = vi.fn().mockRejectedValue(
      new AppError({
        code: "ORDER_NOT_FOUND",
        message: "not found",
        status: 404,
      }),
    );
    const handler = createOrderAccessGetHandler(() => ({
      appOrigin: "https://orders.example.test",
      establish,
      guard: { enforce: vi.fn().mockResolvedValue(undefined) },
    }));

    const response = await handler(
      new NextRequest(
        `https://untrusted-host.test/orders/${publicReference}/access?token=invalid`,
      ),
      context,
    );

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(
      `https://orders.example.test/orders/${publicReference}?access=invalid`,
    );
    expect(response.headers.get("location")).not.toContain("token=");
    expect(response.headers.get("set-cookie")).toBeNull();
  });
});
