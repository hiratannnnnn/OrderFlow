import type { Metadata } from "next";
import { requireAdminStorePage } from "@/app/admin/require-admin-store-page";
import { AdminProductEditor } from "../admin-product-editor";

export const metadata: Metadata = { title: "商品追加 | 店舗管理" };

export default async function NewAdminProductPage({
  params,
}: {
  params: Promise<{ storeId: string }>;
}) {
  const { storeId } = await params;
  await requireAdminStorePage(storeId);
  return (
    <main className="admin-shell admin-editor-shell">
      <AdminProductEditor productId={null} storeId={storeId} />
    </main>
  );
}
