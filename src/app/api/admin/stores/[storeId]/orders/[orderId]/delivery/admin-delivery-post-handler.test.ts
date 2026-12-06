import { describe, expect, it, vi } from "vitest";
import { createAdminDeliveryPostHandler } from "./admin-delivery-post-handler";

const appOrigin = "https://orders.example.test";
const actorUserId = "81000000-0000-4000-8000-000000000001";
const storeId = "82000000-0000-4000-8000-000000000001";
const tenantId = "80000000-0000-4000-8000-000000000001";
const orderId = "85000000-0000-4000-8000-000000000001";
const context = { params: Promise.resolve({ orderId, storeId }) };

function request(body: unknown): Request {
  return new Request(
    `${appOrigin}/api/admin/stores/${storeId}/orders/${orderId}/delivery`,
    {
      body: JSON.stringify(body),
      headers: {
        "content-type": "application/json",
        "idempotency-key": "delivery-request-001",
        origin: appOrigin,
      },
      method: "POST",
    },
  );
}

describe("admin delivery route", () => {
  it("passes only the verified member actor to the transition", async () => {
    const transition = vi.fn().mockResolvedValue("picked_up");
    const response = await createAdminDeliveryPostHandler(() => ({
      appOrigin,
      getVerifiedUserId: vi.fn().mockResolvedValue(actorUserId),
      membershipRepository: {
        findActiveMembership: vi.fn().mockResolvedValue({
          role: "staff",
          storeId,
          tenantId,
          userId: actorUserId,
        }),
      },
      transition,
    }))(request({ targetStatus: "picked_up" }), context);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      data: { deliveryStatus: "picked_up" },
    });
    expect(transition).toHaveBeenCalledWith({
      actorUserId,
      orderId,
      requestId: "delivery-request-001",
      storeId,
      targetStatus: "picked_up",
    });
  });

  it("returns 401 without calling the repository for an expired session", async () => {
    const transition = vi.fn();
    const response = await createAdminDeliveryPostHandler(() => ({
      appOrigin,
      getVerifiedUserId: vi.fn().mockResolvedValue(null),
      membershipRepository: { findActiveMembership: vi.fn() },
      transition,
    }))(request({ targetStatus: "picked_up" }), context);

    expect(response.status).toBe(401);
    expect(transition).not.toHaveBeenCalled();
  });

  it("returns 403 for a user without an active target-store membership", async () => {
    const transition = vi.fn();
    const response = await createAdminDeliveryPostHandler(() => ({
      appOrigin,
      getVerifiedUserId: vi.fn().mockResolvedValue(actorUserId),
      membershipRepository: {
        findActiveMembership: vi.fn().mockResolvedValue(null),
      },
      transition,
    }))(request({ targetStatus: "delivered" }), context);

    expect(response.status).toBe(403);
    expect(transition).not.toHaveBeenCalled();
  });

  it("rejects unsupported transitions and client-supplied actor fields", async () => {
    const getVerifiedUserId = vi.fn();
    const transition = vi.fn();
    const handler = createAdminDeliveryPostHandler(() => ({
      appOrigin,
      getVerifiedUserId,
      membershipRepository: { findActiveMembership: vi.fn() },
      transition,
    }));

    for (const body of [
      { targetStatus: "delivering" },
      { actorUserId: "attacker", targetStatus: "picked_up" },
    ]) {
      const response = await handler(request(body), context);
      expect(response.status).toBe(400);
    }
    expect(getVerifiedUserId).not.toHaveBeenCalled();
    expect(transition).not.toHaveBeenCalled();
  });
});
