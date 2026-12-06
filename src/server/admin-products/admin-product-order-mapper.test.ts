import { describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors/app-error";
import { mapAdminProductOrder } from "./admin-product-order-mapper";

describe("admin product order mapper", () => {
  it("maps the allowlisted order response", () => {
    expect(
      mapAdminProductOrder({
        products: [
          {
            display_order: 1,
            id: "c5000000-0000-4000-8000-000000000001",
          },
        ],
      }),
    ).toEqual({
      products: [
        {
          displayOrder: 1,
          id: "c5000000-0000-4000-8000-000000000001",
        },
      ],
    });
  });

  it("rejects malformed and overexposed responses", () => {
    expect(() =>
      mapAdminProductOrder({
        products: [{ display_order: 0, id: "not-a-uuid", tenant_id: "secret" }],
      }),
    ).toThrowError(AppError);
  });
});
