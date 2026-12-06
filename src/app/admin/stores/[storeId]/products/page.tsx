import type { Metadata } from "next";
import Link from "next/link";
import { requireAdminStorePage } from "@/app/admin/require-admin-store-page";
import { AdminProductList } from "./admin-product-list";

export const metadata: Metadata = { title: "商品管理 | 店舗管理" };

export default async function AdminProductsPage({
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
          <p className="admin-eyebrow">MENU OPERATIONS</p>
          <h1>商品管理</h1>
          <p className="admin-muted">
            商品情報、価格、公開状態と販売状態を管理します。
          </p>
        </div>
        <div className="admin-header-actions">
          <Link
            className="admin-secondary-link"
            href={`/admin/stores/${storeId}/orders`}
          >
            注文管理
          </Link>
          <Link
            className="admin-primary-link"
            href={`/admin/stores/${storeId}/products/new`}
          >
            商品を追加
          </Link>
        </div>
      </header>
      <AdminProductList storeId={storeId} />
    </main>
  );
}
