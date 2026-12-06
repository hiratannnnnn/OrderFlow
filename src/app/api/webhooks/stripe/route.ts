import { createAdminSupabaseClient } from "@/server/supabase/admin-client";
import { createStripeWebhookVerifier } from "@/server/integrations/stripe/stripe-webhook";
import { parseStripeWebhookEnv } from "@/server/integrations/stripe/stripe-env";
import { SupabaseStripeWebhookRepository } from "@/server/integrations/stripe/stripe-webhook-repository";
import { createStripeWebhookPostHandler } from "./stripe-webhook-post-handler";

export const POST = createStripeWebhookPostHandler(() => {
  const verifier = createStripeWebhookVerifier(
    parseStripeWebhookEnv(process.env),
  );
  const repository = new SupabaseStripeWebhookRepository(
    createAdminSupabaseClient(),
  );
  return {
    process: (event, requestId) => repository.process(event, requestId),
    verify: (rawBody, headers) => verifier.verify(rawBody, headers),
  };
});
