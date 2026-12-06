export const fixture: Readonly<{
  adminEmail: string;
  adminUserId: string;
  otherStoreId: string;
  productId: string;
  secondProductId: string;
  storeId: string;
  storeSlug: string;
  tenantId: string;
  thirdProductId: string;
}>;

export const cleanupSql: string;
export const cleanupDevelopmentSql: string;
export const adminMembershipSql: string;
export const setupSql: string;
export const setupDevelopmentSql: string;

export function readLocalSupabaseStatus(): Readonly<{
  API_URL: string;
  MAILPIT_URL: string;
  PUBLISHABLE_KEY: string;
  SECRET_KEY: string;
}>;

export function queryLocalSql(sql: string): string;
export function runLocalSql(sql: string): void;
