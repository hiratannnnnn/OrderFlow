import { SupabaseStoreMembershipRepository } from "@/server/auth/supabase-store-membership-repository";
import { getVerifiedUserId } from "@/server/auth/verified-user";
import { getServerEnv } from "@/server/config/env";
import { requestOrderConfirmationResend } from "@/server/order-confirmation/request-order-confirmation-resend";
import { SupabaseOrderConfirmationResendRepository } from "@/server/order-confirmation/supabase-order-confirmation-resend-repository";
import { createAdminSupabaseClient } from "@/server/supabase/admin-client";
import { createUserSupabaseClient } from "@/server/supabase/user-client";
import { createAdminConfirmationResendPostHandler } from "./admin-confirmation-resend-post-handler";

export const POST = createAdminConfirmationResendPostHandler(async () => {
  const userClient = await createUserSupabaseClient();
  const adminClient = createAdminSupabaseClient();
  const resendRepository = new SupabaseOrderConfirmationResendRepository(
    adminClient,
  );
  return {
    appOrigin: getServerEnv().APP_ORIGIN,
    getVerifiedUserId: () => getVerifiedUserId(userClient),
    membershipRepository: new SupabaseStoreMembershipRepository(userClient),
    resend: (input) =>
      requestOrderConfirmationResend({
        ...input,
        repository: resendRepository,
      }),
  };
});
