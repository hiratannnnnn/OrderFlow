import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";
import type { Json } from "@/lib/supabase/database.types";
import { deliveryAddressInputSchema } from "./delivery-address";
import type { DeliveryQuoteStoreContext } from "./delivery-quote-repository";

const postgresUuidSchema = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);

const pickupAddressSchema = z.object({
  city: z.string(),
  country: z.literal("JP"),
  state: z.string(),
  street_address: z.array(z.string()),
  zip_code: z.string(),
});

const contextSchema = z.object({
  pickup_address: pickupAddressSchema,
  pickup_latitude: z.number().nullable(),
  pickup_longitude: z.number().nullable(),
  provider_store_id: z.string().nullable(),
  store_id: postgresUuidSchema,
});

export function mapDeliveryQuoteContext(
  payload: Json,
): DeliveryQuoteStoreContext {
  const parsed = contextSchema.safeParse(payload);
  if (!parsed.success)
    throw invalidDatabaseResponse("get_delivery_quote_context");

  const address = deliveryAddressInputSchema.safeParse({
    city: parsed.data.pickup_address.city,
    countryCode: parsed.data.pickup_address.country,
    ...(parsed.data.pickup_latitude === null
      ? {}
      : { latitude: parsed.data.pickup_latitude }),
    ...(parsed.data.pickup_longitude === null
      ? {}
      : { longitude: parsed.data.pickup_longitude }),
    postalCode: parsed.data.pickup_address.zip_code,
    state: parsed.data.pickup_address.state,
    streetAddress: parsed.data.pickup_address.street_address,
  });
  if (!address.success)
    throw invalidDatabaseResponse("get_delivery_quote_context");

  return {
    pickupAddress: address.data,
    providerStoreId: parsed.data.provider_store_id,
    storeId: parsed.data.store_id,
  };
}

function invalidDatabaseResponse(operation: string): AppError {
  return new AppError({
    code: "DATABASE_RESPONSE_INVALID",
    details: { operation },
    message: "データベースから不正な応答を受け取りました。",
    status: 500,
  });
}
