import { describe, expect, it, vi } from "vitest";
import { createAdminProductOrderHandler } from "./admin-product-order-handler";

const appOrigin = "https://orders.example.test";
const actorUserId = "c1000000-0000-4000-8000-000000000001";
const storeId = "c3000000-0000-4000-8000-000000000001";
const tenantId = "c2000000-0000-4000-8000-000000000001";
const productIds = [
  "c5000000-0000-4000-8000-000000000002",
  "c5000000-0000-4000-8000-000000000001",
];

function request(body: unknown, origin = appOrigin): Request {
  return new Request(
    `${appOrigin}/api/admin/stores/${storeId}/products/order`,
    {
      body: JSON.stringify(body),
      headers: {
        "content-type": "application/json",
        "idempotency-key": "product-order-001",
        origin,
      },
      method: "PATCH",
    },
  );
}

function options() {
  return {
    appOrigin,
    getVerifiedUserId: vi.fn().mockResolvedValue(actorUserId),
    membershipRepository: {
      findActiveMembership: vi.fn().mockResolvedValue({
        role: "staff" as const,
        storeId,
        tenantId,
        userId: actorUserId,
      }),
    },
    reorder: vi.fn().mockResolvedValue({
      products: productIds.map((id, index) => ({
        displayOrder: index + 1,
        id,
      })),
    }),
  };
}

describe("admin product order handler", () => {
  it("saves a complete order with the verified actor", async () => {
    const dependencies = options();
    const response = await createAdminProductOrderHandler(() => dependencies)(
      request({ productIds }),
      { params: Promise.resolve({ storeId }) },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(dependencies.reorder).toHaveBeenCalledWith({
      actorUserId,
      productIds,
      requestHash: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
      requestId: "product-order-001",
      storeId,
    });
  });

  it("rejects duplicate products before authentication", async () => {
    const dependencies = options();
    const response = await createAdminProductOrderHandler(() => dependencies)(
      request({ productIds: [productIds[0], productIds[0]] }),
      { params: Promise.resolve({ storeId }) },
    );

    expect(response.status).toBe(400);
    expect(dependencies.getVerifiedUserId).not.toHaveBeenCalled();
    expect(dependencies.reorder).not.toHaveBeenCalled();
  });

  it("rejects cross-origin mutations before authentication", async () => {
    const dependencies = options();
    const response = await createAdminProductOrderHandler(() => dependencies)(
      request({ productIds }, "https://attacker.example"),
      { params: Promise.resolve({ storeId }) },
    );

    expect(response.status).toBe(403);
    expect(dependencies.getVerifiedUserId).not.toHaveBeenCalled();
    expect(dependencies.reorder).not.toHaveBeenCalled();
  });

  it("fails closed for an expired session", async () => {
    const dependencies = options();
    dependencies.getVerifiedUserId.mockResolvedValue(null);
    const response = await createAdminProductOrderHandler(() => dependencies)(
      request({ productIds }),
      { params: Promise.resolve({ storeId }) },
    );

    expect(response.status).toBe(401);
    expect(dependencies.reorder).not.toHaveBeenCalled();
  });
});
