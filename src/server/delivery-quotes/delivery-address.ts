import { createHash } from "node:crypto";
import { z } from "zod";

const coordinateSchema = z.number().finite();

export const deliveryAddressInputSchema = z
  .object({
    city: z.string().trim().min(1).max(100),
    countryCode: z.literal("JP"),
    latitude: coordinateSchema.min(-90).max(90).optional(),
    longitude: coordinateSchema.min(-180).max(180).optional(),
    postalCode: z
      .string()
      .trim()
      .regex(/^\d{3}-?\d{4}$/),
    state: z.string().trim().min(1).max(100),
    streetAddress: z.array(z.string().trim().min(1).max(200)).min(1).max(2),
  })
  .strict()
  .superRefine((address, context) => {
    if (
      (address.latitude === undefined) !==
      (address.longitude === undefined)
    ) {
      context.addIssue({
        code: "custom",
        message: "latitude and longitude must be supplied together",
        path: [address.latitude === undefined ? "latitude" : "longitude"],
      });
    }
  });

export type DeliveryAddress = Readonly<
  z.infer<typeof deliveryAddressInputSchema>
>;

export function normalizeDeliveryAddress(
  address: DeliveryAddress,
): DeliveryAddress {
  return {
    city: address.city.trim(),
    countryCode: address.countryCode,
    ...(address.latitude === undefined ? {} : { latitude: address.latitude }),
    ...(address.longitude === undefined
      ? {}
      : { longitude: address.longitude }),
    postalCode: address.postalCode.replace("-", ""),
    state: address.state.trim(),
    streetAddress: address.streetAddress.map((line) => line.trim()),
  };
}

export function fingerprintDeliveryAddress(address: DeliveryAddress): string {
  const normalized = normalizeDeliveryAddress(address);
  const canonical = JSON.stringify({
    city: normalized.city,
    countryCode: normalized.countryCode,
    latitude: normalized.latitude ?? null,
    longitude: normalized.longitude ?? null,
    postalCode: normalized.postalCode,
    state: normalized.state,
    streetAddress: normalized.streetAddress,
  });

  return createHash("sha256").update(canonical).digest("base64url");
}
