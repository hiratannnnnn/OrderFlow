import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

export async function sendAdminMagicLink(options: {
  client: SupabaseClient<Database>;
  email: string;
  redirectTo: string;
}): Promise<void> {
  await options.client.auth.signInWithOtp({
    email: options.email,
    options: {
      emailRedirectTo: options.redirectTo,
      shouldCreateUser: false,
    },
  });
  // Deliberately return the same result for existing and unknown accounts.
}
