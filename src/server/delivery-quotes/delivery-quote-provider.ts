import type { DeliveryAddress } from "./delivery-address";

export type DeliveryQuoteProviderInput = Readonly<{
  dropoffAddress: DeliveryAddress;
  pickupAddress: DeliveryAddress;
  providerStoreId: string | null;
  requestedDeliveryAt: Date;
}>;

export type DeliveryQuoteProviderResult = Readonly<{
  amount: number;
  currency: string;
  expiresAt: Date;
  providerQuoteId: string;
  quotedAt: Date;
}>;

export interface DeliveryQuoteProvider {
  readonly providerName: string;
  createQuote(
    input: DeliveryQuoteProviderInput,
  ): Promise<DeliveryQuoteProviderResult>;
}
