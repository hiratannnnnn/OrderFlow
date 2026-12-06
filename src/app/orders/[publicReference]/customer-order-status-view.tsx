"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  formatAdminDateTime,
  formatAdminTaxIncludedMoney,
} from "@/app/admin/admin-order-view";
import { readCustomerApiData } from "@/app/order/customer-order-view";
import type { CustomerOrderStatus } from "@/server/order-status/order-status-repository";

export function CustomerOrderStatusView({
  publicReference,
}: {
  publicReference: string;
}) {
  const [order, setOrder] = useState<CustomerOrderStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/orders/${publicReference}`, {
        cache: "no-store",
      });
      setOrder(await readCustomerApiData<CustomerOrderStatus>(response));
      setError(null);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "注文状況を取得できませんでした。",
      );
    } finally {
      setLoading(false);
    }
  }, [publicReference]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    if (
      !order ||
      ["completed", "cancelled", "problem"].includes(order.orderStatus)
    )
      return;
    const timer = window.setInterval(() => void load(), 10_000);
    return () => window.clearInterval(timer);
  }, [load, order]);
  if (loading)
    return (
      <main className="customer-shell">
        <p>注文状況を確認しています…</p>
      </main>
    );
  if (!order)
    return (
      <main className="customer-shell">
        <div className="customer-alert" role="alert">
          {error ??
            "注文を表示できません。メール内のリンクから開き直してください。"}
        </div>
        <button onClick={() => void load()} type="button">
          再読み込み
        </button>
      </main>
    );
  const stage = customerStage(order);
  return (
    <main className="customer-shell customer-status-shell">
      <header className="customer-hero">
        <p>ORDER {order.publicReference}</p>
        <h1>{stage.title}</h1>
        <span>{stage.description}</span>
      </header>
      {error ? (
        <div className="customer-alert" role="status">
          {error}
        </div>
      ) : null}
      <ol className="customer-progress" aria-label="注文の進行状況">
        {["お支払い", "ご注文確定", "商品を準備", "お届け"].map(
          (label, index) => (
            <li data-active={index <= stage.index} key={label}>
              {label}
            </li>
          ),
        )}
      </ol>
      <section className="customer-checkout-card">
        <h2>ご注文内容</h2>
        <ul className="customer-order-lines">
          {order.items.map((item) => (
            <li
              key={`${item.name}-${item.unitPrice}-${JSON.stringify(item.options)}`}
            >
              <span>
                {item.name} × {item.quantity}
              </span>
              <strong>
                {formatAdminTaxIncludedMoney(item.lineTotal, order.currency)}
              </strong>
            </li>
          ))}
          <li>
            <span>配送料</span>
            <strong>
              {formatAdminTaxIncludedMoney(order.deliveryFee, order.currency)}
            </strong>
          </li>
          <li className="customer-grand-total">
            <span>合計</span>
            <strong>
              {formatAdminTaxIncludedMoney(order.total, order.currency)}
            </strong>
          </li>
        </ul>
        <dl className="customer-order-meta">
          <div>
            <dt>希望配送日時</dt>
            <dd>{formatAdminDateTime(order.requestedDeliveryAt)}</dd>
          </div>
          <div>
            <dt>注文受付日時</dt>
            <dd>{formatAdminDateTime(order.createdAt)}</dd>
          </div>
          {order.delivery.estimatedDropoffAt ? (
            <div>
              <dt>到着予定</dt>
              <dd>{formatAdminDateTime(order.delivery.estimatedDropoffAt)}</dd>
            </div>
          ) : null}
        </dl>
      </section>
      <p className="customer-note">
        このページは自動的に更新されます。注文受付メールからも再度開けます。
      </p>
      <Link className="customer-return-link" href={`/order/${order.storeSlug}`}>
        商品一覧へ戻る
      </Link>
    </main>
  );
}

function customerStage(order: CustomerOrderStatus): {
  description: string;
  index: number;
  title: string;
} {
  if (order.orderStatus === "cancelled")
    return {
      description: "店舗からのご案内をご確認ください。",
      index: 1,
      title: "ご注文はキャンセルされました",
    };
  if (order.orderStatus === "problem" || order.paymentStatus === "failed")
    return {
      description: "確認が必要です。店舗からのご案内をお待ちください。",
      index: 0,
      title: "ご注文を確認しています",
    };
  if (
    order.orderStatus === "completed" ||
    order.delivery.status === "delivered"
  )
    return {
      description: "ご利用ありがとうございました。",
      index: 3,
      title: "お届けが完了しました",
    };
  if (order.delivery.status !== "not_requested")
    return {
      description: "商品をお届けしています。",
      index: 3,
      title: "お届け中です",
    };
  if (order.preparationStatus === "ready")
    return {
      description: "お届けの手配をお待ちください。",
      index: 2,
      title: "商品ができあがりました",
    };
  if (order.preparationStatus === "preparing")
    return {
      description: "店舗で商品をお作りしています。",
      index: 2,
      title: "商品を準備中です",
    };
  if (order.orderStatus === "confirmed" && order.paymentStatus === "paid")
    return {
      description: "店舗がご注文を確認しました。",
      index: 1,
      title: "ご注文を承りました",
    };
  return {
    description: "決済結果を確認しています。このまま少しお待ちください。",
    index: 0,
    title: "お支払いを確認中です",
  };
}
