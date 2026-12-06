import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";
import type { Database, Json } from "@/lib/supabase/database.types";
import type {
  EnqueuedOrderConfirmationResend,
  OrderConfirmationResendRepository,
} from "./order-confirmation-resend-repository";

const responseSchema = z
  .object({
    access_grant_id: z.uuid(),
    created: z.boolean(),
    job_id: z.uuid(),
  })
  .strict();

export class SupabaseOrderConfirmationResendRepository
  implements OrderConfirmationResendRepository
{
  constructor(private readonly client: SupabaseClient<Database>) {}

  async enqueue(input: {
    actorUserId: string;
    orderId: string;
    requestId: string;
    storeId: string;
  }): Promise<EnqueuedOrderConfirmationResend> {
    const operation = "enqueue_order_confirmation_resend";
    const { data, error } = await this.client.rpc(operation, {
      p_actor_user_id: input.actorUserId,
      p_order_id: input.orderId,
      p_request_id: input.requestId,
      p_store_id: input.storeId,
    });
    if (error !== null) throw mapResendError(error, operation);

    const parsed = responseSchema.safeParse(data as Json);
    if (!parsed.success) throw invalidResponse(operation, parsed.error);
    return {
      accessGrantId: parsed.data.access_grant_id,
      created: parsed.data.created,
      jobId: parsed.data.job_id,
    };
  }
}

function mapResendError(
  error: Readonly<{ message: string }>,
  operation: string,
): AppError {
  if (error.message === "RESEND_ACTOR_NOT_AUTHORIZED") {
    return new AppError({
      cause: error,
      code: error.message,
      message: "注文受付メールを再送する権限がありません。",
      status: 403,
    });
  }
  if (error.message === "ORDER_NOT_FOUND") {
    return new AppError({
      cause: error,
      code: error.message,
      message: "注文が見つかりません。",
      status: 404,
    });
  }
  if (
    error.message === "ORDER_CONFIRMATION_RESEND_IN_PROGRESS" ||
    error.message === "ORDER_CONFIRMATION_RESEND_NOT_ALLOWED" ||
    error.message === "RESEND_REQUEST_REUSED"
  ) {
    return new AppError({
      cause: error,
      code: error.message,
      message: "現在の注文状態では注文受付メールを再送できません。",
      status: 409,
    });
  }
  if (
    error.message === "RESEND_REQUEST_INVALID" ||
    error.message === "STATE_REQUEST_ID_INVALID"
  ) {
    return new AppError({
      cause: error,
      code: error.message,
      message: "再送要求が不正です。",
      status: 400,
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
