import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/lib/supabase/database.types";
import {
  DELIVERY_REQUEST_STATUSES,
  type DeliveryRequestRepository,
  type DeliveryRequestReservation,
} from "./delivery-request-repository";
import {
  invalidOrderRpcResponse,
  mapOrderRpcError,
} from "@/server/orders/order-rpc-error";

const reservationSchema = z
  .object({
    operation_id: z.uuid(),
    should_execute: z.boolean(),
    status: z.enum(DELIVERY_REQUEST_STATUSES),
  })
  .strict();

export class SupabaseDeliveryRequestRepository
  implements DeliveryRequestRepository
{
  constructor(private readonly client: SupabaseClient<Database>) {}

  async reserve(
    input: Parameters<DeliveryRequestRepository["reserve"]>[0],
  ): Promise<DeliveryRequestReservation> {
    const operation = "reserve_admin_delivery_request";
    const { data, error } = await this.client.rpc(operation, {
      p_actor_user_id: input.actorUserId,
      p_idempotency_key: input.idempotencyKey,
      p_order_id: input.orderId,
      p_provider: input.provider,
      p_store_id: input.storeId,
    });
    if (error !== null) throw mapOrderRpcError(error, operation);
    const parsed = reservationSchema.safeParse(data);
    if (!parsed.success) throw invalidOrderRpcResponse(operation);
    return {
      operationId: parsed.data.operation_id,
      shouldExecute: parsed.data.should_execute,
      status: parsed.data.status,
    };
  }

  async succeed(
    input: Parameters<DeliveryRequestRepository["succeed"]>[0],
  ): Promise<"succeeded"> {
    const operation = "succeed_admin_delivery_request";
    const { data, error } = await this.client.rpc(operation, {
      p_actor_user_id: input.actorUserId,
      p_currency: input.currency,
      p_delivery_fee: input.deliveryFee,
      p_estimated_dropoff_at: nullableTimestamp(input.estimatedDropoffAt),
      p_estimated_pickup_at: nullableTimestamp(input.estimatedPickupAt),
      p_operation_id: input.operationId,
      p_provider_delivery_id: input.providerDeliveryId,
      p_provider_quote_id: input.providerQuoteId,
      p_request_id: input.requestId,
      p_store_id: input.storeId,
    });
    if (error !== null) throw mapOrderRpcError(error, operation);
    if (data !== "succeeded") throw invalidOrderRpcResponse(operation);
    return data;
  }

  async fail(
    input: Parameters<DeliveryRequestRepository["fail"]>[0],
  ): Promise<"ambiguous" | "rejected"> {
    const operation = "fail_admin_delivery_request";
    const { data, error } = await this.client.rpc(operation, {
      p_actor_user_id: input.actorUserId,
      p_failure_code: input.failureCode,
      p_operation_id: input.operationId,
      p_outcome: input.outcome,
      p_request_id: input.requestId,
      p_store_id: input.storeId,
    });
    if (error !== null) throw mapOrderRpcError(error, operation);
    if (data !== "ambiguous" && data !== "rejected") {
      throw invalidOrderRpcResponse(operation);
    }
    return data;
  }
}

// PostgreSQL accepts null for these parameters, while generated RPC argument
// types cannot express parameter nullability.
function nullableTimestamp(value: Date | null): string {
  return value?.toISOString() ?? (null as unknown as string);
}
