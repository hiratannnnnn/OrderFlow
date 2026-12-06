import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { Database } from "@/lib/supabase/database.types";
import { SupabaseAdminOrderRepository } from "./supabase-admin-order-repository";

const storeId = "b3000000-0000-4000-8000-000000000001";
const orderId = "b6000000-0000-4000-8000-000000000001";
const createdAt = "2026-08-27T07:00:00+00:00";
const summary = {
  created_at: createdAt,
  currency: "JPY",
  customer_name: "Older Customer",
  delivery_status: "delivery_requested",
  id: orderId,
  order_status: "confirmed",
  payment_status: "paid",
  preparation_status: "preparing",
  public_reference: "ord_admin_orders_00001",
  requested_delivery_at: "2026-08-27T10:00:00+00:00",
  total: 1800,
  total_quantity: 2,
};

function repositoryWith(
  data: unknown,
  error: { message: string } | null = null,
) {
  const rpc = vi.fn().mockResolvedValue({ data, error });
  const client = { rpc } as unknown as SupabaseClient<Database>;
  return { repository: new SupabaseAdminOrderRepository(client), rpc };
}

describe("SupabaseAdminOrderRepository", () => {
  it("maps a list and passes filters plus the decoded keyset cursor", async () => {
    const { repository, rpc } = repositoryWith({
      next_cursor: { created_at: createdAt, id: orderId },
      orders: [summary],
    });

    const result = await repository.list({
      before: { createdAt, id: orderId },
      limit: 20,
      orderStatus: "confirmed",
      preparationStatus: "preparing",
      storeId,
    });

    expect(rpc).toHaveBeenCalledWith("list_admin_orders", {
      p_before_created_at: createdAt,
      p_before_id: orderId,
      p_limit: 20,
      p_order_status: "confirmed",
      p_preparation_status: "preparing",
      p_store_id: storeId,
    });
    expect(result.orders[0]).toMatchObject({
      customerName: "Older Customer",
      deliveryStatus: "delivery_requested",
      id: orderId,
    });
    expect(result.nextCursor).toEqual({ createdAt, id: orderId });
  });

  it("maps the allowlisted fulfillment detail", async () => {
    const { delivery_status: _listOnlyDeliveryStatus, ...detailSummary } =
      summary;
    const { repository } = repositoryWith({
      ...detailSummary,
      created_at: createdAt,
      customer_email: "older@example.invalid",
      customer_phone: "+819000000001",
      delivery: {
        estimated_dropoff_at: "2026-08-27T10:00:00+00:00",
        estimated_pickup_at: "2026-08-27T09:30:00+00:00",
        failure_code: null,
        status: "delivery_requested",
      },
      delivery_address: {
        city: "藤井寺市",
        countryCode: "JP",
        postalCode: "5830000",
        state: "大阪府",
        streetAddress: ["まぼろし町2-2"],
      },
      delivery_fee: 800,
      items: [
        {
          id: "b7000000-0000-4000-8000-000000000001",
          line_total: 1000,
          name: "Admin cream puff",
          options: [{ name: "cream", value: "vanilla" }],
          quantity: 2,
          tax_amount: 80,
          tax_rate_basis_points: 800,
          unit_price: 500,
        },
      ],
      subtotal: 1000,
      tax_total: 80,
      updated_at: createdAt,
    });

    const result = await repository.find({ orderId, storeId });

    expect(result).toMatchObject({
      customerEmail: "older@example.invalid",
      deliveryAddress: { countryCode: "JP" },
      items: [{ name: "Admin cream puff", taxAmount: 80 }],
    });
    expect(result).not.toHaveProperty("providerCheckoutId");
  });

  it.each([
    ["list", "STORE_ACCESS_DENIED", 403],
    ["find", "ORDER_NOT_FOUND", 404],
  ] as const)(
    "maps %s RPC business errors",
    async (method, message, status) => {
      const { repository } = repositoryWith(null, { message });

      const promise =
        method === "list"
          ? repository.list({
              before: null,
              limit: 20,
              orderStatus: null,
              preparationStatus: null,
              storeId,
            })
          : repository.find({ orderId, storeId });

      await expect(promise).rejects.toMatchObject({ status });
    },
  );

  it("rejects an unexpected DB payload", async () => {
    const { repository } = repositoryWith({ orders: "not-an-array" });

    await expect(
      repository.list({
        before: null,
        limit: 20,
        orderStatus: null,
        preparationStatus: null,
        storeId,
      }),
    ).rejects.toMatchObject({ code: "DATABASE_RESPONSE_INVALID" });
  });
});
