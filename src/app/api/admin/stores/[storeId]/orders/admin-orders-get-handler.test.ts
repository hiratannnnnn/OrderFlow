import { describe, expect, it, vi } from "vitest";
import { encodeAdminOrderCursor } from "@/server/admin-orders/admin-order-cursor";
import { createAdminOrdersGetHandler } from "./admin-orders-get-handler";

const appOrigin = "https://orders.example.test";
const userId = "b1000000-0000-4000-8000-000000000001";
const storeId = "b3000000-0000-4000-8000-000000000001";
const tenantId = "b2000000-0000-4000-8000-000000000001";
const orderId = "b6000000-0000-4000-8000-000000000001";
const cursorPosition = {
  createdAt: "2026-08-27T08:00:00.000Z",
  id: orderId,
};
const context = { params: Promise.resolve({ storeId }) };

function options(overrides: Record<string, unknown> = {}) {
  return {
    getVerifiedUserId: vi.fn().mockResolvedValue(userId),
    list: vi.fn().mockResolvedValue({ nextCursor: null, orders: [] }),
    membershipRepository: {
      findActiveMembership: vi.fn().mockResolvedValue({
        role: "staff",
        storeId,
        tenantId,
        userId,
      }),
    },
    ...overrides,
  };
}

describe("admin orders GET", () => {
  it("authorizes the store and passes validated filters and cursor", async () => {
    const cursor = encodeAdminOrderCursor(cursorPosition);
    const resolved = options();
    const response = await createAdminOrdersGetHandler(() => resolved)(
      new Request(
        `${appOrigin}/api/admin/stores/${storeId}/orders?limit=10&orderStatus=confirmed&preparationStatus=preparing&cursor=${cursor}`,
      ),
      context,
    );

    expect(response.status).toBe(200);
    expect(resolved.list).toHaveBeenCalledWith({
      before: cursorPosition,
      limit: 10,
      orderStatus: "confirmed",
      preparationStatus: "preparing",
      storeId,
    });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("returns 401 without querying membership for an expired session", async () => {
    const findActiveMembership = vi.fn();
    const resolved = options({
      getVerifiedUserId: vi.fn().mockResolvedValue(null),
      membershipRepository: { findActiveMembership },
    });
    const response = await createAdminOrdersGetHandler(() => resolved)(
      new Request(`${appOrigin}/api/admin/stores/${storeId}/orders`),
      context,
    );

    expect(response.status).toBe(401);
    expect(findActiveMembership).not.toHaveBeenCalled();
    expect(resolved.list).not.toHaveBeenCalled();
  });

  it("returns 403 when the target-store membership is absent", async () => {
    const resolved = options({
      membershipRepository: {
        findActiveMembership: vi.fn().mockResolvedValue(null),
      },
    });
    const response = await createAdminOrdersGetHandler(() => resolved)(
      new Request(`${appOrigin}/api/admin/stores/${storeId}/orders`),
      context,
    );

    expect(response.status).toBe(403);
    expect(resolved.list).not.toHaveBeenCalled();
  });

  it.each([
    "limit=51",
    "orderStatus=unknown",
    "cursor=broken",
    "unknown=value",
    "limit=10&limit=20",
  ])("rejects an invalid query before authentication: %s", async (query) => {
    const getVerifiedUserId = vi.fn();
    const resolved = options({ getVerifiedUserId });
    const response = await createAdminOrdersGetHandler(() => resolved)(
      new Request(`${appOrigin}/api/admin/stores/${storeId}/orders?${query}`),
      context,
    );

    expect(response.status).toBe(400);
    expect(getVerifiedUserId).not.toHaveBeenCalled();
    expect(resolved.list).not.toHaveBeenCalled();
  });
});
