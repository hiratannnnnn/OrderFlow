import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { AppError } from "@/lib/errors/app-error";
import type { Database } from "@/lib/supabase/database.types";
import { SupabasePublicRateLimitRepository } from "./supabase-public-rate-limit-repository";

describe("SupabasePublicRateLimitRepository", () => {
  it("maps the atomic RPC result", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: { allowed: true, remaining: 9, retry_after_seconds: 60 },
      error: null,
    });
    const repository = new SupabasePublicRateLimitRepository({
      rpc,
    } as unknown as SupabaseClient<Database>);

    await expect(
      repository.consume({
        keyHash: "h".repeat(43),
        limit: 10,
        scope: "checkout",
        windowSeconds: 60,
      }),
    ).resolves.toEqual({
      allowed: true,
      remaining: 9,
      retryAfterSeconds: 60,
    });
    expect(rpc).toHaveBeenCalledWith("consume_public_rate_limit", {
      p_key_hash: "h".repeat(43),
      p_limit: 10,
      p_scope: "checkout",
      p_window_seconds: 60,
    });
  });

  it.each([
    { data: null, error: { message: "database unavailable" } },
    { data: { allowed: "yes" }, error: null },
  ])("fails closed for a database or response failure", async (response) => {
    const repository = new SupabasePublicRateLimitRepository({
      rpc: vi.fn().mockResolvedValue(response),
    } as unknown as SupabaseClient<Database>);

    await expect(
      repository.consume({
        keyHash: "h".repeat(43),
        limit: 10,
        scope: "checkout",
        windowSeconds: 60,
      }),
    ).rejects.toMatchObject({
      code: "RATE_LIMIT_UNAVAILABLE",
      status: 503,
    } satisfies Partial<AppError>);
  });
});
