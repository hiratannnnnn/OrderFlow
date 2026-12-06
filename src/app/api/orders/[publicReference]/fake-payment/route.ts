import { completeFakePayment } from "@/server/fake-payment/complete-fake-payment";
import { SupabaseFakePaymentRepository } from "@/server/fake-payment/supabase-fake-payment-repository";
import { getServerEnv } from "@/server/config/env";
import { isFakePaymentEnabled } from "@/server/integrations/payment-checkout-provider";
import { createAdminSupabaseClient } from "@/server/supabase/admin-client";
import { createFakePaymentPostHandler } from "./fake-payment-post-handler";

export const POST = createFakePaymentPostHandler(() => {
  const env = getServerEnv();
  const repository = new SupabaseFakePaymentRepository(
    createAdminSupabaseClient(),
  );
  return {
    appOrigin: env.APP_ORIGIN,
    complete: (input) => completeFakePayment({ ...input, repository }),
    enabled: isFakePaymentEnabled(process.env),
  };
});
