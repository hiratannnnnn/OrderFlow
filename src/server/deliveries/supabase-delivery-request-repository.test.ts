import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { Database } from "@/lib/supabase/database.types";
import { SupabaseDeliveryRequestRepository } from "./supabase-delivery-request-repository";

const actorUserId = "71100000-0000-4000-8000-000000000001";
const operationId = "75000000-0000-4000-8000-000000000001";
const orderId = "74000000-0000-4000-8000-000000000001";
const storeId = "72000000-0000-4000-8000-000000000001";

function repositoryWith(
  data: unknown,
  error: { message: string } | null = null,
) {
  const rpc = vi.fn().mockResolvedValue({ data, error });
  return {
    repository: new SupabaseDeliveryRequestRepository({
      rpc,
    } as unknown as SupabaseClient<Database>),
    rpc,
  };
}

describe("SupabaseDeliveryRequestRepository", () => {
  it("maps a provider execution reservation without dropping actor or store scope", async () => {
    const { repository, rpc } = repositoryWith({
      operation_id: operationId,
      should_execute: true,
      status: "reserved",
    });

    await expect(
      repository.reserve({
        actorUserId,
        idempotencyKey: "delivery-request-001",
        orderId,
        provider: "uber_direct",
        storeId,
      }),
    ).resolves.toEqual({
      operationId,
      shouldExecute: true,
      status: "reserved",
    });
    expect(rpc).toHaveBeenCalledWith("reserve_admin_delivery_request", {
      p_actor_user_id: actorUserId,
      p_idempotency_key: "delivery-request-001",
      p_order_id: orderId,
      p_provider: "uber_direct",
      p_store_id: storeId,
    });
  });

  it("passes a complete provider result, including absent ETA values", async () => {
    const { repository, rpc } = repositoryWith("succeeded");

    await expect(
      repository.succeed({
        actorUserId,
        currency: "JPY",
        deliveryFee: 875,
        estimatedDropoffAt: null,
        estimatedPickupAt: new Date("2026-09-02T00:20:00.000Z"),
        operationId,
        providerDeliveryId: "del_external_1",
        providerQuoteId: "dqt_new",
        requestId: "delivery-success-001",
        storeId,
      }),
    ).resolves.toBe("succeeded");
    expect(rpc).toHaveBeenCalledWith("succeed_admin_delivery_request", {
      p_actor_user_id: actorUserId,
      p_currency: "JPY",
      p_delivery_fee: 875,
      p_estimated_dropoff_at: null,
      p_estimated_pickup_at: "2026-09-02T00:20:00.000Z",
      p_operation_id: operationId,
      p_provider_delivery_id: "del_external_1",
      p_provider_quote_id: "dqt_new",
      p_request_id: "delivery-success-001",
      p_store_id: storeId,
    });
  });

  it("records ambiguous and rejected outcomes without accepting arbitrary states", async () => {
    const { repository, rpc } = repositoryWith("ambiguous");

    await expect(
      repository.fail({
        actorUserId,
        failureCode: "PROVIDER_RESULT_UNKNOWN",
        operationId,
        outcome: "ambiguous",
        requestId: "delivery-unknown-001",
        storeId,
      }),
    ).resolves.toBe("ambiguous");
    expect(rpc).toHaveBeenCalledWith("fail_admin_delivery_request", {
      p_actor_user_id: actorUserId,
      p_failure_code: "PROVIDER_RESULT_UNKNOWN",
      p_operation_id: operationId,
      p_outcome: "ambiguous",
      p_request_id: "delivery-unknown-001",
      p_store_id: storeId,
    });
  });

  it.each([
    [{ operation_id: operationId, should_execute: "yes", status: "reserved" }],
    [{ operation_id: "not-a-uuid", should_execute: true, status: "reserved" }],
    [{ operation_id: operationId, should_execute: true, status: "unknown" }],
    ["not-an-object"],
  ])("rejects malformed reservation payloads", async (data) => {
    const { repository } = repositoryWith(data);

    await expect(
      repository.reserve({
        actorUserId,
        idempotencyKey: "delivery-request-002",
        orderId,
        provider: "uber_direct",
        storeId,
      }),
    ).rejects.toMatchObject({ code: "DATABASE_RESPONSE_INVALID", status: 500 });
  });

  it.each([
    ["ADMIN_ACTOR_FORBIDDEN", 403],
    ["DELIVERY_REQUEST_NOT_FOUND", 404],
    ["DELIVERY_REQUEST_RESULT_INVALID", 422],
    ["DELIVERY_REQUEST_ALREADY_RESERVED", 409],
    ["unexpected", 500],
  ])("maps %s without leaking raw DB failures", async (message, status) => {
    const { repository } = repositoryWith(null, { message });

    await expect(
      repository.reserve({
        actorUserId,
        idempotencyKey: "delivery-request-003",
        orderId,
        provider: "uber_direct",
        storeId,
      }),
    ).rejects.toMatchObject({ status });
  });
});
