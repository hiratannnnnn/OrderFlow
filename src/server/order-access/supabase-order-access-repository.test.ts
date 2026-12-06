import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { AppError } from "@/lib/errors/app-error";
import type { Database } from "@/lib/supabase/database.types";
import { SupabaseOrderAccessRepository } from "./supabase-order-access-repository";

describe("SupabaseOrderAccessRepository", () => {
  it("maps reusable email-link validation and its expiry", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: "2026-09-02T00:00:00+00:00",
      error: null,
    });
    const repository = new SupabaseOrderAccessRepository({
      rpc,
    } as unknown as SupabaseClient<Database>);

    await expect(
      repository.validateEmailLink({
        publicReference: "ord_123456789012345678",
        tokenHash: "h".repeat(43),
      }),
    ).resolves.toEqual(new Date("2026-09-02T00:00:00.000Z"));
    expect(rpc).toHaveBeenCalledWith("validate_order_email_access_token", {
      p_public_reference: "ord_123456789012345678",
      p_token_hash: "h".repeat(43),
    });
  });

  it("hides expired, revoked, invalid, and missing credentials behind one error", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { message: "ORDER_ACCESS_DENIED" },
    });
    const repository = new SupabaseOrderAccessRepository({
      rpc,
    } as unknown as SupabaseClient<Database>);

    await expect(
      repository.validateEmailLink({
        publicReference: "ord_123456789012345678",
        tokenHash: "x".repeat(43),
      }),
    ).rejects.toMatchObject({
      code: "ORDER_NOT_FOUND",
      status: 404,
    } satisfies Partial<AppError>);
  });
});
