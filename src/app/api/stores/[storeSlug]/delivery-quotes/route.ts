import { createDeliveryQuote } from "@/server/delivery-quotes/create-delivery-quote";
import { SupabaseDeliveryQuoteRepository } from "@/server/delivery-quotes/supabase-delivery-quote-repository";
import { getDeliveryQuoteProvider } from "@/server/integrations/delivery-quote-provider";
import { createRuntimePublicRequestGuard } from "@/server/http/runtime-public-request-guard";
import { createAdminSupabaseClient } from "@/server/supabase/admin-client";
import { createDeliveryQuotePostHandler } from "./delivery-quote-post-handler";

export const POST = createDeliveryQuotePostHandler(() => {
  const client = createAdminSupabaseClient();
  return {
    create: ({ body, storeSlug }) =>
      createDeliveryQuote({
        body,
        provider: getDeliveryQuoteProvider(),
        repository: new SupabaseDeliveryQuoteRepository(client),
        storeSlug,
      }),
    guard: createRuntimePublicRequestGuard(client),
  };
});
