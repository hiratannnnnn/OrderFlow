import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { AppError } from "@/lib/errors/app-error";
import type { Database } from "@/lib/supabase/database.types";
import { SupabaseOrderStatusRepository } from "./supabase-order-status-repository";

const payload = {
  created_at: "2026-08-26T00:00:00+00:00",
  currency: "JPY",
  delivery_fee: 1_000,
  delivery_status: "not_requested",
  estimated_dropoff_at: null,
  estimated_pickup_at: null,
  items: [
    {
      line_total: 500,
      name: "Cream puff",
      options: [{ name: "cream", value: "vanilla" }],
      quantity: 1,
      unit_price: 500,
    },
  ],
  order_status: "pending_payment",
  payment_status: "pending",
  preparation_status: "not_started",
  public_reference: "ord_123456789012345678",
  requested_delivery_at: "2026-08-26T03:00:00+00:00",
  store_slug: "test-store",
  subtotal: 500,
  tax_total: 37,
  total: 1_500,
};

describe("SupabaseOrderStatusRepository", () => {
  it("maps the token-scoped RPC payload to the customer contract", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: payload, error: null });
    const repository = new SupabaseOrderStatusRepository({
      rpc,
    } as unknown as SupabaseClient<Database>);

    await expect(
      repository.findByAccess({
        publicReference: "ord_123456789012345678",
        tokenHash: "h".repeat(43),
      }),
    ).resolves.toMatchObject({
      delivery: { status: "not_requested" },
      items: [
        {
          lineTotal: 500,
          name: "Cream puff",
          options: [{ name: "cream", value: "vanilla" }],
          quantity: 1,
          unitPrice: 500,
        },
      ],
      paymentStatus: "pending",
      publicReference: "ord_123456789012345678",
      storeSlug: "test-store",
      total: 1_500,
    });
    expect(rpc).toHaveBeenCalledWith("get_order_status", {
      p_public_reference: "ord_123456789012345678",
      p_token_hash: "h".repeat(43),
    });
  });

  it("maps missing orders and invalid tokens to the same public error", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { message: "ORDER_ACCESS_DENIED" },
    });
    const repository = new SupabaseOrderStatusRepository({
      rpc,
    } as unknown as SupabaseClient<Database>);

    await expect(
      repository.findByAccess({
        publicReference: "ord_123456789012345678",
        tokenHash: "x".repeat(43),
      }),
    ).rejects.toMatchObject({
      code: "ORDER_NOT_FOUND",
      status: 404,
    } satisfies Partial<AppError>);
  });
});
