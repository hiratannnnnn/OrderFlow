import type { DeliveryAddress } from "./delivery-address";

export type DeliveryQuoteStoreContext = Readonly<{
  pickupAddress: DeliveryAddress;
  providerStoreId: string | null;
  storeId: string;
}>;

export type SaveDeliveryQuoteInput = Readonly<{
  addressFingerprint: string;
  amount: number;
  currency: string;
  expiresAt: Date;
  provider: string;
  providerQuoteId: string;
  quotedAt: Date;
  requestedDeliveryAt: Date;
  storeId: string;
}>;

export interface DeliveryQuoteRepository {
  findStoreContext(storeSlug: string): Promise<DeliveryQuoteStoreContext>;
  save(input: SaveDeliveryQuoteInput): Promise<string>;
}
