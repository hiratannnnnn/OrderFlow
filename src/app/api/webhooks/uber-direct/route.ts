import { createAdminSupabaseClient } from "@/server/supabase/admin-client";
import { UberWebhookVerifier } from "@/server/integrations/uber-direct/uber-webhook";
import { getUberWebhookEnv } from "@/server/integrations/uber-direct/uber-webhook-env";
import { SupabaseUberWebhookRepository } from "@/server/integrations/uber-direct/uber-webhook-repository";
import { createUberWebhookPostHandler } from "./uber-webhook-post-handler";

export const POST = createUberWebhookPostHandler(() => {
  const env = getUberWebhookEnv();
  const verifier = new UberWebhookVerifier(env.UBER_DIRECT_WEBHOOK_SIGNING_KEY);
  const repository = new SupabaseUberWebhookRepository(
    createAdminSupabaseClient(),
  );
  return {
    receive: (event, requestId) => repository.receive(event, requestId),
    verify: (rawBody, headers) => verifier.verify(rawBody, headers),
  };
});
