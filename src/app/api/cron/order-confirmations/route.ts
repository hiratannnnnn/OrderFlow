import {
  getCronEnv,
  getOrderConfirmationWorkerEnv,
  getServerEnv,
} from "@/server/config/env";
import { getOrderConfirmationEmailProvider } from "@/server/integrations/order-confirmation-email-provider";
import { SupabaseOrderConfirmationAccessRepository } from "@/server/order-confirmation/supabase-order-confirmation-access-repository";
import { processOrderConfirmationOutbox } from "@/server/order-confirmation/process-order-confirmation-outbox";
import { SupabaseOutboxRepository } from "@/server/outbox/supabase-outbox-repository";
import { createAdminSupabaseClient } from "@/server/supabase/admin-client";
import {
  createOrderConfirmationWorkerGetHandler,
  rejectOrderConfirmationWorkerHead,
} from "./order-confirmation-worker-get-handler";

export const runtime = "nodejs";

export const GET = createOrderConfirmationWorkerGetHandler({
  resolveCronSecret: () => getCronEnv().CRON_SECRET,
  run: ({ workerId }) => {
    const serverEnv = getServerEnv();
    const workerEnv = getOrderConfirmationWorkerEnv();
    const client = createAdminSupabaseClient();
    return processOrderConfirmationOutbox({
      accessRepository: new SupabaseOrderConfirmationAccessRepository(client),
      appOrigin: serverEnv.APP_ORIGIN,
      emailProvider: getOrderConfirmationEmailProvider(),
      leaseSeconds: 120,
      limit: 10,
      outboxRepository: new SupabaseOutboxRepository(client),
      tokenSecret: workerEnv.ORDER_EMAIL_ACCESS_TOKEN_SECRET,
      workerId,
    });
  },
});

export const HEAD = rejectOrderConfirmationWorkerHead;
