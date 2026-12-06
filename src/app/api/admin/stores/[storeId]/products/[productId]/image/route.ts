import { SupabaseStoreMembershipRepository } from "@/server/auth/supabase-store-membership-repository";
import { getVerifiedUserId } from "@/server/auth/verified-user";
import { getServerEnv } from "@/server/config/env";
import { SupabaseProductImageReferenceRepository } from "@/server/product-images/product-image-reference-repository";
import { SupabaseProductImageStorage } from "@/server/product-images/product-image-storage";
import { createAdminSupabaseClient } from "@/server/supabase/admin-client";
import { createUserSupabaseClient } from "@/server/supabase/user-client";
import { createAdminProductImageHandler } from "./admin-product-image-handler";

const handlers = createAdminProductImageHandler(async () => {
  const userClient = await createUserSupabaseClient();
  const adminClient = createAdminSupabaseClient();
  return {
    appOrigin: getServerEnv().APP_ORIGIN,
    getVerifiedUserId: () => getVerifiedUserId(userClient),
    membershipRepository: new SupabaseStoreMembershipRepository(userClient),
    referenceRepository: new SupabaseProductImageReferenceRepository(
      adminClient,
    ),
    storage: new SupabaseProductImageStorage(adminClient),
  };
});

export const DELETE = handlers.DELETE;
export const POST = handlers.POST;
