import { SupabaseStoreMembershipRepository } from "@/server/auth/supabase-store-membership-repository";
import { getVerifiedUserId } from "@/server/auth/verified-user";
import { getServerEnv } from "@/server/config/env";
import { SupabaseOrderRepository } from "@/server/orders/supabase-order-repository";
import { createAdminSupabaseClient } from "@/server/supabase/admin-client";
import { createUserSupabaseClient } from "@/server/supabase/user-client";
import { createAdminDeliveryPostHandler } from "./admin-delivery-post-handler";

export const POST = createAdminDeliveryPostHandler(async () => {
  const userClient = await createUserSupabaseClient();
  const orderRepository = new SupabaseOrderRepository(
    createAdminSupabaseClient(),
  );
  return {
    appOrigin: getServerEnv().APP_ORIGIN,
    getVerifiedUserId: () => getVerifiedUserId(userClient),
    membershipRepository: new SupabaseStoreMembershipRepository(userClient),
    transition: (input) => orderRepository.transitionDelivery(input),
  };
});
