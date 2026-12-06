import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";
import type { Json } from "@/lib/supabase/database.types";
import {
  DELIVERY_STATUSES,
  ORDER_STATUSES,
  PAYMENT_STATUSES,
  PREPARATION_STATUSES,
} from "@/server/domain/order-state";
import { deliveryAddressInputSchema } from "@/server/delivery-quotes/delivery-address";
import type {
  AdminOrderDetail,
  AdminOrderPage,
  AdminOrderSummary,
} from "./admin-order-repository";

const timestampSchema = z.iso.datetime({ offset: true });
const moneySchema = z.number().int().nonnegative();
const orderIdSchema = z.uuid();
const optionSchema = z
  .object({ name: z.string().min(1), value: z.string().min(1) })
  .strict();

const summarySchema = z
  .object({
    created_at: timestampSchema,
    currency: z.literal("JPY"),
    customer_name: z.string().min(1).max(200),
    delivery_status: z.enum(DELIVERY_STATUSES),
    id: orderIdSchema,
    order_status: z.enum(ORDER_STATUSES),
    payment_status: z.enum(PAYMENT_STATUSES),
    preparation_status: z.enum(PREPARATION_STATUSES),
    public_reference: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/),
    requested_delivery_at: timestampSchema,
    total: moneySchema,
    total_quantity: z.number().int().positive(),
  })
  .strict();

const cursorSchema = z
  .object({ created_at: timestampSchema, id: orderIdSchema })
  .strict();

const listSchema = z
  .object({
    next_cursor: cursorSchema.nullable(),
    orders: z.array(summarySchema),
  })
  .strict();

const detailSchema = summarySchema
  .omit({ delivery_status: true })
  .extend({
    customer_email: z.email().max(320),
    customer_phone: z.string().min(5).max(40),
    delivery: z
      .object({
        estimated_dropoff_at: timestampSchema.nullable(),
        estimated_pickup_at: timestampSchema.nullable(),
        failure_code: z.string().min(1).max(200).nullable(),
        status: z.enum(DELIVERY_STATUSES),
      })
      .strict(),
    delivery_address: deliveryAddressInputSchema,
    delivery_fee: moneySchema,
    items: z.array(
      z
        .object({
          id: orderIdSchema,
          line_total: moneySchema,
          name: z.string().min(1).max(200),
          options: z.array(optionSchema),
          quantity: z.number().int().positive(),
          tax_amount: moneySchema,
          tax_rate_basis_points: z.number().int().min(0).max(10000),
          unit_price: moneySchema,
        })
        .strict(),
    ),
    subtotal: moneySchema,
    tax_total: moneySchema,
    updated_at: timestampSchema,
  })
  .strict();

export function mapAdminOrderPage(payload: Json): AdminOrderPage {
  const parsed = listSchema.safeParse(payload);
  if (!parsed.success) throw invalidPayload("list_admin_orders", parsed.error);
  return {
    nextCursor:
      parsed.data.next_cursor === null
        ? null
        : {
            createdAt: parsed.data.next_cursor.created_at,
            id: parsed.data.next_cursor.id,
          },
    orders: parsed.data.orders.map(mapSummary),
  };
}

export function mapAdminOrderDetail(payload: Json): AdminOrderDetail {
  const parsed = detailSchema.safeParse(payload);
  if (!parsed.success) throw invalidPayload("get_admin_order", parsed.error);
  const value = parsed.data;
  return {
    createdAt: value.created_at,
    currency: value.currency,
    customerEmail: value.customer_email,
    customerName: value.customer_name,
    customerPhone: value.customer_phone,
    delivery: {
      estimatedDropoffAt: value.delivery.estimated_dropoff_at,
      estimatedPickupAt: value.delivery.estimated_pickup_at,
      failureCode: value.delivery.failure_code,
      status: value.delivery.status,
    },
    deliveryAddress: value.delivery_address,
    deliveryFee: value.delivery_fee,
    id: value.id,
    items: value.items.map((item) => ({
      id: item.id,
      lineTotal: item.line_total,
      name: item.name,
      options: item.options,
      quantity: item.quantity,
      taxAmount: item.tax_amount,
      taxRateBasisPoints: item.tax_rate_basis_points,
      unitPrice: item.unit_price,
    })),
    orderStatus: value.order_status,
    paymentStatus: value.payment_status,
    preparationStatus: value.preparation_status,
    publicReference: value.public_reference,
    requestedDeliveryAt: value.requested_delivery_at,
    subtotal: value.subtotal,
    taxTotal: value.tax_total,
    total: value.total,
    totalQuantity: value.total_quantity,
    updatedAt: value.updated_at,
  };
}

function mapSummary(value: z.infer<typeof summarySchema>): AdminOrderSummary {
  return {
    createdAt: value.created_at,
    currency: value.currency,
    customerName: value.customer_name,
    deliveryStatus: value.delivery_status,
    id: value.id,
    orderStatus: value.order_status,
    paymentStatus: value.payment_status,
    preparationStatus: value.preparation_status,
    publicReference: value.public_reference,
    requestedDeliveryAt: value.requested_delivery_at,
    total: value.total,
    totalQuantity: value.total_quantity,
  };
}

function invalidPayload(operation: string, cause: unknown): AppError {
  return new AppError({
    cause,
    code: "DATABASE_RESPONSE_INVALID",
    details: { operation },
    message: "データベースから不正な応答を受け取りました。",
    status: 500,
  });
}
