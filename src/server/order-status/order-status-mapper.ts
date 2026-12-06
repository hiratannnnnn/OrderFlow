import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";
import type { Json } from "@/lib/supabase/database.types";
import {
  DELIVERY_STATUSES,
  ORDER_STATUSES,
  PAYMENT_STATUSES,
  PREPARATION_STATUSES,
} from "@/server/domain/order-state";
import type { CustomerOrderStatus } from "./order-status-repository";

const isoTimestampSchema = z.iso.datetime({ offset: true });
const moneySchema = z.number().int().nonnegative();
const optionSchema = z
  .object({ name: z.string().min(1), value: z.string().min(1) })
  .strict();
const payloadSchema = z
  .object({
    created_at: isoTimestampSchema,
    currency: z.literal("JPY"),
    delivery_fee: moneySchema,
    delivery_status: z.enum(DELIVERY_STATUSES),
    estimated_dropoff_at: isoTimestampSchema.nullable(),
    estimated_pickup_at: isoTimestampSchema.nullable(),
    items: z.array(
      z
        .object({
          line_total: moneySchema,
          name: z.string().min(1).max(200),
          options: z.array(optionSchema),
          quantity: z.number().int().positive(),
          unit_price: moneySchema,
        })
        .strict(),
    ),
    order_status: z.enum(ORDER_STATUSES),
    payment_status: z.enum(PAYMENT_STATUSES),
    preparation_status: z.enum(PREPARATION_STATUSES),
    public_reference: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/),
    requested_delivery_at: isoTimestampSchema,
    store_slug: z
      .string()
      .min(3)
      .max(63)
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    subtotal: moneySchema,
    tax_total: moneySchema,
    total: moneySchema,
  })
  .strict();

export function mapOrderStatus(payload: Json): CustomerOrderStatus {
  const parsed = payloadSchema.safeParse(payload);
  if (!parsed.success) {
    throw new AppError({
      code: "DATABASE_RESPONSE_INVALID",
      details: { operation: "get_order_status" },
      message: "データベースから不正な応答を受け取りました。",
      status: 500,
    });
  }

  return {
    createdAt: parsed.data.created_at,
    currency: parsed.data.currency,
    delivery: {
      estimatedDropoffAt: parsed.data.estimated_dropoff_at,
      estimatedPickupAt: parsed.data.estimated_pickup_at,
      status: parsed.data.delivery_status,
    },
    deliveryFee: parsed.data.delivery_fee,
    items: parsed.data.items.map((item) => ({
      lineTotal: item.line_total,
      name: item.name,
      options: item.options,
      quantity: item.quantity,
      unitPrice: item.unit_price,
    })),
    orderStatus: parsed.data.order_status,
    paymentStatus: parsed.data.payment_status,
    preparationStatus: parsed.data.preparation_status,
    publicReference: parsed.data.public_reference,
    requestedDeliveryAt: parsed.data.requested_delivery_at,
    storeSlug: parsed.data.store_slug,
    subtotal: parsed.data.subtotal,
    taxTotal: parsed.data.tax_total,
    total: parsed.data.total,
  };
}
