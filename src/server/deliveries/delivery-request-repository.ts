export const DELIVERY_REQUEST_STATUSES = [
  "reserved",
  "succeeded",
  "rejected",
  "ambiguous",
] as const;

export type DeliveryRequestStatus = (typeof DELIVERY_REQUEST_STATUSES)[number];

export type DeliveryRequestReservation = Readonly<{
  operationId: string;
  shouldExecute: boolean;
  status: DeliveryRequestStatus;
}>;

export interface DeliveryRequestRepository {
  reserve(input: {
    actorUserId: string;
    idempotencyKey: string;
    orderId: string;
    provider: string;
    storeId: string;
  }): Promise<DeliveryRequestReservation>;
  succeed(input: {
    actorUserId: string;
    currency: string;
    deliveryFee: number;
    estimatedDropoffAt: Date | null;
    estimatedPickupAt: Date | null;
    operationId: string;
    providerDeliveryId: string;
    providerQuoteId: string;
    requestId: string;
    storeId: string;
  }): Promise<"succeeded">;
  fail(input: {
    actorUserId: string;
    failureCode: string;
    operationId: string;
    outcome: Extract<DeliveryRequestStatus, "ambiguous" | "rejected">;
    requestId: string;
    storeId: string;
  }): Promise<"ambiguous" | "rejected">;
}
