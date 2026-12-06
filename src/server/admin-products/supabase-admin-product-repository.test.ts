import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { Database } from "@/lib/supabase/database.types";
import { SupabaseAdminProductRepository } from "./supabase-admin-product-repository";

const actorUserId = "c1000000-0000-4000-8000-000000000001";
const storeId = "c3000000-0000-4000-8000-000000000001";
const taxRuleId = "c4000000-0000-4000-8000-000000000001";
const productId = "c5000000-0000-4000-8000-000000000001";
const timestamp = "2026-08-29T00:00:00+00:00";
const product = {
  availability_status: "available",
  content_quantity: 6,
  created_at: timestamp,
  current_price: {
    amount: 1200,
    currency: "JPY",
    effective_from: timestamp,
    tax_rate_basis_points: 1000,
    tax_rule_id: taxRuleId,
  },
  description: "Description",
  display_order: 1,
  id: productId,
  image_path: null,
  name: "Product",
  publication_status: "published",
  updated_at: timestamp,
};

function repositoryWith(
  data: unknown,
  error: { message: string } | null = null,
) {
  const rpc = vi.fn().mockResolvedValue({ data, error });
  const client = { rpc } as unknown as SupabaseClient<Database>;
  return { repository: new SupabaseAdminProductRepository(client), rpc };
}

describe("SupabaseAdminProductRepository", () => {
  it("maps the membership-scoped catalog", async () => {
    const { repository, rpc } = repositoryWith({
      products: [product],
      tax_rules: [{ code: "standard", id: taxRuleId, rate_basis_points: 1000 }],
    });

    const result = await repository.list(storeId);

    expect(rpc).toHaveBeenCalledWith("list_admin_products", {
      p_store_id: storeId,
    });
    expect(result.products[0]).toMatchObject({
      currentPrice: { amount: 1200, taxRuleId },
      id: productId,
    });
  });

  it("passes every trusted mutation field to the save RPC", async () => {
    const { repository, rpc } = repositoryWith(product);

    await repository.save({
      actorUserId,
      amount: 1200,
      availabilityStatus: "available",
      contentQuantity: 6,
      description: "Description",
      displayOrder: 1,
      name: "Product",
      productId,
      publicationStatus: "published",
      requestHash: "h".repeat(43),
      requestId: "product-request-001",
      storeId,
      taxRuleId,
    });

    expect(rpc).toHaveBeenCalledWith("save_admin_product", {
      p_actor_user_id: actorUserId,
      p_amount: 1200,
      p_availability_status: "available",
      p_content_quantity: 6,
      p_description: "Description",
      p_display_order: 1,
      p_name: "Product",
      p_product_id: productId,
      p_publication_status: "published",
      p_request_hash: "h".repeat(43),
      p_request_id: "product-request-001",
      p_store_id: storeId,
      p_tax_rule_id: taxRuleId,
    });
  });

  it("passes the complete product order to the reorder RPC", async () => {
    const orderedProductIds = [
      productId,
      "c5000000-0000-4000-8000-000000000002",
    ];
    const { repository, rpc } = repositoryWith({
      products: orderedProductIds.map((id, index) => ({
        display_order: index + 1,
        id,
      })),
    });

    await expect(
      repository.reorder({
        actorUserId,
        productIds: orderedProductIds,
        requestHash: "r".repeat(43),
        requestId: "product-order-001",
        storeId,
      }),
    ).resolves.toEqual({
      products: orderedProductIds.map((id, index) => ({
        displayOrder: index + 1,
        id,
      })),
    });
    expect(rpc).toHaveBeenCalledWith("reorder_admin_products", {
      p_actor_user_id: actorUserId,
      p_product_ids: orderedProductIds,
      p_request_hash: "r".repeat(43),
      p_request_id: "product-order-001",
      p_store_id: storeId,
    });
  });

  it("maps a stale product catalog to a retryable conflict", async () => {
    const { repository } = repositoryWith(null, {
      message: "PRODUCT_ORDER_STALE",
    });

    await expect(
      repository.reorder({
        actorUserId,
        productIds: [productId],
        requestHash: "r".repeat(43),
        requestId: "product-order-002",
        storeId,
      }),
    ).rejects.toMatchObject({ code: "PRODUCT_ORDER_STALE", status: 409 });
  });

  it.each([
    ["ADMIN_ACTOR_FORBIDDEN", 403],
    ["PRODUCT_NOT_FOUND", 404],
    ["IDEMPOTENCY_KEY_REUSED", 409],
    ["TAX_RULE_NOT_AVAILABLE", 422],
    ["unexpected", 500],
  ] as const)("maps %s errors", async (message, status) => {
    const { repository } = repositoryWith(null, { message });

    await expect(repository.list(storeId)).rejects.toMatchObject({ status });
  });
});
