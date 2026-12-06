import { describe, expect, it, vi } from "vitest";
import { createAdminConfirmationResendPostHandler } from "./admin-confirmation-resend-post-handler";

const appOrigin = "https://orders.example.test";
const actorUserId = "81000000-0000-4000-8000-000000000001";
const storeId = "82000000-0000-4000-8000-000000000001";
const tenantId = "80000000-0000-4000-8000-000000000001";
const orderId = "85000000-0000-4000-8000-000000000001";
const context = { params: Promise.resolve({ orderId, storeId }) };

function request(body: unknown = {}): Request {
  return new Request(
    `${appOrigin}/api/admin/stores/${storeId}/orders/${orderId}/confirmation-resend`,
    {
      body: JSON.stringify(body),
      headers: {
        "content-type": "application/json",
        "idempotency-key": "resend-request-001",
        origin: appOrigin,
        "x-request-id": "http-request-001",
      },
      method: "POST",
    },
  );
}

describe("admin confirmation resend route", () => {
  it("passes only the verified session actor through both authorization layers", async () => {
    const resend = vi.fn().mockResolvedValue({ created: true });
    const findActiveMembership = vi.fn().mockResolvedValue({
      role: "manager",
      storeId,
      tenantId,
      userId: actorUserId,
    });
    const response = await createAdminConfirmationResendPostHandler(() => ({
      appOrigin,
      getVerifiedUserId: vi.fn().mockResolvedValue(actorUserId),
      membershipRepository: { findActiveMembership },
      resend,
    }))(request(), context);

    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ data: { created: true } });
    expect(findActiveMembership).toHaveBeenCalledWith(actorUserId, storeId);
    expect(resend).toHaveBeenCalledWith({
      actorUserId,
      orderId,
      requestId: "resend-request-001",
      storeId,
    });
  });

  it("returns 401 before membership or resend for an expired session", async () => {
    const findActiveMembership = vi.fn();
    const resend = vi.fn();
    const response = await createAdminConfirmationResendPostHandler(() => ({
      appOrigin,
      getVerifiedUserId: vi.fn().mockResolvedValue(null),
      membershipRepository: { findActiveMembership },
      resend,
    }))(request(), context);

    expect(response.status).toBe(401);
    expect(findActiveMembership).not.toHaveBeenCalled();
    expect(resend).not.toHaveBeenCalled();
  });

  it("returns 403 for a user outside the requested store", async () => {
    const resend = vi.fn();
    const response = await createAdminConfirmationResendPostHandler(() => ({
      appOrigin,
      getVerifiedUserId: vi.fn().mockResolvedValue(actorUserId),
      membershipRepository: {
        findActiveMembership: vi.fn().mockResolvedValue(null),
      },
      resend,
    }))(request(), context);

    expect(response.status).toBe(403);
    expect(resend).not.toHaveBeenCalled();
  });

  it("rejects a client-supplied actor instead of trusting it", async () => {
    const getVerifiedUserId = vi.fn();
    const resend = vi.fn();
    const response = await createAdminConfirmationResendPostHandler(() => ({
      appOrigin,
      getVerifiedUserId,
      membershipRepository: { findActiveMembership: vi.fn() },
      resend,
    }))(request({ actorUserId: "attacker" }), context);

    expect(response.status).toBe(400);
    expect(getVerifiedUserId).not.toHaveBeenCalled();
    expect(resend).not.toHaveBeenCalled();
  });

  it("rejects an oversized body before authentication", async () => {
    const getVerifiedUserId = vi.fn();
    const resend = vi.fn();
    const response = await createAdminConfirmationResendPostHandler(() => ({
      appOrigin,
      getVerifiedUserId,
      membershipRepository: { findActiveMembership: vi.fn() },
      resend,
    }))(request({ padding: "x".repeat(1024) }), context);

    expect(response.status).toBe(413);
    expect(getVerifiedUserId).not.toHaveBeenCalled();
    expect(resend).not.toHaveBeenCalled();
  });
});
