import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";
import type { Database } from "@/lib/supabase/database.types";
import type { VerifiedUberWebhookEvent } from "./uber-webhook";

const resultSchema = z
  .object({ decision: z.enum(["duplicate", "received"]) })
  .strict();
const failedResultSchema = z
  .object({
    decision: z.literal("failed"),
    error_code: z.string().min(1).max(100),
  })
  .strict();

export type ReceivedUberWebhook = Readonly<{
  decision: "duplicate" | "received";
}>;

export interface UberWebhookRepository {
  receive(
    event: Extract<VerifiedUberWebhookEvent, { kind: "delivery_status" }>,
    requestId: string,
  ): Promise<ReceivedUberWebhook>;
}

export class SupabaseUberWebhookRepository implements UberWebhookRepository {
  constructor(private readonly client: SupabaseClient<Database>) {}

  async receive(
    event: Extract<VerifiedUberWebhookEvent, { kind: "delivery_status" }>,
    requestId: string,
  ): Promise<ReceivedUberWebhook> {
    const operation = "receive_uber_delivery_event";
    const { data, error } = await this.client.rpc(operation, {
      p_event_id: event.eventId,
      p_event_type: event.eventType,
      p_external_id: event.externalId,
      p_is_returning: event.isReturning,
      p_occurred_at: event.occurredAt.toISOString(),
      p_payload_hash: event.payloadHash,
      p_provider_delivery_id: event.providerDeliveryId,
      p_provider_status: event.providerStatus,
      p_request_id: requestId,
    });
    if (error !== null) throw databaseFailure(operation, error);

    const failed = failedResultSchema.safeParse(data);
    if (failed.success) {
      throw new AppError({
        code: "UBER_WEBHOOK_PROCESSING_FAILED",
        details: { error_code: failed.data.error_code, operation },
        message: "配送Webhookイベントを受信できませんでした。",
        status: 500,
      });
    }

    const parsed = resultSchema.safeParse(data);
    if (!parsed.success) throw databaseResponseInvalid(operation, parsed.error);
    return parsed.data;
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
