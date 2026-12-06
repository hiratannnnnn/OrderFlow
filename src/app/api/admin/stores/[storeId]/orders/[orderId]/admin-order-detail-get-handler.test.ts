import { describe, expect, it, vi } from "vitest";
import { createAdminOrderDetailGetHandler } from "./admin-order-detail-get-handler";

const appOrigin = "https://orders.example.test";
const userId = "b1000000-0000-4000-8000-000000000001";
const storeId = "b3000000-0000-4000-8000-000000000001";
const tenantId = "b2000000-0000-4000-8000-000000000001";
const orderId = "b6000000-0000-4000-8000-000000000001";
const context = { params: Promise.resolve({ orderId, storeId }) };

function options(overrides: Record<string, unknown> = {}) {
  return {
    find: vi.fn().mockResolvedValue({ id: orderId }),
    getVerifiedUserId: vi.fn().mockResolvedValue(userId),
    membershipRepository: {
      findActiveMembership: vi.fn().mockResolvedValue({
        role: "manager",
        storeId,
        tenantId,
        userId,
      }),
    },
    ...overrides,
  };
}

describe("admin order detail GET", () => {
  it("returns fulfillment detail only after target-store authorization", async () => {
    const resolved = options();
    const response = await createAdminOrderDetailGetHandler(() => resolved)(
      new Request(`${appOrigin}/api/admin/stores/${storeId}/orders/${orderId}`),
      context,
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { id: orderId } });
    expect(resolved.find).toHaveBeenCalledWith({ orderId, storeId });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("returns 401 before membership and order reads", async () => {
    const findActiveMembership = vi.fn();
    const resolved = options({
      getVerifiedUserId: vi.fn().mockResolvedValue(null),
      membershipRepository: { findActiveMembership },
    });
    const response = await createAdminOrderDetailGetHandler(() => resolved)(
      new Request(`${appOrigin}/api/admin/stores/${storeId}/orders/${orderId}`),
      context,
    );

    expect(response.status).toBe(401);
    expect(findActiveMembership).not.toHaveBeenCalled();
    expect(resolved.find).not.toHaveBeenCalled();
  });

  it("returns 404 for malformed resource IDs before authentication", async () => {
    const getVerifiedUserId = vi.fn();
    const resolved = options({ getVerifiedUserId });
    const response = await createAdminOrderDetailGetHandler(() => resolved)(
      new Request(`${appOrigin}/api/admin/stores/bad/orders/bad`),
      { params: Promise.resolve({ orderId: "bad", storeId: "bad" }) },
    );

    expect(response.status).toBe(404);
    expect(getVerifiedUserId).not.toHaveBeenCalled();
  });
});
