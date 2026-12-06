import { describe, expect, it } from "vitest";
import type { AdminOrderSummary } from "@/server/admin-orders/admin-order-repository";
import { getAdminOrderLane, groupAdminOrdersByLane } from "./admin-order-board";

const baseOrder: AdminOrderSummary = {
  createdAt: "2026-09-01T03:00:00.000Z",
  currency: "JPY",
  customerName: "テスト顧客",
  deliveryStatus: "not_requested",
  id: "00000000-0000-4000-8000-000000000001",
  orderStatus: "confirmed",
  paymentStatus: "paid",
  preparationStatus: "not_started",
  publicReference: "ORDER-TEST",
  requestedDeliveryAt: "2026-09-01T05:00:00.000Z",
  total: 1_500,
  totalQuantity: 2,
};

describe("admin order board", () => {
  it.each([
    ["未着手", {}, "received"],
    ["調理中", { preparationStatus: "preparing" }, "received"],
    ["発送可能", { preparationStatus: "ready" }, "ready"],
    ["配達員決定", { deliveryStatus: "courier_assigned" }, "ready"],
    ["集荷済み", { deliveryStatus: "picked_up" }, "shipped"],
    ["配達中", { deliveryStatus: "delivering" }, "shipped"],
    ["配達済み", { deliveryStatus: "delivered" }, "delivered"],
    ["注文完了", { orderStatus: "completed" }, "delivered"],
  ] as const)("%sを対応する業務タイルへ分類する", (_label, patch, lane) => {
    expect(getAdminOrderLane({ ...baseOrder, ...patch })).toBe(lane);
  });

  it("keeps every order in exactly one lane", () => {
    const orders = [
      baseOrder,
      { ...baseOrder, id: "ready", preparationStatus: "ready" as const },
      {
        ...baseOrder,
        deliveryStatus: "delivering" as const,
        id: "shipped",
      },
      {
        ...baseOrder,
        deliveryStatus: "delivered" as const,
        id: "delivered",
      },
    ];

    const grouped = groupAdminOrdersByLane(orders);

    expect(Object.values(grouped).flat()).toHaveLength(orders.length);
    expect(grouped.received[0]?.id).toBe(baseOrder.id);
    expect(grouped.ready[0]?.id).toBe("ready");
    expect(grouped.shipped[0]?.id).toBe("shipped");
    expect(grouped.delivered[0]?.id).toBe("delivered");
  });
});
