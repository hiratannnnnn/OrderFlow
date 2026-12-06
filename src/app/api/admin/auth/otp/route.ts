import { getServerEnv } from "@/server/config/env";
import { createRuntimePublicRequestGuard } from "@/server/http/runtime-public-request-guard";
import { sendAdminMagicLink } from "@/server/auth/send-admin-magic-link";
import { createAdminSupabaseClient } from "@/server/supabase/admin-client";
import { createUserSupabaseClient } from "@/server/supabase/user-client";
import { createAdminOtpPostHandler } from "./admin-otp-post-handler";

export const POST = createAdminOtpPostHandler(() => {
  const env = getServerEnv();
  const adminClient = createAdminSupabaseClient();
  return {
    guard: createRuntimePublicRequestGuard(adminClient),
    send: async (email: string) =>
      sendAdminMagicLink({
        client: await createUserSupabaseClient(),
        email,
        redirectTo: new URL("/auth/callback", env.APP_ORIGIN).toString(),
      }),
  };
});
