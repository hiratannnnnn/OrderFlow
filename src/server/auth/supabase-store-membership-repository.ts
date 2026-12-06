import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";
import type { Database } from "@/lib/supabase/database.types";
import type {
  StoreMembership,
  StoreMembershipRepository,
} from "./store-authorization";

const membershipSchema = z.object({
  role: z.enum(["owner", "manager", "staff"]),
  store_id: z.uuid(),
  tenant_id: z.uuid(),
  user_id: z.uuid(),
});

export class SupabaseStoreMembershipRepository
  implements StoreMembershipRepository
{
  constructor(private readonly client: SupabaseClient<Database>) {}

  async findActiveMembership(
    userId: string,
    storeId: string,
  ): Promise<StoreMembership | null> {
    const operation = "find_active_store_membership";
    const { data, error } = await this.client
      .from("admin_memberships")
      .select("role, store_id, tenant_id, user_id")
      .eq("user_id", userId)
      .eq("store_id", storeId)
      .eq("is_active", true)
      .maybeSingle();
    if (error !== null) throw databaseFailure(error, operation);
    if (data === null) return null;

    const parsed = membershipSchema.safeParse(data);
    if (!parsed.success) throw databaseFailure(parsed.error, operation);
    return {
      role: parsed.data.role,
      storeId: parsed.data.store_id,
      tenantId: parsed.data.tenant_id,
      userId: parsed.data.user_id,
    };
  }
}

function databaseFailure(cause: unknown, operation: string): AppError {
  return new AppError({
    cause,
    code: "DATABASE_OPERATION_FAILED",
    details: { operation },
    message: "データベース操作に失敗しました。",
    status: 500,
  });
}
