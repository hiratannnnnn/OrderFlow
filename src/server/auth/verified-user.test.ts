import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { Database } from "@/lib/supabase/database.types";
import { getVerifiedUserId } from "./verified-user";

describe("getVerifiedUserId", () => {
  it("returns only the user validated by the Auth server", async () => {
    const getUser = vi.fn().mockResolvedValue({
      data: { user: { id: "81000000-0000-4000-8000-000000000001" } },
      error: null,
    });

    await expect(
      getVerifiedUserId({
        auth: { getUser },
      } as unknown as SupabaseClient<Database>),
    ).resolves.toBe("81000000-0000-4000-8000-000000000001");
    expect(getUser).toHaveBeenCalledOnce();
  });

  it.each([
    { data: { user: null }, error: null },
    { data: { user: null }, error: { message: "expired" } },
  ])(
    "treats a missing or rejected session as unauthenticated",
    async (result) => {
      await expect(
        getVerifiedUserId({
          auth: { getUser: vi.fn().mockResolvedValue(result) },
        } as unknown as SupabaseClient<Database>),
      ).resolves.toBeNull();
    },
  );
});
