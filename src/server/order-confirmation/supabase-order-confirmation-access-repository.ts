import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";
import type { Database, Json } from "@/lib/supabase/database.types";
import type {
  OrderConfirmationAccessContext,
  OrderConfirmationAccessRepository,
} from "./order-confirmation-access-repository";

const contextSchema = z.object({
  access_grant_id: z.uuid(),
  customer_email: z.email(),
  expires_at: z.iso.datetime({ offset: true }),
  public_reference: z.string().min(16).max(64),
});

export class SupabaseOrderConfirmationAccessRepository
  implements OrderConfirmationAccessRepository
{
  constructor(private readonly client: SupabaseClient<Database>) {}

  async issue(input: {
    accessGrantId: string;
    orderId: string;
    tokenHash: string;
  }): Promise<OrderConfirmationAccessContext> {
    const operation = "issue_order_email_access_grant";
    const { data, error } = await this.client.rpc(operation, {
      p_access_grant_id: input.accessGrantId,
      p_order_id: input.orderId,
      p_token_hash: input.tokenHash,
    });
    if (error !== null) throw mapAccessGrantError(error, operation);

    const parsed = contextSchema.safeParse(data as Json);
    if (!parsed.success) throw invalidResponse(operation, parsed.error);
    return {
      accessGrantId: parsed.data.access_grant_id,
      customerEmail: parsed.data.customer_email,
      expiresAt: new Date(parsed.data.expires_at),
      publicReference: parsed.data.public_reference,
    };
  }

  async activate(input: { accessGrantId: string }): Promise<void> {
    const operation = "activate_order_email_access_grant";
    const { data, error } = await this.client.rpc(operation, {
      p_access_grant_id: input.accessGrantId,
    });
    if (error !== null) throw mapAccessGrantError(error, operation);
    if (data !== true) throw invalidResponse(operation);
  }
}

function mapAccessGrantError(
  error: Readonly<{ message: string }>,
  operation: string,
): AppError {
  if (
    error.message === "ACCESS_GRANT_CONFLICT" ||
    error.message === "ACCESS_GRANT_REVOKED" ||
    error.message === "ACCESS_GRANT_INVALID" ||
    error.message === "ORDER_NOT_FOUND"
  ) {
    return new AppError({
      cause: error,
      code: error.message,
      message: "注文受付メールのaccess grantを処理できません。",
      status: 409,
    });
  }
  return new AppError({
    cause: error,
    code: "DATABASE_OPERATION_FAILED",
    details: { operation },
    message: "データベース操作に失敗しました。",
    status: 500,
  });
}

function invalidResponse(operation: string, cause?: unknown): AppError {
  return new AppError({
    cause,
    code: "DATABASE_RESPONSE_INVALID",
    details: { operation },
    message: "データベースから不正な応答を受け取りました。",
    status: 500,
  });
}
