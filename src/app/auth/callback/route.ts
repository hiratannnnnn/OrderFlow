import { getServerEnv } from "@/server/config/env";
import { createUserSupabaseClient } from "@/server/supabase/user-client";
import { createAuthCallbackGetHandler } from "./auth-callback-get-handler";

export const GET = createAuthCallbackGetHandler(() => ({
  appOrigin: getServerEnv().APP_ORIGIN,
  exchange: async (code: string) => {
    const client = await createUserSupabaseClient();
    const { error } = await client.auth.exchangeCodeForSession(code);
    if (error !== null) throw error;
  },
}));
