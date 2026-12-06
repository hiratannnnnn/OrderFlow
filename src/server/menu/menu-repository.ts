export type PublicMenuItem = Readonly<{
  contentQuantity: number;
  productId: string;
  productName: string;
  description: string;
  imagePath: string | null;
  displayOrder: number;
  unitPrice: number;
  currency: string;
  taxRateBasisPoints: number;
}>;

export type PublicOrderAcceptanceRule = Readonly<{
  leadTimeMinMinutes: number;
  leadTimeMaxMinutes: number | null;
  maxTotalQuantity: number | null;
}>;

export type PublicMenu = Readonly<{
  acceptanceRules: readonly PublicOrderAcceptanceRule[];
  storeId: string;
  storeSlug: string;
  storeName: string;
  items: readonly PublicMenuItem[];
}>;

export interface PublicMenuRepository {
  findByStoreSlug(storeSlug: string): Promise<PublicMenu>;
}
