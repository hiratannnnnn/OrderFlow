import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { AppError } from "@/lib/errors/app-error";
import type { Database } from "@/lib/supabase/database.types";
import type { CreateOrderInput } from "./order-repository";
import { SupabaseOrderRepository } from "./supabase-order-repository";

const actorUserId = "81000000-0000-4000-8000-000000000001";
const fictionalDeliveryAddress = {
  city: "藤井寺市",
  countryCode: "JP",
  postalCode: "5830000",
  state: "大阪府",
  streetAddress: ["まぼろし町2-2"],
};

function createClientMock() {
  const rpc = vi.fn();
  return {
    client: { rpc } as unknown as SupabaseClient<Database>,
    rpc,
  };
}

const createInput: CreateOrderInput = {
  customerEmail: "customer@example.invalid",
  customerName: "Customer",
  customerPhone: "+810000000003",
  deliveryAddress: fictionalDeliveryAddress,
  deliveryAddressFingerprint: "a".repeat(43),
  deliveryQuoteId: "quote-1",
  items: [
    {
      productId: "product-1",
      quantity: 2,
    },
  ],
  orderAccessTokenExpiresAt: new Date("2026-08-27T00:00:00.000Z"),
  orderAccessTokenHash: "t".repeat(43),
  paymentProvider: "stripe",
  publicReference: "public-reference-1",
  requestedDeliveryAt: new Date("2026-08-26T03:00:00.000Z"),
  storeId: "store-1",
};

