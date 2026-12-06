import { SupabaseAdminOrderRepository } from "@/server/admin-orders/supabase-admin-order-repository";
import { SupabaseStoreMembershipRepository } from "@/server/auth/supabase-store-membership-repository";
import { getVerifiedUserId } from "@/server/auth/verified-user";
import { createUserSupabaseClient } from "@/server/supabase/user-client";
import { createAdminOrderDetailGetHandler } from "./admin-order-detail-get-handler";

export const GET = createAdminOrderDetailGetHandler(async () => {
  const client = await createUserSupabaseClient();
  const repository = new SupabaseAdminOrderRepository(client);
  return {
    find: (input) => repository.find(input),
    getVerifiedUserId: () => getVerifiedUserId(client),
    membershipRepository: new SupabaseStoreMembershipRepository(client),
  };
});
