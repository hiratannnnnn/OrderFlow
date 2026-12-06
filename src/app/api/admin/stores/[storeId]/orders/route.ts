import { SupabaseAdminOrderRepository } from "@/server/admin-orders/supabase-admin-order-repository";
import { SupabaseStoreMembershipRepository } from "@/server/auth/supabase-store-membership-repository";
import { getVerifiedUserId } from "@/server/auth/verified-user";
import { createUserSupabaseClient } from "@/server/supabase/user-client";
import { createAdminOrdersGetHandler } from "./admin-orders-get-handler";

export const GET = createAdminOrdersGetHandler(async () => {
  const client = await createUserSupabaseClient();
  const repository = new SupabaseAdminOrderRepository(client);
  return {
    getVerifiedUserId: () => getVerifiedUserId(client),
    list: (input) => repository.list(input),
    membershipRepository: new SupabaseStoreMembershipRepository(client),
  };
});
