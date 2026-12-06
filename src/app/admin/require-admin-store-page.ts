import "server-only";

import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { SupabaseStoreMembershipRepository } from "@/server/auth/supabase-store-membership-repository";
import { getVerifiedUserId } from "@/server/auth/verified-user";
import { createUserSupabaseClient } from "@/server/supabase/user-client";

const storeIdSchema = z.uuid();

export async function requireAdminStorePage(storeId: string): Promise<void> {
  if (!storeIdSchema.safeParse(storeId).success) {
    notFound();
  }

  const supabase = await createUserSupabaseClient();
  const userId = await getVerifiedUserId(supabase);

  if (!userId) {
    redirect("/admin/login");
  }

  const memberships = new SupabaseStoreMembershipRepository(supabase);
  const membership = await memberships.findActiveMembership(userId, storeId);

  if (!membership) {
    notFound();
  }
}
