import { describe, expect, it, vi } from "vitest";
import { createAdminPreparationPostHandler } from "./admin-preparation-post-handler";

const appOrigin = "https://orders.example.test";
const actorUserId = "81000000-0000-4000-8000-000000000001";
const storeId = "82000000-0000-4000-8000-000000000001";
const tenantId = "80000000-0000-4000-8000-000000000001";
const orderId = "85000000-0000-4000-8000-000000000001";
const context = { params: Promise.resolve({ orderId, storeId }) };

function request(body: unknown): Request {
  return new Request(
    `${appOrigin}/api/admin/stores/${storeId}/orders/${orderId}/preparation`,
    {
      body: JSON.stringify(body),
      headers: {
        "content-type": "application/json",
        "idempotency-key": "preparation-request-001",
        origin: appOrigin,
      },
      method: "POST",
    },
  );
}

describe("admin preparation route", () => {
  it("passes only the verified member actor to the state transition", async () => {
    const transition = vi.fn().mockResolvedValue("preparing");
    const response = await createAdminPreparationPostHandler(() => ({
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
    }))(request({ targetStatus: "preparing" }), context);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      data: { preparationStatus: "preparing" },
    });
    expect(transition).toHaveBeenCalledWith({
      actorUserId,
      orderId,
      requestId: "preparation-request-001",
      storeId,
      targetStatus: "preparing",
    });
  });

  it("returns 401 before authorization for an expired session", async () => {
    const findActiveMembership = vi.fn();
    const transition = vi.fn();
    const response = await createAdminPreparationPostHandler(() => ({
      appOrigin,
      getVerifiedUserId: vi.fn().mockResolvedValue(null),
      membershipRepository: { findActiveMembership },
      transition,
    }))(request({ targetStatus: "preparing" }), context);

    expect(response.status).toBe(401);
    expect(findActiveMembership).not.toHaveBeenCalled();
    expect(transition).not.toHaveBeenCalled();
  });

  it("returns 403 for a user without an active target-store membership", async () => {
    const transition = vi.fn();
    const response = await createAdminPreparationPostHandler(() => ({
      appOrigin,
      getVerifiedUserId: vi.fn().mockResolvedValue(actorUserId),
      membershipRepository: {
        findActiveMembership: vi.fn().mockResolvedValue(null),
      },
      transition,
    }))(request({ targetStatus: "preparing" }), context);

    expect(response.status).toBe(403);
    expect(transition).not.toHaveBeenCalled();
  });

  it("rejects client-supplied actor fields before authentication", async () => {
    const getVerifiedUserId = vi.fn();
    const transition = vi.fn();
    const response = await createAdminPreparationPostHandler(() => ({
      appOrigin,
      getVerifiedUserId,
      membershipRepository: { findActiveMembership: vi.fn() },
      transition,
    }))(
      request({ actorUserId: "attacker", targetStatus: "preparing" }),
      context,
    );

    expect(response.status).toBe(400);
    expect(getVerifiedUserId).not.toHaveBeenCalled();
    expect(transition).not.toHaveBeenCalled();
  });
});
