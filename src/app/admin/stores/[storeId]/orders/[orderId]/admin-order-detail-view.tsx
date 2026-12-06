"use client";

import { useCallback, useEffect, useState } from "react";
import type { AdminOrderDetail } from "@/server/admin-orders/admin-order-repository";
import type { PreparationStatus } from "@/server/domain/order-state";
import {
  AdminApiError,
  canRequestAdminConfirmationResend,
  formatAdminAddress,
  formatAdminDateTime,
  formatAdminMoney,
  formatAdminTaxIncludedMoney,
  getAdminPreparationAction,
  getAdminStatusLabel,
  getAdminStatusTone,
  readAdminApiData,
  type AdminStatus,
} from "@/app/admin/admin-order-view";

export function AdminOrderDetailView({
  orderId,
  storeId,
}: {
  orderId: string;
  storeId: string;
}) {
  const [order, setOrder] = useState<AdminOrderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [transitioning, setTransitioning] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const endpoint = `/api/admin/stores/${storeId}/orders/${orderId}`;

  const loadOrder = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(endpoint, { cache: "no-store" });
      setOrder(await readAdminApiData<AdminOrderDetail>(response));
    } catch (cause) {
      if (cause instanceof AdminApiError && cause.status === 401) {
        window.location.assign("/admin/login");
        return;
      }
      setError(
        cause instanceof Error
          ? cause.message
          : "注文詳細を取得できませんでした。",
      );
    } finally {
      setLoading(false);
    }
  }, [endpoint]);

  useEffect(() => {
    void loadOrder();
  }, [loadOrder]);

  async function transitionPreparation(
    targetStatus: Extract<PreparationStatus, "preparing" | "ready">,
  ) {
    setTransitioning(true);
    setError(null);
    try {
      const response = await fetch(`${endpoint}/preparation`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "idempotency-key": crypto.randomUUID(),
        },
        body: JSON.stringify({ targetStatus }),
      });
      const result = await readAdminApiData<{
        preparationStatus: PreparationStatus;
      }>(response);
      setOrder((current) =>
        current
          ? { ...current, preparationStatus: result.preparationStatus }
          : current,
      );
    } catch (cause) {
      if (cause instanceof AdminApiError && cause.status === 401) {
        window.location.assign("/admin/login");
        return;
      }
      setError(
        cause instanceof Error
          ? cause.message
          : "調理状態を更新できませんでした。",
      );
    } finally {
      setTransitioning(false);
    }
  }

  async function requestConfirmationResend() {
    setResending(true);
    setResendMessage(null);
    setError(null);
    try {
      const response = await fetch(`${endpoint}/confirmation-resend`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "idempotency-key": crypto.randomUUID(),
        },
        body: JSON.stringify({}),
      });
      const result = await readAdminApiData<{ created: boolean }>(response);
      setResendMessage(
        result.created
          ? "注文受付メールの再送を受け付けました。"
          : "この再送要求はすでに受け付け済みです。",
      );
    } catch (cause) {
      if (cause instanceof AdminApiError && cause.status === 401) {
        window.location.assign("/admin/login");
        return;
      }
      setError(
        cause instanceof Error
          ? cause.message
          : "注文受付メールを再送できませんでした。",
      );
    } finally {
      setResending(false);
    }
  }

  if (loading) {
    return <p className="admin-muted">注文詳細を読み込んでいます…</p>;
  }

  if (!order) {
    return (
      <div className="admin-alert" role="alert">
        <p>{error ?? "注文詳細を表示できませんでした。"}</p>
        <button onClick={() => void loadOrder()} type="button">
          再読み込み
        </button>
      </div>
    );
  }

  const action = getAdminPreparationAction(order);

  return (
    <>
      <header className="admin-page-header">
        <div>
          <p className="admin-eyebrow">ORDER {order.publicReference}</p>
          <h1>{order.customerName} 様の注文</h1>
          <p className="admin-muted">
            受付 {formatAdminDateTime(order.createdAt)}
          </p>
        </div>
        <div className="admin-header-actions">
          {canRequestAdminConfirmationResend(order.orderStatus) ? (
            <button
              className="admin-secondary-button"
              disabled={resending || transitioning}
              onClick={() => void requestConfirmationResend()}
              type="button"
            >
              {resending ? "再送を受け付け中…" : "注文受付メールを再送"}
            </button>
          ) : null}
          {action ? (
            <button
              className="admin-primary-button"
              disabled={transitioning || resending}
              onClick={() => void transitionPreparation(action.targetStatus)}
              type="button"
            >
              {transitioning ? "更新中…" : action.label}
            </button>
          ) : null}
        </div>
      </header>

      {error ? (
        <div className="admin-alert" role="alert">
          {error}
        </div>
      ) : null}

      {resendMessage ? (
        <p className="admin-notice" role="status">
          {resendMessage}
        </p>
      ) : null}

      <section className="admin-status-grid" aria-label="注文状態">
        <StatusCard label="注文" value={order.orderStatus} />
        <StatusCard label="決済" value={order.paymentStatus} />
        <StatusCard label="調理" value={order.preparationStatus} />
        <StatusCard label="配達" value={order.delivery.status} />
      </section>

      <div className="admin-detail-grid">
        <section className="admin-card">
          <h2>お客様・お届け先</h2>
          <dl className="admin-definition-list">
            <div>
              <dt>氏名</dt>
              <dd>{order.customerName}</dd>
            </div>
            <div>
              <dt>メール</dt>
              <dd>{order.customerEmail}</dd>
            </div>
            <div>
              <dt>電話番号</dt>
              <dd>{order.customerPhone}</dd>
            </div>
            <div>
              <dt>お届け先</dt>
              <dd>{formatAdminAddress(order.deliveryAddress)}</dd>
            </div>
            <div>
              <dt>希望日時</dt>
              <dd>{formatAdminDateTime(order.requestedDeliveryAt)}</dd>
            </div>
          </dl>
        </section>

        <section className="admin-card">
          <h2>配達情報</h2>
          <dl className="admin-definition-list">
            <div>
              <dt>集荷予定</dt>
              <dd>{formatAdminDateTime(order.delivery.estimatedPickupAt)}</dd>
            </div>
            <div>
              <dt>到着予定</dt>
              <dd>{formatAdminDateTime(order.delivery.estimatedDropoffAt)}</dd>
            </div>
            {order.delivery.failureCode ? (
              <div>
                <dt>エラーコード</dt>
                <dd>{order.delivery.failureCode}</dd>
              </div>
            ) : null}
          </dl>
        </section>
      </div>

      <section className="admin-card">
        <h2>注文内容</h2>
        <ul className="admin-item-list">
          {order.items.map((item) => (
            <li key={item.id}>
              <div>
                <strong>{item.name}</strong>
                {item.options.length > 0 ? (
                  <small>
                    {item.options
                      .map((option) => `${option.name}: ${option.value}`)
                      .join(" / ")}
                  </small>
                ) : null}
                <small>
                  {formatAdminTaxIncludedMoney(item.unitPrice, order.currency)}{" "}
                  × {item.quantity}
                </small>
              </div>
              <strong>
                {formatAdminTaxIncludedMoney(item.lineTotal, order.currency)}
              </strong>
            </li>
          ))}
        </ul>
        <dl className="admin-totals">
          <div>
            <dt>商品小計</dt>
            <dd>
              {formatAdminTaxIncludedMoney(order.subtotal, order.currency)}
            </dd>
          </div>
          <div>
            <dt>内消費税</dt>
            <dd>{formatAdminMoney(order.taxTotal, order.currency)}</dd>
          </div>
          <div>
            <dt>配達料</dt>
            <dd>
              {formatAdminTaxIncludedMoney(order.deliveryFee, order.currency)}
            </dd>
          </div>
          <div className="admin-total">
            <dt>合計</dt>
            <dd>{formatAdminTaxIncludedMoney(order.total, order.currency)}</dd>
          </div>
        </dl>
      </section>
    </>
  );
}

function StatusCard({ label, value }: { label: string; value: AdminStatus }) {
  return (
    <div className="admin-status-card">
      <span>{label}</span>
      <strong data-tone={getAdminStatusTone(value)}>
        {getAdminStatusLabel(value)}
      </strong>
    </div>
  );
}
