import type { Json } from "@/lib/supabase/database.types";
import type { SystemAuditActor } from "@/server/audit/audit-actor";
import type {
  DeliveryStatus,
  OrderStatus,
  PaymentOutcome,
  PaymentStatus,
  PreparationStatus,
} from "@/server/domain/order-state";
export type CreateOrderItemInput = Readonly<{
  productId: string;
  quantity: number;
}>;

export type CreateOrderInput = Readonly<{
  storeId: string;
  deliveryQuoteId: string;
  publicReference: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  deliveryAddress: Json;
  deliveryAddressFingerprint: string;
  requestedDeliveryAt: Date;
  items: readonly CreateOrderItemInput[];
  paymentProvider: string;
  orderAccessTokenHash: string;
  orderAccessTokenExpiresAt: Date;
}>;

export type CreatedOrder = Readonly<{
  orderId: string;
  paymentId: string;
}>;

export interface OrderRepository {
  createOrder(input: CreateOrderInput): Promise<CreatedOrder>;
  transitionPreparation(input: {
    actorUserId: string;
    storeId: string;
    orderId: string;
    targetStatus: PreparationStatus;
    requestId: string;
  }): Promise<PreparationStatus>;
  transitionDelivery(input: {
    actorUserId: string;
    storeId: string;
    orderId: string;
    targetStatus: Extract<DeliveryStatus, "picked_up" | "delivered">;
    requestId: string;
  }): Promise<DeliveryStatus>;
  recordPaymentOutcome(input: {
    storeId: string;
    paymentId: string;
    outcome: PaymentOutcome;
    providerEventId: string;
    requestId: string;
    systemActor: SystemAuditActor;
  }): Promise<PaymentStatus>;
  confirmOrder(input: {
    storeId: string;
    orderId: string;
    requestId: string;
    systemActor: SystemAuditActor;
  }): Promise<OrderStatus>;
  completeOrder(input: {
    storeId: string;
    orderId: string;
    requestId: string;
    systemActor: SystemAuditActor;
  }): Promise<OrderStatus>;
}
