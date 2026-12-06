export const PRODUCT_AVAILABILITY_STATUSES = [
  "available",
  "sold_out",
  "suspended",
] as const;
export const PRODUCT_PUBLICATION_STATUSES = [
  "draft",
  "published",
  "archived",
] as const;

export type ProductAvailabilityStatus =
  (typeof PRODUCT_AVAILABILITY_STATUSES)[number];
export type ProductPublicationStatus =
  (typeof PRODUCT_PUBLICATION_STATUSES)[number];

export type AdminProductPrice = Readonly<{
  amount: number;
  currency: "JPY";
  effectiveFrom: string;
  taxRateBasisPoints: number;
  taxRuleId: string;
}>;

export type AdminProduct = Readonly<{
  availabilityStatus: ProductAvailabilityStatus;
  contentQuantity: number;
  createdAt: string;
  currentPrice: AdminProductPrice | null;
  description: string;
  displayOrder: number;
  id: string;
  imagePath: string | null;
  name: string;
  publicationStatus: ProductPublicationStatus;
  updatedAt: string;
}>;

export type AdminTaxRule = Readonly<{
  code: string;
  id: string;
  rateBasisPoints: number;
}>;

export type AdminProductCatalog = Readonly<{
  products: readonly AdminProduct[];
  taxRules: readonly AdminTaxRule[];
}>;

export type AdminProductOrder = Readonly<{
  products: readonly Readonly<{ displayOrder: number; id: string }>[];
}>;

export type SaveAdminProductInput = Readonly<{
  actorUserId: string;
  amount: number;
  availabilityStatus: ProductAvailabilityStatus;
  contentQuantity: number;
  description: string;
  displayOrder: number;
  name: string;
  productId: string | null;
  publicationStatus: ProductPublicationStatus;
  requestHash: string;
  requestId: string;
  storeId: string;
  taxRuleId: string;
}>;

export type ReorderAdminProductsInput = Readonly<{
  actorUserId: string;
  productIds: readonly string[];
  requestHash: string;
  requestId: string;
  storeId: string;
}>;

export interface AdminProductRepository {
  list(storeId: string): Promise<AdminProductCatalog>;
  reorder(input: ReorderAdminProductsInput): Promise<AdminProductOrder>;
  save(input: SaveAdminProductInput): Promise<AdminProduct>;
}
