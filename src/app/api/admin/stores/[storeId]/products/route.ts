import { SupabaseAdminProductRepository } from "@/server/admin-products/supabase-admin-product-repository";
import { SupabaseStoreMembershipRepository } from "@/server/auth/supabase-store-membership-repository";
import { getVerifiedUserId } from "@/server/auth/verified-user";
import { getServerEnv } from "@/server/config/env";
import { createAdminSupabaseClient } from "@/server/supabase/admin-client";
import { createUserSupabaseClient } from "@/server/supabase/user-client";
import { createAdminProductSaveHandler } from "./admin-product-save-handler";
import { createAdminProductsGetHandler } from "./admin-products-get-handler";

export const GET = createAdminProductsGetHandler(async () => {
  const client = await createUserSupabaseClient();
  const repository = new SupabaseAdminProductRepository(client);
  return {
    getVerifiedUserId: () => getVerifiedUserId(client),
    list: (storeId) => repository.list(storeId),
    membershipRepository: new SupabaseStoreMembershipRepository(client),
  };
});

export const POST = createAdminProductSaveHandler("create", async () => {
  const userClient = await createUserSupabaseClient();
  const repository = new SupabaseAdminProductRepository(
    createAdminSupabaseClient(),
  );
  return {
    appOrigin: getServerEnv().APP_ORIGIN,
    getVerifiedUserId: () => getVerifiedUserId(userClient),
    membershipRepository: new SupabaseStoreMembershipRepository(userClient),
    save: (input) => repository.save(input),
  };
});
