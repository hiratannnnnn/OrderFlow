"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ADMIN_ORDER_LANES,
  groupAdminOrdersByLane,
} from "@/app/admin/admin-order-board";
import type { AdminOrderSummary } from "@/server/admin-orders/admin-order-repository";
import type {
  DeliveryStatus,
  PreparationStatus,
} from "@/server/domain/order-state";
import {
  AdminApiError,
  formatAdminDateTime,
  formatAdminTaxIncludedMoney,
  getAdminDeliveryAction,
  getAdminPreparationAction,
  getAdminStatusLabel,
  getAdminStatusTone,
  readAdminApiData,
} from "@/app/admin/admin-order-view";

type OrderPage = {
  nextCursor: string | null;
  orders: readonly AdminOrderSummary[];
};

const POLLING_INTERVAL_MS = 3_000;

export function AdminOrderList({ storeId }: { storeId: string }) {
  const [orders, setOrders] = useState<readonly AdminOrderSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [transitioningOrderId, setTransitioningOrderId] = useState<
    string | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const requestSequence = useRef(0);

  const loadOrders = useCallback(
    async (initial = false) => {
      const sequence = ++requestSequence.current;
      initial ? setLoading(true) : setRefreshing(true);
      try {
        const response = await fetch(
          `/api/admin/stores/${storeId}/orders?limit=50`,
          { cache: "no-store" },
        );
        const page = await readAdminApiData<OrderPage>(response);
        if (sequence !== requestSequence.current) return;
        setOrders(page.orders);
        setLastUpdated(new Date());
        setError(null);
      } catch (cause) {
        if (sequence !== requestSequence.current) return;
        if (cause instanceof AdminApiError && cause.status === 401) {
          window.location.assign("/admin/login");
          return;
        }
        setError(
          cause instanceof Error
            ? cause.message
            : "最新の注文を取得できませんでした。",
        );
      } finally {
        if (sequence === requestSequence.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [storeId],
  );

  useEffect(() => {
    void loadOrders(true);
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void loadOrders();
    };
    const interval = window.setInterval(
      refreshWhenVisible,
      POLLING_INTERVAL_MS,
    );
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      requestSequence.current += 1;
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [loadOrders]);

  async function transitionPreparation(
    order: AdminOrderSummary,
    targetStatus: Extract<PreparationStatus, "preparing" | "ready">,
  ) {
    setTransitioningOrderId(order.id);
    setError(null);
    try {
      const response = await fetch(
        `/api/admin/stores/${storeId}/orders/${order.id}/preparation`,
        {
          body: JSON.stringify({ targetStatus }),
          headers: {
            "content-type": "application/json",
            "idempotency-key": crypto.randomUUID(),
          },
          method: "POST",
        },
      );
      const result = await readAdminApiData<{
        preparationStatus: PreparationStatus;
      }>(response);
      setOrders((current) =>
        current.map((item) =>
          item.id === order.id
            ? { ...item, preparationStatus: result.preparationStatus }
            : item,
        ),
      );
      await loadOrders();
    } catch (cause) {
      if (cause instanceof AdminApiError && cause.status === 401) {
        window.location.assign("/admin/login");
        return;
      }
      const message =
        cause instanceof Error
          ? cause.message
          : "調理状態を更新できませんでした。";
      await loadOrders();
      setError(message);
    } finally {
      setTransitioningOrderId(null);
    }
  }

  async function transitionDelivery(
    order: AdminOrderSummary,
    targetStatus: Extract<DeliveryStatus, "picked_up" | "delivered">,
  ) {
    setTransitioningOrderId(order.id);
    setError(null);
    try {
      const response = await fetch(
        `/api/admin/stores/${storeId}/orders/${order.id}/delivery`,
        {
          body: JSON.stringify({ targetStatus }),
          headers: {
            "content-type": "application/json",
            "idempotency-key": crypto.randomUUID(),
          },
          method: "POST",
        },
      );
      const result = await readAdminApiData<{ deliveryStatus: DeliveryStatus }>(
        response,
      );
      setOrders((current) =>
        current.map((item) =>
          item.id === order.id
            ? {
                ...item,
                deliveryStatus: result.deliveryStatus,
                ...(result.deliveryStatus === "delivered"
                  ? { orderStatus: "completed" as const }
                  : {}),
              }
            : item,
        ),
      );
      await loadOrders();
    } catch (cause) {
      if (cause instanceof AdminApiError && cause.status === 401) {
        window.location.assign("/admin/login");
        return;
      }
      const message =
        cause instanceof Error
          ? cause.message
          : "配送状態を更新できませんでした。";
      await loadOrders();
      setError(message);
    } finally {
      setTransitioningOrderId(null);
    }
  }

  const groupedOrders = useMemo(() => groupAdminOrdersByLane(orders), [orders]);

  return (
    <section aria-label="注文業務ボード">
      <div className="admin-order-board-toolbar">
        <div>
          <strong className="admin-live-status">
            <span aria-hidden="true" /> 自動更新中
          </strong>
          <small aria-live="polite">
            {lastUpdated
              ? `最終更新 ${lastUpdated.toLocaleTimeString("ja-JP", {
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                })}`
              : "最新の注文を確認しています"}
          </small>
        </div>
        <button
          className="admin-secondary-button"
          disabled={refreshing || loading}
          onClick={() => void loadOrders()}
          type="button"
        >
          {refreshing ? "更新中…" : "今すぐ更新"}
        </button>
      </div>

      {error ? (
        <div className="admin-alert" role="alert">
          <p>{error}</p>
          <button onClick={() => void loadOrders()} type="button">
            もう一度更新
          </button>
        </div>
      ) : null}

      {loading && orders.length === 0 ? (
        <p className="admin-muted">注文を読み込んでいます…</p>
      ) : (
        <div className="admin-order-board">
          {ADMIN_ORDER_LANES.map((lane) => (
            <section
              aria-labelledby={`admin-order-lane-${lane.id}`}
              className="admin-order-lane"
              data-lane={lane.id}
              key={lane.id}
            >
              <header className="admin-order-lane-header">
                <div>
                  <h2 id={`admin-order-lane-${lane.id}`}>{lane.title}</h2>
                  <p>{lane.description}</p>
                </div>
                <strong>
                  {groupedOrders[lane.id].length}
                  <span className="sr-only">件</span>
                </strong>
              </header>
              <div className="admin-order-lane-items">
                {groupedOrders[lane.id].length === 0 ? (
                  <p className="admin-order-lane-empty">{lane.emptyMessage}</p>
                ) : (
                  groupedOrders[lane.id].map((order) => (
                    <OrderCard
                      actionsBusy={transitioningOrderId !== null}
                      key={order.id}
                      onDeliveryTransition={transitionDelivery}
                      onTransition={transitionPreparation}
                      order={order}
                      storeId={storeId}
                      transitioning={transitioningOrderId === order.id}
                    />
                  ))
                )}
              </div>
            </section>
          ))}
        </div>
      )}
    </section>
  );
}

function OrderCard({
  actionsBusy,
  onDeliveryTransition,
  onTransition,
  order,
  storeId,
  transitioning,
}: {
  actionsBusy: boolean;
  onDeliveryTransition(
    order: AdminOrderSummary,
    targetStatus: Extract<DeliveryStatus, "picked_up" | "delivered">,
  ): Promise<void>;
  onTransition(
    order: AdminOrderSummary,
    targetStatus: Extract<PreparationStatus, "preparing" | "ready">,
  ): Promise<void>;
  order: AdminOrderSummary;
  storeId: string;
  transitioning: boolean;
}) {
  const action = getAdminPreparationAction(order);
  const deliveryAction = getAdminDeliveryAction(order);

  return (
    <article
      aria-label={`${order.customerName} 様の注文`}
      className="admin-order-tile"
    >
      <header>
        <div>
          <strong>{order.customerName} 様</strong>
          <span>{order.totalQuantity}個</span>
        </div>
        <small>受付 {formatAdminDateTime(order.createdAt)}</small>
      </header>
      <div className="admin-order-tile-delivery">
        <span>希望配送日時</span>
        <strong>{formatAdminDateTime(order.requestedDeliveryAt)}</strong>
      </div>
      <div className="admin-order-tile-total">
        <span>お支払い合計</span>
        <strong>
          {formatAdminTaxIncludedMoney(order.total, order.currency)}
        </strong>
      </div>
      <div className="admin-order-tile-statuses">
        <Status label="注文" value={order.orderStatus} />
        <Status label="決済" value={order.paymentStatus} />
        <Status label="準備" value={order.preparationStatus} />
        <Status label="配送" value={order.deliveryStatus} />
      </div>
      <div className="admin-order-tile-actions">
        {action ? (
          <button
            className="admin-primary-button"
            disabled={actionsBusy}
            onClick={() => void onTransition(order, action.targetStatus)}
            type="button"
          >
            {transitioning ? "更新中…" : action.label}
          </button>
        ) : null}
        {deliveryAction ? (
          <button
            className="admin-primary-button"
            disabled={actionsBusy}
            onClick={() =>
              void onDeliveryTransition(order, deliveryAction.targetStatus)
            }
            type="button"
          >
            {transitioning ? "更新中…" : deliveryAction.label}
          </button>
        ) : null}
        <Link
          className="admin-secondary-link"
          href={`/admin/stores/${storeId}/orders/${order.id}`}
        >
          注文詳細
        </Link>
      </div>
      <small className="admin-order-reference">
        注文番号 {order.publicReference}
      </small>
    </article>
  );
}

function Status({
  label,
  value,
}: {
  label: string;
  value: Parameters<typeof getAdminStatusLabel>[0];
}) {
  return (
    <div>
      <span>{label}</span>
      <strong data-tone={getAdminStatusTone(value)}>
        {getAdminStatusLabel(value)}
      </strong>
    </div>
  );
}
