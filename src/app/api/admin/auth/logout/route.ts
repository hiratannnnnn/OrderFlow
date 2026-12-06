import { AppError } from "@/lib/errors/app-error";
import { getServerEnv } from "@/server/config/env";
import { createUserSupabaseClient } from "@/server/supabase/user-client";
import { createAdminLogoutPostHandler } from "./admin-logout-post-handler";

export const POST = createAdminLogoutPostHandler(() => ({
  appOrigin: getServerEnv().APP_ORIGIN,
  signOut: async () => {
    const client = await createUserSupabaseClient();
    const { error } = await client.auth.signOut({ scope: "local" });
    if (error !== null) {
      throw new AppError({
        cause: error,
        code: "AUTH_LOGOUT_FAILED",
        message: "ログアウトできませんでした。",
        status: 503,
      });
    }
  },
}));
