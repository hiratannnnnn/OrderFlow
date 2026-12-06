import type {
  DeliveryStatus,
  OrderStatus,
  PaymentStatus,
  PreparationStatus,
} from "@/server/domain/order-state";
import type { DeliveryAddress } from "@/server/delivery-quotes/delivery-address";
import type { ProductOptionSnapshot } from "@/server/domain/pricing";

export type AdminOrderCursor = Readonly<{
  createdAt: string;
  id: string;
}>;

export type AdminOrderSummary = Readonly<{
  createdAt: string;
  currency: "JPY";
  customerName: string;
  deliveryStatus: DeliveryStatus;
  id: string;
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  preparationStatus: PreparationStatus;
  publicReference: string;
  requestedDeliveryAt: string;
  total: number;
  totalQuantity: number;
}>;

export type AdminOrderDetail = Readonly<{
  createdAt: string;
  currency: "JPY";
  customerEmail: string;
  customerName: string;
  customerPhone: string;
  delivery: Readonly<{
    estimatedDropoffAt: string | null;
    estimatedPickupAt: string | null;
    failureCode: string | null;
    status: DeliveryStatus;
  }>;
  deliveryAddress: DeliveryAddress;
  deliveryFee: number;
  id: string;
  items: readonly Readonly<{
    id: string;
    lineTotal: number;
    name: string;
    options: readonly ProductOptionSnapshot[];
    quantity: number;
    taxAmount: number;
    taxRateBasisPoints: number;
    unitPrice: number;
  }>[];
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  preparationStatus: PreparationStatus;
  publicReference: string;
  requestedDeliveryAt: string;
  subtotal: number;
  taxTotal: number;
  total: number;
  totalQuantity: number;
  updatedAt: string;
}>;

export type AdminOrderPage = Readonly<{
  nextCursor: AdminOrderCursor | null;
  orders: readonly AdminOrderSummary[];
}>;

export interface AdminOrderRepository {
  find(input: { orderId: string; storeId: string }): Promise<AdminOrderDetail>;
  list(input: {
    before: AdminOrderCursor | null;
    limit: number;
    orderStatus: OrderStatus | null;
    preparationStatus: PreparationStatus | null;
    storeId: string;
  }): Promise<AdminOrderPage>;
}
