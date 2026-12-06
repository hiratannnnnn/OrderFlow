import { AppError } from "@/lib/errors/app-error";
import type { OutboxRepository } from "@/server/outbox/outbox-repository";
import type { OrderConfirmationAccessRepository } from "./order-confirmation-access-repository";
import type { OrderConfirmationEmailProvider } from "./order-confirmation-email-provider";
import {
  markOrderConfirmationAccessDelivered,
  prepareOrderConfirmationAccess,
} from "./prepare-order-confirmation-access";

export type OrderConfirmationBatchResult = Readonly<{
  claimed: number;
  completed: number;
  failed: number;
  retryScheduled: number;
  terminalFailures: number;
}>;

export async function processOrderConfirmationOutbox(input: {
  accessRepository: OrderConfirmationAccessRepository;
  appOrigin: string;
  emailProvider: OrderConfirmationEmailProvider;
  leaseSeconds: number;
  limit: number;
  outboxRepository: OutboxRepository;
  tokenSecret: string;
  workerId: string;
}): Promise<OrderConfirmationBatchResult> {
  const jobs = await input.outboxRepository.claim({
    jobTypes: ["send_order_confirmation"],
    leaseSeconds: input.leaseSeconds,
    limit: input.limit,
    workerId: input.workerId,
  });
  let completed = 0;
  let failed = 0;
  let retryScheduled = 0;
  let terminalFailures = 0;

  for (const job of jobs) {
    try {
      const prepared = await prepareOrderConfirmationAccess({
        accessGrantId: job.payload.accessGrantId,
        appOrigin: input.appOrigin,
        orderId: job.payload.orderId,
        repository: input.accessRepository,
        tokenSecret: input.tokenSecret,
      });
      await input.outboxRepository.renewLease({
        jobId: job.id,
        leaseSeconds: input.leaseSeconds,
        workerId: input.workerId,
      });
      await input.emailProvider.send({
        accessUrl: prepared.accessUrl,
        expiresAt: prepared.expiresAt,
        idempotencyKey: job.payload.accessGrantId,
        publicReference: prepared.publicReference,
        recipient: prepared.recipient,
      });
      await markOrderConfirmationAccessDelivered({
        accessGrantId: job.payload.accessGrantId,
        repository: input.accessRepository,
      });
    } catch (error) {
      if (isLostLease(error)) throw error;
      const failure = await input.outboxRepository.fail({
        errorCode: getFailureCode(error),
        jobId: job.id,
        workerId: input.workerId,
      });
      failed += 1;
      if (failure.willRetry) retryScheduled += 1;
      else terminalFailures += 1;
      continue;
    }

    await input.outboxRepository.complete({
      jobId: job.id,
      workerId: input.workerId,
    });
    completed += 1;
  }

  return {
    claimed: jobs.length,
    completed,
    failed,
    retryScheduled,
    terminalFailures,
  };
}

function getFailureCode(error: unknown): string {
  if (error instanceof AppError && /^[A-Z][A-Z0-9_]{1,99}$/.test(error.code)) {
    return error.code;
  }
  return "ORDER_CONFIRMATION_WORKER_FAILED";
}

function isLostLease(error: unknown): boolean {
  return error instanceof AppError && error.code === "OUTBOX_LEASE_LOST";
}
