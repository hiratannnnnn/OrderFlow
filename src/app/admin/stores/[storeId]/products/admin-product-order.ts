import type { AdminProduct } from "@/server/admin-products/admin-product-repository";

export function moveAdminProduct(
  products: readonly AdminProduct[],
  sourceId: string,
  targetId: string,
): readonly AdminProduct[] {
  const sourceIndex = products.findIndex((product) => product.id === sourceId);
  const targetIndex = products.findIndex((product) => product.id === targetId);
  if (sourceIndex < 0 || targetIndex < 0 || sourceIndex === targetIndex) {
    return products;
  }

  const reordered = [...products];
  const [source] = reordered.splice(sourceIndex, 1);
  if (!source) return products;
  reordered.splice(targetIndex, 0, source);
  return reordered.map((product, index) => ({
    ...product,
    displayOrder: index + 1,
  }));
}
