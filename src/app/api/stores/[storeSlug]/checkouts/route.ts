import { startCheckout } from "@/server/checkouts/start-checkout";
import { SupabaseCheckoutRepository } from "@/server/checkouts/supabase-checkout-repository";
import { getServerEnv } from "@/server/config/env";
import { getPaymentCheckoutProvider } from "@/server/integrations/payment-checkout-provider";
import { createRuntimePublicRequestGuard } from "@/server/http/runtime-public-request-guard";
import { createAdminSupabaseClient } from "@/server/supabase/admin-client";
import { createCheckoutPostHandler } from "./checkout-post-handler";

export const POST = createCheckoutPostHandler(() => {
  const env = getServerEnv();
  const client = createAdminSupabaseClient();
  const repository = new SupabaseCheckoutRepository(client);
  const paymentProvider = getPaymentCheckoutProvider({
    appOrigin: env.APP_ORIGIN,
  });
  return {
    appOrigin: env.APP_ORIGIN,
    guard: createRuntimePublicRequestGuard(client),
    start: (input) =>
      startCheckout({
        ...input,
        paymentProvider,
        repository,
      }),
  };
});
