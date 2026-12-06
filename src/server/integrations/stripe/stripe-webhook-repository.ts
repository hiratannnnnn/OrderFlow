import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";
import type { Database } from "@/lib/supabase/database.types";
import type { VerifiedStripeWebhookEvent } from "./stripe-webhook";

const resultSchema = z
  .object({
    decision: z.enum(["duplicate", "ignored", "processed"]),
    order_status: z.string(),
    payment_status: z.string(),
  })
  .strict();

const failedResultSchema = z
  .object({
    decision: z.literal("failed"),
    error_code: z.string().min(1).max(100),
  })
  .strict();

export type ProcessedStripeWebhook = Readonly<{
  decision: "duplicate" | "ignored" | "processed";
  orderStatus: string;
  paymentStatus: string;
}>;

export interface StripeWebhookRepository {
  process(
    event: Extract<VerifiedStripeWebhookEvent, { kind: "checkout" }>,
    requestId: string,
  ): Promise<ProcessedStripeWebhook>;
}

export class SupabaseStripeWebhookRepository
  implements StripeWebhookRepository
{
  constructor(private readonly client: SupabaseClient<Database>) {}

  async process(
    event: Extract<VerifiedStripeWebhookEvent, { kind: "checkout" }>,
    requestId: string,
  ): Promise<ProcessedStripeWebhook> {
    const operation = "process_stripe_checkout_event";
    const { data, error } = await this.client.rpc(operation, {
      p_amount: event.amount,
      p_currency: event.currency,
      p_event_id: event.eventId,
      p_event_type: event.eventType,
      p_occurred_at: event.occurredAt.toISOString(),
      p_order_id: event.orderId,
      p_outcome: event.outcome,
      p_payload_hash: event.payloadHash,
      p_payment_id: event.paymentId,
      p_payment_status: event.paymentStatus,
      p_provider_checkout_id: event.providerCheckoutId,
      p_provider_payment_id: event.providerPaymentId ?? "",
      p_request_id: requestId,
    });
    if (error !== null) throw databaseFailure(operation, error);

    const failed = failedResultSchema.safeParse(data);
    if (failed.success) {
      throw new AppError({
        code: "STRIPE_WEBHOOK_PROCESSING_FAILED",
        details: { error_code: failed.data.error_code, operation },
        message: "Webhookイベントを処理できませんでした。",
        status: 500,
      });
    }

    const parsed = resultSchema.safeParse(data);
    if (!parsed.success) throw databaseResponseInvalid(operation, parsed.error);
    return {
      decision: parsed.data.decision,
      orderStatus: parsed.data.order_status,
      paymentStatus: parsed.data.payment_status,
    };
  }
}

function databaseFailure(operation: string, cause: unknown): AppError {
  return new AppError({
    cause,
    code: "DATABASE_OPERATION_FAILED",
    details: { operation },
    message: "データベース操作に失敗しました。",
    status: 500,
  });
}

function databaseResponseInvalid(operation: string, cause: unknown): AppError {
  return new AppError({
    cause,
    code: "DATABASE_RESPONSE_INVALID",
    details: { operation },
    message: "データベースから不正な応答を受け取りました。",
    status: 500,
  });
}
