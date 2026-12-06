import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";
import type { Json } from "@/lib/supabase/database.types";
import type { CheckoutContext } from "./checkout-repository";

const postgresUuidSchema = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);

const checkoutContextSchema = z.object({
  amount: z.number().int().nonnegative(),
  currency: z.literal("JPY"),
  decision: z.enum(["execute", "replay"]),
  order_id: postgresUuidSchema,
  payment_id: postgresUuidSchema,
  provider_checkout_id: z.string().min(1).nullable(),
  public_reference: z.string().min(16).max(64),
  redirect_url: z.string().url().nullable(),
  store_id: postgresUuidSchema,
});

export function mapCheckoutContext(payload: Json): CheckoutContext {
  const parsed = checkoutContextSchema.safeParse(payload);
  if (!parsed.success) {
    throw new AppError({
      code: "DATABASE_RESPONSE_INVALID",
      details: { operation: "checkout" },
      message: "データベースから不正な応答を受け取りました。",
      status: 500,
    });
  }
  return {
    amount: parsed.data.amount,
    currency: parsed.data.currency,
    decision: parsed.data.decision,
    orderId: parsed.data.order_id,
    paymentId: parsed.data.payment_id,
    providerCheckoutId: parsed.data.provider_checkout_id,
    publicReference: parsed.data.public_reference,
    redirectUrl: parsed.data.redirect_url,
    storeId: parsed.data.store_id,
  };
}
