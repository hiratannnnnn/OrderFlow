import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { assertSystemAuditActor } from "@/server/audit/audit-actor";
import {
  DELIVERY_STATUSES,
  type DeliveryStatus,
  ORDER_STATUSES,
  type OrderStatus,
  PAYMENT_STATUSES,
  type PaymentStatus,
  PREPARATION_STATUSES,
  type PreparationStatus,
} from "@/server/domain/order-state";
import type {
  CreatedOrder,
  CreateOrderInput,
  OrderRepository,
} from "@/server/orders/order-repository";
import {
  invalidOrderRpcResponse,
  mapOrderRpcError,
} from "@/server/orders/order-rpc-error";

export class SupabaseOrderRepository implements OrderRepository {
  constructor(private readonly client: SupabaseClient<Database>) {}

  async createOrder(input: CreateOrderInput): Promise<CreatedOrder> {
    assertStoreId(input.storeId);
    const operation = "create_order";
    const { data, error } = await this.client.rpc(operation, {
      p_customer_email: input.customerEmail,
      p_customer_name: input.customerName,
      p_customer_phone: input.customerPhone,
      p_delivery_address: input.deliveryAddress,
      p_delivery_address_fingerprint: input.deliveryAddressFingerprint,
      p_delivery_quote_id: input.deliveryQuoteId,
      p_items: input.items.map(
        (item): Json => ({
          product_id: item.productId,
          quantity: item.quantity,
        }),
      ),
      p_order_access_token_expires_at:
        input.orderAccessTokenExpiresAt.toISOString(),
      p_order_access_token_hash: input.orderAccessTokenHash,
      p_payment_provider: input.paymentProvider,
      p_public_reference: input.publicReference,
      p_requested_delivery_at: input.requestedDeliveryAt.toISOString(),
      p_store_id: input.storeId,
    });
    if (error !== null) throw mapOrderRpcError(error, operation);

    const row = data?.[0];
    if (
      row === undefined ||
      row.order_id.length === 0 ||
      row.payment_id.length === 0
    ) {
      throw invalidOrderRpcResponse(operation);
    }
    return { orderId: row.order_id, paymentId: row.payment_id };
  }

  async transitionPreparation(
    input: Parameters<OrderRepository["transitionPreparation"]>[0],
  ): Promise<PreparationStatus> {
    assertStoreId(input.storeId);
    assertActorUserId(input.actorUserId);
    const operation = "transition_order_preparation";
    const { data, error } = await this.client.rpc(operation, {
      p_actor_user_id: input.actorUserId,
      p_order_id: input.orderId,
      p_request_id: input.requestId,
      p_store_id: input.storeId,
      p_target_status: input.targetStatus,
    });
    if (error !== null) throw mapOrderRpcError(error, operation);
    if (!isPreparationStatus(data)) throw invalidOrderRpcResponse(operation);
    return data;
  }

  async transitionDelivery(
    input: Parameters<OrderRepository["transitionDelivery"]>[0],
  ): Promise<DeliveryStatus> {
    assertStoreId(input.storeId);
    assertActorUserId(input.actorUserId);
    const operation = "transition_admin_delivery";
    const { data, error } = await this.client.rpc(operation, {
      p_actor_user_id: input.actorUserId,
      p_order_id: input.orderId,
      p_request_id: input.requestId,
      p_store_id: input.storeId,
      p_target_status: input.targetStatus,
    });
    if (error !== null) throw mapOrderRpcError(error, operation);
    if (!isDeliveryStatus(data)) throw invalidOrderRpcResponse(operation);
    return data;
  }

  async recordPaymentOutcome(
    input: Parameters<OrderRepository["recordPaymentOutcome"]>[0],
  ): Promise<PaymentStatus> {
    assertStoreId(input.storeId);
    assertSystemAuditActor(input.systemActor);
    const operation = "record_payment_outcome";
    const { data, error } = await this.client.rpc(operation, {
      p_outcome: input.outcome,
      p_payment_id: input.paymentId,
      p_provider_event_id: input.providerEventId,
      p_request_id: input.requestId,
      p_store_id: input.storeId,
      p_system_actor: input.systemActor,
    });
    if (error !== null) throw mapOrderRpcError(error, operation);
    if (!isPaymentStatus(data)) throw invalidOrderRpcResponse(operation);
    return data;
  }

  async confirmOrder(
    input: Parameters<OrderRepository["confirmOrder"]>[0],
  ): Promise<OrderStatus> {
    return this.transitionOrder("confirm_order", input);
  }

  async completeOrder(
    input: Parameters<OrderRepository["completeOrder"]>[0],
  ): Promise<OrderStatus> {
    return this.transitionOrder("complete_order", input);
  }

  private async transitionOrder(
    operation: "confirm_order" | "complete_order",
    input: {
      storeId: string;
      orderId: string;
      requestId: string;
      systemActor: Parameters<
        OrderRepository["confirmOrder"]
      >[0]["systemActor"];
    },
  ): Promise<OrderStatus> {
    assertStoreId(input.storeId);
    assertSystemAuditActor(input.systemActor);
    const { data, error } = await this.client.rpc(operation, {
      p_order_id: input.orderId,
      p_request_id: input.requestId,
      p_store_id: input.storeId,
      p_system_actor: input.systemActor,
    });
    if (error !== null) throw mapOrderRpcError(error, operation);
    if (!isOrderStatus(data)) throw invalidOrderRpcResponse(operation);
    return data;
  }
}

function assertStoreId(storeId: string): void {
  if (storeId.length === 0) throw new TypeError("storeId must not be empty");
}

function assertActorUserId(actorUserId: string): void {
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      actorUserId,
    )
  ) {
    throw new TypeError("actorUserId must be a UUID");
  }
}

function isPreparationStatus(value: unknown): value is PreparationStatus {
  return PREPARATION_STATUSES.includes(value as PreparationStatus);
}

function isDeliveryStatus(value: unknown): value is DeliveryStatus {
  return DELIVERY_STATUSES.includes(value as DeliveryStatus);
}

function isPaymentStatus(value: unknown): value is PaymentStatus {
  return PAYMENT_STATUSES.includes(value as PaymentStatus);
}

function isOrderStatus(value: unknown): value is OrderStatus {
  return ORDER_STATUSES.includes(value as OrderStatus);
}
