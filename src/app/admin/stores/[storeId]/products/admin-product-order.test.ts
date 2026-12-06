import { describe, expect, it } from "vitest";
import type { AdminProduct } from "@/server/admin-products/admin-product-repository";
import { moveAdminProduct } from "./admin-product-order";

function product(id: string, displayOrder: number): AdminProduct {
  return {
    availabilityStatus: "available",
    contentQuantity: 1,
    createdAt: "2026-09-01T00:00:00+00:00",
    currentPrice: null,
    description: "",
    displayOrder,
    id,
    imagePath: null,
    name: id,
    publicationStatus: "published",
    updatedAt: "2026-09-01T00:00:00+00:00",
  };
}

describe("moveAdminProduct", () => {
  const products = [product("a", 10), product("b", 20), product("c", 30)];

  it("moves a product down to the target position and normalizes display order", () => {
    const result = moveAdminProduct(products, "a", "c");

    expect(
      result.map(({ id, displayOrder }) => ({ displayOrder, id })),
    ).toEqual([
      { displayOrder: 1, id: "b" },
      { displayOrder: 2, id: "c" },
      { displayOrder: 3, id: "a" },
    ]);
    expect(products.map((item) => item.id)).toEqual(["a", "b", "c"]);
  });

  it("moves a product up to the target position", () => {
    expect(moveAdminProduct(products, "c", "a").map((item) => item.id)).toEqual(
      ["c", "a", "b"],
    );
  });

  it.each([
    ["missing", "a"],
    ["a", "missing"],
    ["a", "a"],
  ])(
    "returns the same collection for a no-op move from %s to %s",
    (source, target) => {
      expect(moveAdminProduct(products, source, target)).toBe(products);
    },
  );
});
