import { getOrderStatus } from "@/server/order-status/get-order-status";
import { SupabaseOrderStatusRepository } from "@/server/order-status/supabase-order-status-repository";
import { createAdminSupabaseClient } from "@/server/supabase/admin-client";
import { createRuntimePublicRequestGuard } from "@/server/http/runtime-public-request-guard";
import { createOrderStatusGetHandler } from "./order-status-get-handler";

export const GET = createOrderStatusGetHandler(() => {
  const client = createAdminSupabaseClient();
  const repository = new SupabaseOrderStatusRepository(client);
  return {
    guard: createRuntimePublicRequestGuard(client),
    getStatus: (input) => getOrderStatus({ ...input, repository }),
  };
});
