import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";
import type { Json } from "@/lib/supabase/database.types";
import type { AdminProductOrder } from "./admin-product-repository";

const payloadSchema = z
  .object({
    products: z.array(
      z
        .object({
          display_order: z.number().int().min(1).max(1_000),
          id: z.uuid(),
        })
        .strict(),
    ),
  })
  .strict();

export function mapAdminProductOrder(payload: Json): AdminProductOrder {
  const parsed = payloadSchema.safeParse(payload);
  if (!parsed.success) {
    throw new AppError({
      cause: parsed.error,
      code: "DATABASE_RESPONSE_INVALID",
      details: { operation: "reorder_admin_products" },
      message: "データベースから不正な応答を受け取りました。",
      status: 500,
    });
  }
  return {
    products: parsed.data.products.map((product) => ({
      displayOrder: product.display_order,
      id: product.id,
    })),
  };
}
