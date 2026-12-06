export const OUTBOX_JOB_TYPES = ["send_order_confirmation"] as const;

export type OutboxJobType = (typeof OUTBOX_JOB_TYPES)[number];

export type ClaimedOutboxJob = Readonly<{
  attemptCount: number;
  id: string;
  jobType: "send_order_confirmation";
  lockedUntil: Date;
  maxAttempts: number;
  payload: Readonly<{
    accessGrantId: string;
    orderId: string;
  }>;
  storeId: string;
  tenantId: string;
}>;

export type OutboxFailure = Readonly<{
  attemptCount: number;
  availableAt: Date;
  willRetry: boolean;
}>;

export interface OutboxRepository {
  claim(input: {
    jobTypes: readonly OutboxJobType[];
    leaseSeconds: number;
    limit: number;
    workerId: string;
  }): Promise<readonly ClaimedOutboxJob[]>;
  complete(input: { jobId: string; workerId: string }): Promise<void>;
  fail(input: {
    errorCode: string;
    jobId: string;
    workerId: string;
  }): Promise<OutboxFailure>;
  renewLease(input: {
    jobId: string;
    leaseSeconds: number;
    workerId: string;
  }): Promise<Date>;
}
