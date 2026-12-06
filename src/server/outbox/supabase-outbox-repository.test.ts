import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { Database } from "@/lib/supabase/database.types";
import { SupabaseOutboxRepository } from "./supabase-outbox-repository";

const jobId = "73000000-0000-4000-8000-000000000001";
const workerId = "email-worker:instance-001";

describe("SupabaseOutboxRepository", () => {
  it("maps claim, renewal, completion, and failure RPC contracts", async () => {
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({
        data: [
          {
            attempt_count: 1,
            id: jobId,
            job_type: "send_order_confirmation",
            locked_until: "2026-08-26T01:01:00+00:00",
            max_attempts: 10,
            payload: {
              accessGrantId: "75000000-0000-4000-8000-000000000001",
              orderId: "74000000-0000-4000-8000-000000000001",
            },
            store_id: "72000000-0000-4000-8000-000000000001",
            tenant_id: "71000000-0000-4000-8000-000000000001",
          },
        ],
        error: null,
      })
      .mockResolvedValueOnce({
        data: "2026-08-26T01:02:00+00:00",
        error: null,
      })
      .mockResolvedValueOnce({ data: true, error: null })
      .mockResolvedValueOnce({
        data: {
          attempt_count: 2,
          available_at: "2026-08-26T01:03:00+00:00",
          will_retry: true,
        },
        error: null,
      });
    const repository = new SupabaseOutboxRepository({
      rpc,
    } as unknown as SupabaseClient<Database>);

    await expect(
      repository.claim({
        jobTypes: ["send_order_confirmation"],
        leaseSeconds: 60,
        limit: 10,
        workerId,
      }),
    ).resolves.toEqual([
      {
        attemptCount: 1,
        id: jobId,
        jobType: "send_order_confirmation",
        lockedUntil: new Date("2026-08-26T01:01:00.000Z"),
        maxAttempts: 10,
        payload: {
          accessGrantId: "75000000-0000-4000-8000-000000000001",
          orderId: "74000000-0000-4000-8000-000000000001",
        },
        storeId: "72000000-0000-4000-8000-000000000001",
        tenantId: "71000000-0000-4000-8000-000000000001",
      },
    ]);
    expect(rpc).toHaveBeenNthCalledWith(1, "claim_outbox_jobs", {
      p_job_types: ["send_order_confirmation"],
      p_lease_seconds: 60,
      p_limit: 10,
      p_worker_id: workerId,
    });

    await expect(
      repository.renewLease({ jobId, leaseSeconds: 120, workerId }),
    ).resolves.toEqual(new Date("2026-08-26T01:02:00.000Z"));
    await expect(
      repository.complete({ jobId, workerId }),
    ).resolves.toBeUndefined();
    await expect(
      repository.fail({
        errorCode: "EMAIL_PROVIDER_UNAVAILABLE",
        jobId,
        workerId,
      }),
    ).resolves.toEqual({
      attemptCount: 2,
      availableAt: new Date("2026-08-26T01:03:00.000Z"),
      willRetry: true,
    });
  });

  it("validates DB-only resend metadata without exposing it to the worker", async () => {
    const repository = new SupabaseOutboxRepository({
      rpc: vi.fn().mockResolvedValue({
        data: [
          {
            attempt_count: 1,
            id: jobId,
            job_type: "send_order_confirmation",
            locked_until: "2026-08-26T01:01:00+00:00",
            max_attempts: 10,
            payload: {
              accessGrantId: "75000000-0000-4000-8000-000000000001",
              orderId: "74000000-0000-4000-8000-000000000001",
              resendRequestId: "resend-request-001",
            },
            store_id: "72000000-0000-4000-8000-000000000001",
            tenant_id: "71000000-0000-4000-8000-000000000001",
          },
        ],
        error: null,
      }),
    } as unknown as SupabaseClient<Database>);

    const [job] = await repository.claim({
      jobTypes: ["send_order_confirmation"],
      leaseSeconds: 60,
      limit: 1,
      workerId,
    });

    expect(job?.payload).toEqual({
      accessGrantId: "75000000-0000-4000-8000-000000000001",
      orderId: "74000000-0000-4000-8000-000000000001",
    });
    expect(job?.payload).not.toHaveProperty("resendRequestId");
  });

  it("rejects malformed resend metadata", async () => {
    const repository = new SupabaseOutboxRepository({
      rpc: vi.fn().mockResolvedValue({
        data: [
          {
            attempt_count: 1,
            id: jobId,
            job_type: "send_order_confirmation",
            locked_until: "2026-08-26T01:01:00+00:00",
            max_attempts: 10,
            payload: {
              accessGrantId: "75000000-0000-4000-8000-000000000001",
              orderId: "74000000-0000-4000-8000-000000000001",
              resendRequestId: "short",
            },
            store_id: "72000000-0000-4000-8000-000000000001",
            tenant_id: "71000000-0000-4000-8000-000000000001",
          },
        ],
        error: null,
      }),
    } as unknown as SupabaseClient<Database>);

    await expect(
      repository.claim({
        jobTypes: ["send_order_confirmation"],
        leaseSeconds: 60,
        limit: 1,
        workerId,
      }),
    ).rejects.toMatchObject({ code: "DATABASE_RESPONSE_INVALID" });
  });

  it("rejects a malformed or unsupported claimed job", async () => {
    const repository = new SupabaseOutboxRepository({
      rpc: vi.fn().mockResolvedValue({
        data: [
          {
            id: jobId,
            job_type: "unknown_job",
            payload: { secret: "must-not-pass-through" },
          },
        ],
        error: null,
      }),
    } as unknown as SupabaseClient<Database>);

    await expect(
      repository.claim({
        jobTypes: ["send_order_confirmation"],
        leaseSeconds: 60,
        limit: 1,
        workerId,
      }),
    ).rejects.toMatchObject({ code: "DATABASE_RESPONSE_INVALID" });
  });

  it("maps a lost lease without exposing database details", async () => {
    const repository = new SupabaseOutboxRepository({
      rpc: vi.fn().mockResolvedValue({
        data: null,
        error: { message: "OUTBOX_LEASE_LOST" },
      }),
    } as unknown as SupabaseClient<Database>);

    await expect(
      repository.complete({ jobId, workerId }),
    ).rejects.toMatchObject({ code: "OUTBOX_LEASE_LOST", status: 409 });
  });
});
