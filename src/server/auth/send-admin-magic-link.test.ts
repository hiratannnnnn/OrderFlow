import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { Database } from "@/lib/supabase/database.types";
import { sendAdminMagicLink } from "./send-admin-magic-link";

describe("sendAdminMagicLink", () => {
  it.each([
    { data: {}, error: null },
    { data: {}, error: { message: "account not found" } },
  ])("does not expose whether the administrator exists", async (result) => {
    const signInWithOtp = vi.fn().mockResolvedValue(result);

    await expect(
      sendAdminMagicLink({
        client: {
          auth: { signInWithOtp },
        } as unknown as SupabaseClient<Database>,
        email: "admin@example.invalid",
        redirectTo: "https://orders.example.test/auth/callback",
      }),
    ).resolves.toBeUndefined();
    expect(signInWithOtp).toHaveBeenCalledWith({
      email: "admin@example.invalid",
      options: {
        emailRedirectTo: "https://orders.example.test/auth/callback",
        shouldCreateUser: false,
      },
    });
  });
});
