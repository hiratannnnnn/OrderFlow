import type { AdminOrderSummary } from "@/server/admin-orders/admin-order-repository";

export const ADMIN_ORDER_LANES = [
  {
    description: "注文を確認し、商品の準備を進めます。",
    emptyMessage: "新しく処理する注文はありません。",
    id: "received",
    title: "注文受付",
  },
  {
    description: "商品準備が完了し、集荷を待っています。",
    emptyMessage: "発送可能な注文はありません。",
    id: "ready",
    title: "発送可能",
  },
  {
    description: "商品を引き渡し、配送中です。",
    emptyMessage: "発送済みの注文はありません。",
    id: "shipped",
    title: "発送済み",
  },
  {
    description: "お客様への配達が完了しました。",
    emptyMessage: "配達済みの注文はありません。",
    id: "delivered",
    title: "配達済み",
  },
] as const;

export type AdminOrderLane = (typeof ADMIN_ORDER_LANES)[number]["id"];

type BoardOrderState = Pick<
  AdminOrderSummary,
  "deliveryStatus" | "orderStatus" | "preparationStatus"
>;

export function getAdminOrderLane(order: BoardOrderState): AdminOrderLane {
  if (
    order.orderStatus === "completed" ||
    order.deliveryStatus === "delivered"
  ) {
    return "delivered";
  }

  if (["picked_up", "delivering"].includes(order.deliveryStatus)) {
    return "shipped";
  }

  if (
    order.preparationStatus === "ready" ||
    ["delivery_requested", "courier_assigned", "pickup_in_progress"].includes(
      order.deliveryStatus,
    )
  ) {
    return "ready";
  }

  return "received";
}

export function groupAdminOrdersByLane(
  orders: readonly AdminOrderSummary[],
): Record<AdminOrderLane, readonly AdminOrderSummary[]> {
  const grouped: Record<AdminOrderLane, AdminOrderSummary[]> = {
    delivered: [],
    ready: [],
    received: [],
    shipped: [],
  };
  for (const order of orders) {
    grouped[getAdminOrderLane(order)].push(order);
  }
  return grouped;
}
