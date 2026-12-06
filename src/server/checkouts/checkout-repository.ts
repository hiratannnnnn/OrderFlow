import type { DeliveryAddress } from "@/server/delivery-quotes/delivery-address";
import type { CreateOrderItemInput } from "@/server/orders/order-repository";

export type BeginCheckoutInput = Readonly<{
  customerEmail: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: DeliveryAddress;
  deliveryAddressFingerprint: string;
  deliveryQuoteId: string;
  idempotencyKey: string;
  items: readonly CreateOrderItemInput[];
  orderAccessTokenExpiresAt: Date;
  orderAccessTokenHash: string;
  paymentProvider: string;
  publicReference: string;
  requestHash: string;
  requestedDeliveryAt: Date;
  storeSlug: string;
}>;

export type CheckoutContext = Readonly<{
  amount: number;
  currency: string;
  decision: "execute" | "replay";
  orderId: string;
  paymentId: string;
  providerCheckoutId: string | null;
  publicReference: string;
  redirectUrl: string | null;
  storeId: string;
}>;

export interface CheckoutRepository {
  begin(input: BeginCheckoutInput): Promise<CheckoutContext>;
  complete(input: {
    idempotencyKey: string;
    paymentId: string;
    providerCheckoutId: string;
    redirectUrl: string;
    requestHash: string;
    storeId: string;
  }): Promise<CheckoutContext>;
  fail(input: {
    errorCode: string;
    idempotencyKey: string;
    paymentId: string;
    requestHash: string;
    storeId: string;
  }): Promise<void>;
}
