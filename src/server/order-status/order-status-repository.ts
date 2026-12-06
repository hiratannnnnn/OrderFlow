import type {
  DeliveryStatus,
  OrderStatus,
  PaymentStatus,
  PreparationStatus,
} from "@/server/domain/order-state";
import type { ProductOptionSnapshot } from "@/server/domain/pricing";

export type CustomerOrderStatus = Readonly<{
  createdAt: string;
  currency: "JPY";
  delivery: Readonly<{
    estimatedDropoffAt: string | null;
    estimatedPickupAt: string | null;
    status: DeliveryStatus;
  }>;
  deliveryFee: number;
  items: readonly Readonly<{
    lineTotal: number;
    name: string;
    options: readonly ProductOptionSnapshot[];
    quantity: number;
    unitPrice: number;
  }>[];
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  preparationStatus: PreparationStatus;
  publicReference: string;
  requestedDeliveryAt: string;
  storeSlug: string;
  subtotal: number;
  taxTotal: number;
  total: number;
}>;

export interface OrderStatusRepository {
  findByAccess(input: {
    publicReference: string;
    tokenHash: string;
  }): Promise<CustomerOrderStatus>;
}
