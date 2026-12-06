import { describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors/app-error";
import type { PublicMenuRepository } from "@/server/menu/menu-repository";
import { createMenuGetHandler } from "./menu-get-handler";

const requestUrl = "https://orders.example.test/api/stores/test-store/menu";
const context = { params: Promise.resolve({ storeSlug: "test-store" }) };

function repository(
  findByStoreSlug: PublicMenuRepository["findByStoreSlug"],
): PublicMenuRepository {
  return { findByStoreSlug };
}

describe("public menu route", () => {
  it("returns a cacheable public menu without the internal store ID", async () => {
    const findByStoreSlug = vi.fn().mockResolvedValue({
      items: [
        {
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
    const handler = createMenuGetHandler(() => ({
      repository: repository(findByStoreSlug),
    }));

    const response = await handler(
      new Request(requestUrl, {
        headers: { "x-request-id": "request-menu-001" },
      }),
      context,
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe(
      "public, max-age=0, s-maxage=60, stale-while-revalidate=300",
    );
    expect(response.headers.get("x-request-id")).toBe("request-menu-001");
    expect(response.headers.get("set-cookie")).toBeNull();
    const body = await response.json();
    expect(body).toEqual({
      data: {
        items: [
          {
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
        store: { name: "Store", slug: "test-store" },
      },
    });
    expect(JSON.stringify(body)).not.toContain(
      "32000000-0000-0000-0000-000000000001",
    );
    expect(JSON.stringify(body)).not.toContain("provider");
    expect(findByStoreSlug).toHaveBeenCalledWith("test-store");
  });

  it("rejects an invalid slug before querying the repository", async () => {
    const findByStoreSlug = vi.fn();
    const handler = createMenuGetHandler(() => ({
      repository: repository(findByStoreSlug),
    }));

    const response = await handler(new Request(requestUrl), {
      params: Promise.resolve({ storeSlug: "Invalid Slug" }),
    });

    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "STORE_SLUG_INVALID", request_id: expect.any(String) },
    });
    expect(findByStoreSlug).not.toHaveBeenCalled();
  });

  it("preserves a known public error without exposing its database cause", async () => {
    const findByStoreSlug = vi.fn().mockRejectedValue(
      new AppError({
        cause: new Error("raw database role and query"),
        code: "STORE_NOT_FOUND",
        message: "店舗が見つかりません。",
        status: 404,
      }),
    );
    const handler = createMenuGetHandler(() => ({
      repository: repository(findByStoreSlug),
    }));

    const response = await handler(
      new Request(requestUrl, {
        headers: { "x-request-id": "request-menu-404" },
      }),
      context,
    );

    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-request-id")).toBe("request-menu-404");
    const serialized = JSON.stringify(await response.json());
    expect(serialized).toContain("STORE_NOT_FOUND");
    expect(serialized).not.toContain("raw database role and query");
    expect(serialized).not.toContain("stack");
  });

  it("sanitizes an unknown repository failure", async () => {
    const findByStoreSlug = vi
      .fn()
      .mockRejectedValue(new Error("SUPABASE_SECRET_KEY=must-not-leak"));
    const handler = createMenuGetHandler(() => ({
      repository: repository(findByStoreSlug),
    }));

    const response = await handler(new Request(requestUrl), context);

    expect(response.status).toBe(500);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const serialized = JSON.stringify(await response.json());
    expect(serialized).toContain("INTERNAL_ERROR");
    expect(serialized).not.toContain("SUPABASE_SECRET_KEY");
    expect(serialized).not.toContain("must-not-leak");
    expect(serialized).not.toContain("stack");
  });
});
