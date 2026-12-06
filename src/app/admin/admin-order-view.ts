import type {
  DeliveryStatus,
  OrderStatus,
  PaymentStatus,
  PreparationStatus,
} from "@/server/domain/order-state";
import type { DeliveryAddress } from "@/server/delivery-quotes/delivery-address";

export type AdminStatus =
  | OrderStatus
  | PaymentStatus
  | PreparationStatus
  | DeliveryStatus;

const statusLabels: Record<AdminStatus, string> = {
  pending_payment: "支払い待ち",
  confirmed: "注文確定",
  completed: "完了",
  cancelled: "キャンセル",
  problem: "要確認",
  pending: "未決済",
  paid: "決済済み",
  failed: "失敗",
  refunded: "返金済み",
  partially_refunded: "一部返金済み",
  not_started: "未着手",
  preparing: "調理中",
  ready: "受け渡し待ち",
  not_requested: "未手配",
  delivery_requested: "手配中",
  courier_assigned: "配達員決定",
  pickup_in_progress: "集荷中",
  picked_up: "集荷済み",
  delivering: "配達中",
  delivered: "配達完了",
};

export function formatAdminDateTime(value: string | null): string {
  if (!value) {
    return "指定なし";
  }

  return new Intl.DateTimeFormat("ja-JP", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function formatAdminMoney(amount: number, currency: "JPY"): string {
  return new Intl.NumberFormat("ja-JP", {
    style: "currency",
    currency,
  }).format(amount);
}

export function formatAdminTaxIncludedMoney(
  amount: number,
  currency: "JPY",
): string {
  return `${formatAdminMoney(amount, currency)}（税込）`;
}

export function getAdminStatusLabel(status: AdminStatus): string {
  return statusLabels[status];
}

export function getAdminStatusTone(
  status: AdminStatus,
): "neutral" | "info" | "success" | "danger" {
  if (["cancelled", "failed", "problem"].includes(status)) {
    return "danger";
  }

  if (
    ["confirmed", "completed", "paid", "ready", "delivered"].includes(status)
  ) {
    return "success";
  }

  if (
    [
      "preparing",
      "delivery_requested",
      "courier_assigned",
      "pickup_in_progress",
      "picked_up",
      "delivering",
    ].includes(status)
  ) {
    return "info";
  }

  return "neutral";
}

export function formatAdminAddress(address: DeliveryAddress): string {
  const postalCode = address.postalCode.replace("-", "");
  const formattedPostalCode = postalCode.replace(/^(\d{3})(\d{4})$/, "$1-$2");
  return `〒${formattedPostalCode} ${address.state}${address.city}${address.streetAddress.join(" ")}`;
}

export function getAdminPreparationAction(order: {
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  preparationStatus: PreparationStatus;
}): { targetStatus: "preparing" | "ready"; label: string } | null {
  if (order.orderStatus !== "confirmed" || order.paymentStatus !== "paid") {
    return null;
  }

  if (order.preparationStatus === "not_started") {
    return { targetStatus: "preparing", label: "調理を開始" };
  }

  if (order.preparationStatus === "preparing") {
    return { targetStatus: "ready", label: "発送可能にする" };
  }

  return null;
}

export function getAdminDeliveryAction(order: {
  deliveryStatus: DeliveryStatus;
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  preparationStatus: PreparationStatus;
}): { targetStatus: "picked_up" | "delivered"; label: string } | null {
  if (
    order.orderStatus !== "confirmed" ||
    order.paymentStatus !== "paid" ||
    order.preparationStatus !== "ready"
  ) {
    return null;
  }
  if (
    [
      "not_requested",
      "delivery_requested",
      "courier_assigned",
      "pickup_in_progress",
    ].includes(order.deliveryStatus)
  ) {
    return { targetStatus: "picked_up", label: "発送しました" };
  }
  if (["picked_up", "delivering"].includes(order.deliveryStatus)) {
    return { targetStatus: "delivered", label: "配達完了にする" };
  }
  return null;
}

export function canRequestAdminConfirmationResend(
  orderStatus: OrderStatus,
): boolean {
  return orderStatus === "confirmed" || orderStatus === "completed";
}

export class AdminApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "AdminApiError";
  }
}

export async function readAdminApiData<T>(response: Response): Promise<T> {
  const body: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      body &&
      typeof body === "object" &&
      "error" in body &&
      typeof body.error === "object" &&
      body.error &&
      "message" in body.error &&
      typeof body.error.message === "string"
        ? body.error.message
        : "管理 API の呼び出しに失敗しました。";
    throw new AdminApiError(message, response.status);
  }

  if (!body || typeof body !== "object" || !("data" in body)) {
    throw new AdminApiError("管理 API の応答形式が不正です。", response.status);
  }

  return body.data as T;
}
