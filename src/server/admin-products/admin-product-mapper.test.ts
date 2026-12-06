import { describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors/app-error";
import {
  mapAdminProduct,
  mapAdminProductCatalog,
} from "./admin-product-mapper";

const product = {
  availability_status: "available",
  content_quantity: 6,
  created_at: "2026-08-28T00:00:00+00:00",
  current_price: {
    amount: 1200,
    currency: "JPY",
    effective_from: "2026-08-28T00:00:00+00:00",
    tax_rate_basis_points: 1000,
    tax_rule_id: "c4000000-0000-4000-8000-000000000001",
  },
  description: "Description",
  display_order: 1,
  id: "c5000000-0000-4000-8000-000000000001",
  image_path: null,
  name: "Product",
  publication_status: "published",
  updated_at: "2026-08-28T00:00:00+00:00",
} as const;

describe("admin product mapper", () => {
  it("maps the allowlisted catalog payload", () => {
    expect(
      mapAdminProductCatalog({
        products: [product],
        tax_rules: [
          {
            code: "standard",
            id: "c4000000-0000-4000-8000-000000000001",
            rate_basis_points: 1000,
          },
        ],
      }),
    ).toEqual({
      products: [
        {
          availabilityStatus: "available",
          contentQuantity: 6,
          createdAt: "2026-08-28T00:00:00+00:00",
          currentPrice: {
            amount: 1200,
            currency: "JPY",
            effectiveFrom: "2026-08-28T00:00:00+00:00",
            taxRateBasisPoints: 1000,
            taxRuleId: "c4000000-0000-4000-8000-000000000001",
          },
          description: "Description",
          displayOrder: 1,
          id: "c5000000-0000-4000-8000-000000000001",
          imagePath: null,
          name: "Product",
          publicationStatus: "published",
          updatedAt: "2026-08-28T00:00:00+00:00",
        },
      ],
      taxRules: [
        {
          code: "standard",
          id: "c4000000-0000-4000-8000-000000000001",
          rateBasisPoints: 1000,
        },
      ],
    });
  });

  it("maps a product without a current price", () => {
    expect(
      mapAdminProduct({ ...product, current_price: null }).currentPrice,
    ).toBeNull();
  });

  it("rejects additional internal fields", () => {
    expect(() =>
      mapAdminProductCatalog({
        products: [{ ...product, tenant_id: "secret" }],
        tax_rules: [],
      }),
    ).toThrowError(AppError);
  });
});
