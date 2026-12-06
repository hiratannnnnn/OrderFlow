import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors/app-error";
import type { Database } from "@/lib/supabase/database.types";
import { orderNotFound } from "@/server/order-status/get-order-status";
import type { OrderAccessRepository } from "./order-access-repository";

export class SupabaseOrderAccessRepository implements OrderAccessRepository {
  constructor(private readonly client: SupabaseClient<Database>) {}

  async validateEmailLink(input: {
    publicReference: string;
    tokenHash: string;
  }): Promise<Date> {
    const operation = "validate_order_email_access_token";
    const { data, error } = await this.client.rpc(operation, {
      p_public_reference: input.publicReference,
      p_token_hash: input.tokenHash,
    });
    if (error?.message === "ORDER_ACCESS_DENIED") throw orderNotFound(error);
    if (error !== null) {
      throw new AppError({
        cause: error,
        code: "DATABASE_OPERATION_FAILED",
        details: { operation },
        message: "データベース操作に失敗しました。",
        status: 500,
      });
    }

    const expiresAt = new Date(data);
    if (!Number.isFinite(expiresAt.getTime())) {
      throw new AppError({
        code: "DATABASE_RESPONSE_INVALID",
        details: { operation },
        message: "データベースから不正な応答を受け取りました。",
        status: 500,
      });
    }
    return expiresAt;
  }
}
