import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { getPublicApiSecurityEnv, getServerEnv } from "@/server/config/env";
import { createPublicRequestGuard } from "./public-request-guard";
import { SupabasePublicRateLimitRepository } from "./supabase-public-rate-limit-repository";

export function createRuntimePublicRequestGuard(
  client: SupabaseClient<Database>,
) {
  const serverEnv = getServerEnv();
  const securityEnv = getPublicApiSecurityEnv();
  return createPublicRequestGuard({
    appOrigin: serverEnv.APP_ORIGIN,
    rateLimitRepository: new SupabasePublicRateLimitRepository(client),
    rateLimitSecret: securityEnv.PUBLIC_API_RATE_LIMIT_SECRET,
    trustedProxy: securityEnv.PUBLIC_API_TRUSTED_PROXY,
  });
}