describe("SupabaseOrderRepository", () => {
  it("maps order creation input to the trusted RPC contract", async () => {
    const { client, rpc } = createClientMock();
    rpc.mockResolvedValue({
      data: [{ order_id: "order-1", payment_id: "payment-1" }],
      error: null,
    });
    const repository = new SupabaseOrderRepository(client);

    await expect(repository.createOrder(createInput)).resolves.toEqual({
      orderId: "order-1",
      paymentId: "payment-1",
    });
    expect(rpc).toHaveBeenCalledWith("create_order", {
      p_customer_email: "customer@example.invalid",
      p_customer_name: "Customer",
      p_customer_phone: "+810000000003",
      p_delivery_address: fictionalDeliveryAddress,
      p_delivery_address_fingerprint: "a".repeat(43),
      p_delivery_quote_id: "quote-1",
      p_items: [
        {
          product_id: "product-1",
          quantity: 2,
        },
      ],
      p_order_access_token_expires_at: "2026-08-27T00:00:00.000Z",
      p_order_access_token_hash: "t".repeat(43),
      p_payment_provider: "stripe",
      p_public_reference: "public-reference-1",
      p_requested_delivery_at: "2026-08-26T03:00:00.000Z",
      p_store_id: "store-1",
    });
  });

  it("passes the store boundary to every state transition RPC", async () => {
    const { client, rpc } = createClientMock();
    rpc
      .mockResolvedValueOnce({ data: "preparing", error: null })
      .mockResolvedValueOnce({ data: "picked_up", error: null })
      .mockResolvedValueOnce({ data: "paid", error: null })
      .mockResolvedValueOnce({ data: "confirmed", error: null })
      .mockResolvedValueOnce({ data: "completed", error: null });
    const repository = new SupabaseOrderRepository(client);

    await repository.transitionPreparation({
      actorUserId,
      orderId: "order-1",
      requestId: "request-prep-1",
      storeId: "store-1",
      targetStatus: "preparing",
    });
    await repository.transitionDelivery({
      actorUserId,
      orderId: "order-1",
      requestId: "request-delivery-1",
      storeId: "store-1",
      targetStatus: "picked_up",
    });
    await repository.recordPaymentOutcome({
      systemActor: "webhook:payment_provider",
      outcome: "paid",
      paymentId: "payment-1",
      providerEventId: "event-1",
      requestId: "request-payment-1",
      storeId: "store-1",
    });
    await repository.confirmOrder({
      systemActor: "webhook:payment_provider",
      orderId: "order-1",
      requestId: "request-confirm-1",
      storeId: "store-1",
    });
    await repository.completeOrder({
      systemActor: "webhook:delivery_provider",
      orderId: "order-1",
      requestId: "request-complete-1",
      storeId: "store-1",
    });

    expect(rpc.mock.calls.map(([, args]) => args)).toEqual([
      expect.objectContaining({
        p_actor_user_id: actorUserId,
        p_store_id: "store-1",
      }),
      expect.objectContaining({
        p_actor_user_id: actorUserId,
        p_store_id: "store-1",
        p_target_status: "picked_up",
      }),
      expect.objectContaining({
        p_store_id: "store-1",
        p_system_actor: "webhook:payment_provider",
      }),
      expect.objectContaining({
        p_store_id: "store-1",
        p_system_actor: "webhook:payment_provider",
      }),
      expect.objectContaining({
        p_store_id: "store-1",
        p_system_actor: "webhook:delivery_provider",
      }),
    ]);
  });

  it("rejects a missing store boundary before querying Supabase", async () => {
    const { client, rpc } = createClientMock();
    const repository = new SupabaseOrderRepository(client);

    await expect(
      repository.confirmOrder({
        orderId: "order-1",
        requestId: "request-confirm-1",
        storeId: "",
        systemActor: "webhook:payment_provider",
      }),
    ).rejects.toThrow("storeId must not be empty");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("maps known database conflicts without leaking the raw error", async () => {
    const { client, rpc } = createClientMock();
    rpc.mockResolvedValue({
      data: null,
      error: { message: "DELIVERY_QUOTE_ALREADY_USED" },
    });
    const repository = new SupabaseOrderRepository(client);

    await expect(repository.createOrder(createInput)).rejects.toMatchObject({
      code: "DELIVERY_QUOTE_ALREADY_USED",
      details: { operation: "create_order" },
      status: 409,
    } satisfies Partial<AppError>);
  });

  it("maps unmet preparation prerequisites to a state conflict", async () => {
    const { client, rpc } = createClientMock();
    rpc.mockResolvedValue({
      data: null,
      error: { message: "ORDER_PREPARATION_PREREQUISITE_NOT_MET" },
    });
    const repository = new SupabaseOrderRepository(client);

    await expect(
      repository.transitionPreparation({
        actorUserId,
        orderId: "order-1",
        requestId: "request-prep-conflict",
        storeId: "store-1",
        targetStatus: "preparing",
      }),
    ).rejects.toMatchObject({
      code: "ORDER_PREPARATION_PREREQUISITE_NOT_MET",
      details: { operation: "transition_order_preparation" },
      status: 409,
    } satisfies Partial<AppError>);
  });

  it("maps unmet delivery prerequisites to a state conflict", async () => {
    const { client, rpc } = createClientMock();
    rpc.mockResolvedValue({
      data: null,
      error: { message: "ORDER_DELIVERY_PREREQUISITE_NOT_MET" },
    });
    const repository = new SupabaseOrderRepository(client);

    await expect(
      repository.transitionDelivery({
        actorUserId,
        orderId: "order-1",
        requestId: "request-delivery-conflict",
        storeId: "store-1",
        targetStatus: "picked_up",
      }),
    ).rejects.toMatchObject({
      code: "ORDER_DELIVERY_PREREQUISITE_NOT_MET",
      details: { operation: "transition_admin_delivery" },
      status: 409,
    } satisfies Partial<AppError>);
  });

  it("maps a membership revoked during the operation to forbidden", async () => {
    const { client, rpc } = createClientMock();
    rpc.mockResolvedValue({
      data: null,
      error: { message: "ADMIN_ACTOR_FORBIDDEN" },
    });
    const repository = new SupabaseOrderRepository(client);

    await expect(
      repository.transitionPreparation({
        actorUserId,
        orderId: "order-1",
        requestId: "request-prep-forbidden",
        storeId: "store-1",
        targetStatus: "preparing",
      }),
    ).rejects.toMatchObject({
      code: "ADMIN_ACTOR_FORBIDDEN",
      status: 403,
    } satisfies Partial<AppError>);
  });

  it("rejects a malformed human actor before querying Supabase", async () => {
    const { client, rpc } = createClientMock();
    const repository = new SupabaseOrderRepository(client);

    await expect(
      repository.transitionPreparation({
        actorUserId: "client-supplied-user",
        orderId: "order-1",
        requestId: "request-prep-invalid-actor",
        storeId: "store-1",
        targetStatus: "preparing",
      }),
    ).rejects.toThrow("actorUserId must be a UUID");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rejects malformed RPC responses at the repository boundary", async () => {
    const { client, rpc } = createClientMock();
    rpc.mockResolvedValue({ data: [], error: null });
    const repository = new SupabaseOrderRepository(client);

    await expect(repository.createOrder(createInput)).rejects.toMatchObject({
      code: "DATABASE_RESPONSE_INVALID",
      status: 500,
    } satisfies Partial<AppError>);
  });
});
