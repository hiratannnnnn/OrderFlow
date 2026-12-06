import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireAdminStorePage } from "@/app/admin/require-admin-store-page";
import { AdminProductEditor } from "../admin-product-editor";

export const metadata: Metadata = { title: "商品編集 | 店舗管理" };

export default async function EditAdminProductPage({
  params,
}: {
  params: Promise<{ productId: string; storeId: string }>;
}) {
  const { productId, storeId } = await params;
  await requireAdminStorePage(storeId);
  if (!z.uuid().safeParse(productId).success) {
    notFound();
  }
  return (
    <main className="admin-shell admin-editor-shell">
      <AdminProductEditor productId={productId} storeId={storeId} />
    </main>
  );
}
