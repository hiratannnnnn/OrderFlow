import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";
import type { Database, Json } from "@/lib/supabase/database.types";
import type {
  ClaimedOutboxJob,
  OutboxFailure,
  OutboxRepository,
} from "./outbox-repository";

const claimedJobSchema = z.object({
  attempt_count: z.int().positive(),
  id: z.uuid(),
  job_type: z.literal("send_order_confirmation"),
  locked_until: z.iso.datetime({ offset: true }),
  max_attempts: z.int().positive(),
  payload: z
    .object({
      accessGrantId: z.uuid(),
      orderId: z.uuid(),
      resendRequestId: z
        .string()
        .regex(/^[A-Za-z0-9_-]{8,128}$/)
        .optional(),
    })
    .strict(),
  store_id: z.uuid(),
  tenant_id: z.uuid(),
});

const failureSchema = z.object({
  attempt_count: z.int().positive(),
  available_at: z.iso.datetime({ offset: true }),
  will_retry: z.boolean(),
});

export class SupabaseOutboxRepository implements OutboxRepository {
  constructor(private readonly client: SupabaseClient<Database>) {}

  async claim(
    input: Parameters<OutboxRepository["claim"]>[0],
  ): Promise<readonly ClaimedOutboxJob[]> {
    const operation = "claim_outbox_jobs";
    const { data, error } = await this.client.rpc(operation, {
      p_job_types: [...input.jobTypes],
      p_lease_seconds: input.leaseSeconds,
      p_limit: input.limit,
      p_worker_id: input.workerId,
    });
    if (error !== null) throw mapOutboxError(error, operation);

    const parsed = z.array(claimedJobSchema).safeParse(data);
    if (!parsed.success) throw invalidResponse(operation, parsed.error);
    return parsed.data.map(
      (job): ClaimedOutboxJob => ({
        attemptCount: job.attempt_count,
        id: job.id,
        jobType: job.job_type,
        lockedUntil: new Date(job.locked_until),
        maxAttempts: job.max_attempts,
        payload: {
          accessGrantId: job.payload.accessGrantId,
          orderId: job.payload.orderId,
        },
        storeId: job.store_id,
        tenantId: job.tenant_id,
      }),
    );
  }

  async renewLease(
    input: Parameters<OutboxRepository["renewLease"]>[0],
  ): Promise<Date> {
    const operation = "renew_outbox_job_lease";
    const { data, error } = await this.client.rpc(operation, {
      p_job_id: input.jobId,
      p_lease_seconds: input.leaseSeconds,
      p_worker_id: input.workerId,
    });
    if (error !== null) throw mapOutboxError(error, operation);

    const parsed = z.iso.datetime({ offset: true }).safeParse(data);
    if (!parsed.success) throw invalidResponse(operation, parsed.error);
    return new Date(parsed.data);
  }

  async complete(
    input: Parameters<OutboxRepository["complete"]>[0],
  ): Promise<void> {
    const operation = "complete_outbox_job";
    const { data, error } = await this.client.rpc(operation, {
      p_job_id: input.jobId,
      p_worker_id: input.workerId,
    });
    if (error !== null) throw mapOutboxError(error, operation);
    if (data !== true) throw invalidResponse(operation);
  }

  async fail(
    input: Parameters<OutboxRepository["fail"]>[0],
  ): Promise<OutboxFailure> {
    const operation = "fail_outbox_job";
    const { data, error } = await this.client.rpc(operation, {
      p_error_code: input.errorCode,
      p_job_id: input.jobId,
      p_worker_id: input.workerId,
    });
    if (error !== null) throw mapOutboxError(error, operation);

    const parsed = failureSchema.safeParse(data as Json);
    if (!parsed.success) throw invalidResponse(operation, parsed.error);
    return {
      attemptCount: parsed.data.attempt_count,
      availableAt: new Date(parsed.data.available_at),
      willRetry: parsed.data.will_retry,
    };
  }
}

function mapOutboxError(
  error: Readonly<{ message: string }>,
  operation: string,
): AppError {
  if (error.message === "OUTBOX_LEASE_LOST") {
    return new AppError({
      cause: error,
      code: error.message,
      message: "outbox jobのleaseが失効しています。",
      status: 409,
    });
  }
  if (
    error.message === "OUTBOX_CLAIM_INVALID" ||
    error.message === "OUTBOX_LEASE_INVALID" ||
    error.message === "OUTBOX_FAILURE_INVALID"
  ) {
    return new AppError({
      cause: error,
      code: error.message,
      details: { operation },
      message: "outbox workerの入力が不正です。",
      status: 500,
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
