import { describe, expect, it, vi } from "vitest";
import { createAdminProductSaveHandler } from "./admin-product-save-handler";
import { createAdminProductsGetHandler } from "./admin-products-get-handler";

const appOrigin = "https://orders.example.test";
const actorUserId = "c1000000-0000-4000-8000-000000000001";
const storeId = "c3000000-0000-4000-8000-000000000001";
const tenantId = "c2000000-0000-4000-8000-000000000001";
const productId = "c5000000-0000-4000-8000-000000000001";
const taxRuleId = "c4000000-0000-4000-8000-000000000001";
const membership = {
  role: "staff" as const,
  storeId,
  tenantId,
  userId: actorUserId,
};
const product = {
  availabilityStatus: "available" as const,
  contentQuantity: 6,
  createdAt: "2026-08-28T00:00:00+00:00",
  currentPrice: {
    amount: 1200,
    currency: "JPY" as const,
    effectiveFrom: "2026-08-28T00:00:00+00:00",
    taxRateBasisPoints: 1000,
    taxRuleId,
  },
  description: "Description",
  displayOrder: 1,
  id: productId,
  imagePath: null,
  name: "Product",
  publicationStatus: "published" as const,
  updatedAt: "2026-08-28T00:00:00+00:00",
};
const input = {
  amount: 1200,
  availabilityStatus: "available",
  contentQuantity: 6,
  description: "Description",
  displayOrder: 1,
  name: "Product",
  publicationStatus: "published",
  taxRuleId,
};

function mutationRequest(body: unknown): Request {
  return new Request(`${appOrigin}/api/admin/stores/${storeId}/products`, {
    body: JSON.stringify(body),
    headers: {
      "content-type": "application/json",
      "idempotency-key": "product-request-001",
      origin: appOrigin,
    },
    method: "POST",
  });
}

describe("admin product list handler", () => {
  it("returns the membership-scoped catalog without caching", async () => {
    const list = vi
      .fn()
      .mockResolvedValue({ products: [product], taxRules: [] });
    const response = await createAdminProductsGetHandler(() => ({
      getVerifiedUserId: vi.fn().mockResolvedValue(actorUserId),
      list,
      membershipRepository: {
        findActiveMembership: vi.fn().mockResolvedValue(membership),
      },
    }))(new Request(`${appOrigin}/api/admin/stores/${storeId}/products`), {
      params: Promise.resolve({ storeId }),
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(list).toHaveBeenCalledWith(storeId);
  });

  it("returns 401 before listing for an expired session", async () => {
    const list = vi.fn();
    const response = await createAdminProductsGetHandler(() => ({
      getVerifiedUserId: vi.fn().mockResolvedValue(null),
      list,
      membershipRepository: { findActiveMembership: vi.fn() },
    }))(new Request(`${appOrigin}/api/admin/stores/${storeId}/products`), {
      params: Promise.resolve({ storeId }),
    });

    expect(response.status).toBe(401);
    expect(list).not.toHaveBeenCalled();
  });
});

describe("admin product save handler", () => {
  it("creates a product with the verified actor and request hash", async () => {
    const save = vi.fn().mockResolvedValue(product);
    const response = await createAdminProductSaveHandler("create", () => ({
      appOrigin,
      getVerifiedUserId: vi.fn().mockResolvedValue(actorUserId),
      membershipRepository: {
        findActiveMembership: vi.fn().mockResolvedValue(membership),
      },
      save,
    }))(mutationRequest(input), {
      params: Promise.resolve({ storeId }),
    });

    expect(response.status).toBe(201);
    expect(save).toHaveBeenCalledWith({
      actorUserId,
      ...input,
      productId: null,
      requestHash: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
      requestId: "product-request-001",
      storeId,
    });
  });

  it("passes the route product ID to updates", async () => {
    const save = vi.fn().mockResolvedValue(product);
    const response = await createAdminProductSaveHandler("update", () => ({
      appOrigin,
      getVerifiedUserId: vi.fn().mockResolvedValue(actorUserId),
      membershipRepository: {
        findActiveMembership: vi.fn().mockResolvedValue(membership),
      },
      save,
    }))(mutationRequest(input), {
      params: Promise.resolve({ productId, storeId }),
    });

    expect(response.status).toBe(200);
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ actorUserId, productId, storeId }),
    );
  });

  it("rejects unknown fields before authentication", async () => {
    const getVerifiedUserId = vi.fn();
    const save = vi.fn();
    const response = await createAdminProductSaveHandler("create", () => ({
      appOrigin,
      getVerifiedUserId,
      membershipRepository: { findActiveMembership: vi.fn() },
      save,
    }))(mutationRequest({ ...input, actorUserId: "attacker" }), {
      params: Promise.resolve({ storeId }),
    });

    expect(response.status).toBe(400);
    expect(getVerifiedUserId).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });

  it("rejects cross-origin mutations before authentication", async () => {
    const getVerifiedUserId = vi.fn();
    const request = mutationRequest(input);
    request.headers.set("origin", "https://attacker.example");
    const response = await createAdminProductSaveHandler("create", () => ({
      appOrigin,
      getVerifiedUserId,
      membershipRepository: { findActiveMembership: vi.fn() },
      save: vi.fn(),
    }))(request, { params: Promise.resolve({ storeId }) });

    expect(response.status).toBe(403);
    expect(getVerifiedUserId).not.toHaveBeenCalled();
  });
});
