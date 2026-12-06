import { establishOrderAccess } from "@/server/order-access/establish-order-access";
import { SupabaseOrderAccessRepository } from "@/server/order-access/supabase-order-access-repository";
import { getServerEnv } from "@/server/config/env";
import { createAdminSupabaseClient } from "@/server/supabase/admin-client";
import { createRuntimePublicRequestGuard } from "@/server/http/runtime-public-request-guard";
import { createOrderAccessGetHandler } from "./order-access-get-handler";

export const GET = createOrderAccessGetHandler(() => {
  const env = getServerEnv();
  const client = createAdminSupabaseClient();
  const repository = new SupabaseOrderAccessRepository(client);
  return {
    appOrigin: env.APP_ORIGIN,
    guard: createRuntimePublicRequestGuard(client),
    establish: (input) => establishOrderAccess({ ...input, repository }),
  };
});
