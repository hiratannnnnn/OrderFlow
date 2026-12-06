import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";
import type { Json } from "@/lib/supabase/database.types";
import {
  PRODUCT_AVAILABILITY_STATUSES,
  PRODUCT_PUBLICATION_STATUSES,
  type AdminProduct,
  type AdminProductCatalog,
} from "./admin-product-repository";

const timestampSchema = z.iso.datetime({ offset: true });
const priceSchema = z
  .object({
    amount: z.number().int().nonnegative(),
    currency: z.literal("JPY"),
    effective_from: timestampSchema,
    tax_rate_basis_points: z.number().int().min(0).max(10000),
    tax_rule_id: z.uuid(),
  })
  .strict();
const productSchema = z
  .object({
    availability_status: z.enum(PRODUCT_AVAILABILITY_STATUSES),
    content_quantity: z.number().int().min(1).max(10_000),
    created_at: timestampSchema,
    current_price: priceSchema.nullable(),
    description: z.string().max(5000),
    display_order: z.number().int().nonnegative(),
    id: z.uuid(),
    image_path: z.string().min(1).max(1024).nullable(),
    name: z.string().min(1).max(200),
    publication_status: z.enum(PRODUCT_PUBLICATION_STATUSES),
    updated_at: timestampSchema,
  })
  .strict();
const catalogSchema = z
  .object({
    products: z.array(productSchema),
    tax_rules: z.array(
      z
        .object({
          code: z.string().regex(/^[a-z][a-z0-9_]{0,49}$/),
          id: z.uuid(),
          rate_basis_points: z.number().int().min(0).max(10000),
        })
        .strict(),
    ),
  })
  .strict();

export function mapAdminProduct(payload: Json): AdminProduct {
  const parsed = productSchema.safeParse(payload);
  if (!parsed.success) throw invalidPayload("save_admin_product", parsed.error);
  return mapProduct(parsed.data);
}

export function mapAdminProductCatalog(payload: Json): AdminProductCatalog {
  const parsed = catalogSchema.safeParse(payload);
  if (!parsed.success) {
    throw invalidPayload("list_admin_products", parsed.error);
  }
  return {
    products: parsed.data.products.map(mapProduct),
    taxRules: parsed.data.tax_rules.map((taxRule) => ({
      code: taxRule.code,
      id: taxRule.id,
      rateBasisPoints: taxRule.rate_basis_points,
    })),
  };
}

function mapProduct(value: z.infer<typeof productSchema>): AdminProduct {
  return {
    availabilityStatus: value.availability_status,
    contentQuantity: value.content_quantity,
    createdAt: value.created_at,
    currentPrice:
      value.current_price === null
        ? null
        : {
            amount: value.current_price.amount,
            currency: value.current_price.currency,
            effectiveFrom: value.current_price.effective_from,
            taxRateBasisPoints: value.current_price.tax_rate_basis_points,
            taxRuleId: value.current_price.tax_rule_id,
          },
    description: value.description,
    displayOrder: value.display_order,
    id: value.id,
    imagePath: value.image_path,
    name: value.name,
    publicationStatus: value.publication_status,
    updatedAt: value.updated_at,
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
