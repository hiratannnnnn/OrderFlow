import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";
import type { Json } from "@/lib/supabase/database.types";
import type { PublicMenu } from "@/server/menu/menu-repository";

const postgresUuidSchema = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);

const menuPayloadSchema = z.object({
  acceptance_rules: z.array(
    z.object({
      lead_time_max_minutes: z.number().int().positive().nullable(),
      lead_time_min_minutes: z.number().int().nonnegative(),
      max_total_quantity: z.number().int().positive().nullable(),
    }),
  ),
  items: z.array(
    z.object({
      content_quantity: z.number().int().min(1).max(10_000),
      currency: z.string().regex(/^[A-Z]{3}$/),
      description: z.string(),
      display_order: z.number().int().nonnegative(),
      image_path: z.string().nullable(),
      product_id: postgresUuidSchema,
      product_name: z.string().min(1),
      tax_rate_basis_points: z.number().int().min(0).max(10_000),
      unit_price: z.number().int().nonnegative(),
    }),
  ),
  store_id: postgresUuidSchema,
  store_name: z.string().min(1),
  store_slug: z.string().min(1),
});

export function mapPublicMenuPayload(payload: Json): PublicMenu {
  const parsed = menuPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    throw new AppError({
      code: "DATABASE_RESPONSE_INVALID",
      details: { operation: "get_public_menu" },
      message: "データベースから不正な応答を受け取りました。",
      status: 500,
    });
  }

  return {
    acceptanceRules: parsed.data.acceptance_rules.map((rule) => ({
      leadTimeMaxMinutes: rule.lead_time_max_minutes,
      leadTimeMinMinutes: rule.lead_time_min_minutes,
      maxTotalQuantity: rule.max_total_quantity,
    })),
    items: parsed.data.items.map((item) => ({
      contentQuantity: item.content_quantity,
      currency: item.currency,
      description: item.description,
      displayOrder: item.display_order,
      imagePath: item.image_path,
      productId: item.product_id,
      productName: item.product_name,
      taxRateBasisPoints: item.tax_rate_basis_points,
      unitPrice: item.unit_price,
    })),
    storeId: parsed.data.store_id,
    storeName: parsed.data.store_name,
    storeSlug: parsed.data.store_slug,
  };
}
