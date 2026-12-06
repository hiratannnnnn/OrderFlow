import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { AppError } from "@/lib/errors/app-error";
import type { Database, Json } from "@/lib/supabase/database.types";
import { getPublicMenu } from "./get-public-menu";
import type { PublicMenuRepository } from "./menu-repository";
import { mapPublicMenuPayload } from "./public-menu-mapper";
import { toPublicMenuResponse } from "./public-menu-response";
import { SupabasePublicMenuRepository } from "./supabase-public-menu-repository";

const payload = {
  acceptance_rules: [
    {
      lead_time_max_minutes: 1440,
      lead_time_min_minutes: 60,
      max_total_quantity: 30,
    },
  ],
  items: [
    {
      content_quantity: 4,
      currency: "JPY",
      description: "Description",
      display_order: 1,
      image_path: null,
      product_id: "33000000-0000-0000-0000-000000000001",
      product_name: "Cream puff",
      tax_rate_basis_points: 800,
      unit_price: 500,
    },
  ],
  store_id: "32000000-0000-0000-0000-000000000001",
  store_name: "Store",
  store_slug: "test-store",
} satisfies Json;

describe("public menu", () => {
  it("maps the database payload to camelCase domain values", () => {
    expect(mapPublicMenuPayload(payload)).toEqual({
      acceptanceRules: [
        {
          leadTimeMaxMinutes: 1440,
          leadTimeMinMinutes: 60,
          maxTotalQuantity: 30,
        },
      ],
      items: [
        {
          contentQuantity: 4,
          currency: "JPY",
          description: "Description",
          displayOrder: 1,
          imagePath: null,
          productId: "33000000-0000-0000-0000-000000000001",
          productName: "Cream puff",
          taxRateBasisPoints: 800,
          unitPrice: 500,
        },
      ],
      storeId: "32000000-0000-0000-0000-000000000001",
      storeName: "Store",
      storeSlug: "test-store",
    });
  });

  it("omits the internal store ID from the public response", () => {
    const response = toPublicMenuResponse(mapPublicMenuPayload(payload));

    expect(response.store).toEqual({ name: "Store", slug: "test-store" });
    expect(response).not.toHaveProperty("storeId");
    expect(response.store).not.toHaveProperty("id");
  });

  it("turns a private Storage reference into a same-origin image URL", () => {
    const imagePath =
      "32000000-0000-4000-8000-000000000001/33000000-0000-4000-8000-000000000001/34000000-0000-4000-8000-000000000001.webp";
    const menu = mapPublicMenuPayload({
      ...payload,
      items: [{ ...payload.items[0], image_path: imagePath }],
    });

    expect(toPublicMenuResponse(menu).items[0]?.imagePath).toBe(
      `/api/product-images/${imagePath}`,
    );
  });

  it("rejects malformed database payloads", () => {
    expect(() =>
      mapPublicMenuPayload({ ...payload, items: [{ unit_price: -1 }] }),
    ).toThrow(
      expect.objectContaining({
        code: "DATABASE_RESPONSE_INVALID",
        status: 500,
      }),
    );
  });

  it("rejects an invalid slug before querying the repository", async () => {
    const repository: PublicMenuRepository = {
      findByStoreSlug: vi.fn(),
    };

    await expect(
      getPublicMenu({ repository, storeSlug: "Invalid Slug" }),
    ).rejects.toMatchObject({
      code: "STORE_SLUG_INVALID",
      status: 400,
    } satisfies Partial<AppError>);
    expect(repository.findByStoreSlug).not.toHaveBeenCalled();
  });

  it("loads and maps a menu through the Supabase RPC", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: payload, error: null });
    const client = { rpc } as unknown as SupabaseClient<Database>;
    const repository = new SupabasePublicMenuRepository(client);

    await expect(repository.findByStoreSlug("test-store")).resolves.toEqual(
      expect.objectContaining({ storeSlug: "test-store" }),
    );
    expect(rpc).toHaveBeenCalledWith("get_public_menu", {
      p_store_slug: "test-store",
    });
  });

  it("maps a missing store without exposing the raw database error", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { message: "STORE_NOT_FOUND" },
    });
    const client = { rpc } as unknown as SupabaseClient<Database>;
    const repository = new SupabasePublicMenuRepository(client);

    await expect(
      repository.findByStoreSlug("missing-store"),
    ).rejects.toMatchObject({
      code: "STORE_NOT_FOUND",
      status: 404,
    } satisfies Partial<AppError>);
  });
});
