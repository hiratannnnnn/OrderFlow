import type { Metadata } from "next";
import Link from "next/link";
import { requireAdminStorePage } from "@/app/admin/require-admin-store-page";
import { AdminOrderList } from "./admin-order-list";

export const metadata: Metadata = { title: "注文管理 | 店舗管理" };

export default async function AdminOrdersPage({
  params,
}: {
  params: Promise<{ storeId: string }>;
}) {
  const { storeId } = await params;
  await requireAdminStorePage(storeId);

  return (
    <main className="admin-shell">
      <header className="admin-page-header">
        <div>
          <p className="admin-eyebrow">STORE OPERATIONS</p>
          <h1>注文管理</h1>
          <p className="admin-muted">
            注文を確認し、商品準備から配達までを進行します。
          </p>
        </div>
        <div className="admin-header-actions">
          <Link
            className="admin-secondary-link"
            href={`/admin/stores/${storeId}/products`}
          >
            商品管理
          </Link>
          <Link className="admin-secondary-link" href="/admin">
            店舗選択へ
          </Link>
        </div>
      </header>
      <AdminOrderList storeId={storeId} />
    </main>
  );
}
