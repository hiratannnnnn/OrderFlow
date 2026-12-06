import type { DeliveryAddress } from "@/server/delivery-quotes/delivery-address";

export type DeliveryContact = Readonly<{
  address: DeliveryAddress;
  name: string;
  phone: string;
}>;

export type DeliveryProviderInput = Readonly<{
  dropoff: DeliveryContact;
  externalId: string;
  manifestItems: readonly Readonly<{
    name: string;
    quantity: number;
  }>[];
  manifestReference: string;
  pickup: DeliveryContact;
  providerQuoteId: string;
  providerStoreId: string | null;
}>;

export type DeliveryProviderResult = Readonly<{
  currency: string;
  deliveryFee: number;
  estimatedDropoffAt: Date | null;
  estimatedPickupAt: Date | null;
  providerDeliveryId: string;
  providerQuoteId: string;
}>;

export interface DeliveryProvider {
  readonly providerName: string;
  createDelivery(input: DeliveryProviderInput): Promise<DeliveryProviderResult>;
}
