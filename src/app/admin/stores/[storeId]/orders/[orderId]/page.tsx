import type { Metadata } from "next";
import Link from "next/link";
import { requireAdminStorePage } from "@/app/admin/require-admin-store-page";
import { AdminOrderDetailView } from "./admin-order-detail-view";

export const metadata: Metadata = { title: "注文詳細 | 店舗管理" };

export default async function AdminOrderDetailPage({
  params,
}: {
  params: Promise<{ orderId: string; storeId: string }>;
}) {
  const { orderId, storeId } = await params;
  await requireAdminStorePage(storeId);

  return (
    <main className="admin-shell">
      <Link
        className="admin-back-link"
        href={`/admin/stores/${storeId}/orders`}
      >
        ← 注文一覧へ
      </Link>
      <AdminOrderDetailView orderId={orderId} storeId={storeId} />
    </main>
  );
}
