import { describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors/app-error";
import type { OutboxRepository } from "@/server/outbox/outbox-repository";
import type { OrderConfirmationAccessRepository } from "./order-confirmation-access-repository";
import type { OrderConfirmationEmailProvider } from "./order-confirmation-email-provider";
import { processOrderConfirmationOutbox } from "./process-order-confirmation-outbox";

const accessGrantId = "75000000-0000-4000-8000-000000000001";
const jobId = "73000000-0000-4000-8000-000000000001";
const orderId = "74000000-0000-4000-8000-000000000001";
const workerId = "email-worker:instance-001";
const tokenSecret = "s".repeat(32);

function dependencies() {
  const outboxRepository: OutboxRepository = {
    claim: vi.fn().mockResolvedValue([
      {
        attemptCount: 1,
        id: jobId,
        jobType: "send_order_confirmation",
        lockedUntil: new Date("2026-08-26T01:01:00.000Z"),
        maxAttempts: 10,
        payload: { accessGrantId, orderId },
        storeId: "72000000-0000-4000-8000-000000000001",
        tenantId: "71000000-0000-4000-8000-000000000001",
      },
    ]),
    complete: vi.fn().mockResolvedValue(undefined),
    fail: vi.fn().mockResolvedValue({
      attemptCount: 1,
      availableAt: new Date("2026-08-26T01:01:30.000Z"),
      willRetry: true,
    }),
    renewLease: vi.fn().mockResolvedValue(new Date("2026-08-26T01:02:00.000Z")),
  };
  const accessRepository: OrderConfirmationAccessRepository = {
    activate: vi.fn().mockResolvedValue(undefined),
    issue: vi.fn().mockResolvedValue({
      accessGrantId,
      customerEmail: "customer@example.invalid",
      expiresAt: new Date("2026-09-02T00:00:00.000Z"),
      publicReference: "ord_123456789012345678",
    }),
  };
  const emailProvider: OrderConfirmationEmailProvider = {
    providerName: "test_email",
    send: vi.fn().mockResolvedValue({ providerMessageId: "message-test-001" }),
  };
  return { accessRepository, emailProvider, outboxRepository };
}

function process(overrides: Partial<ReturnType<typeof dependencies>> = {}) {
  const base = dependencies();
  const selected = { ...base, ...overrides };
  return {
    result: processOrderConfirmationOutbox({
      ...selected,
      appOrigin: "https://orders.example.test",
      leaseSeconds: 60,
      limit: 10,
      tokenSecret,
      workerId,
    }),
    ...selected,
  };
}

describe("processOrderConfirmationOutbox", () => {
  it("renews the lease, sends with the grant id, activates, then completes", async () => {
    const operation = process();

    await expect(operation.result).resolves.toEqual({
      claimed: 1,
      completed: 1,
      failed: 0,
      retryScheduled: 0,
      terminalFailures: 0,
    });
    expect(operation.outboxRepository.claim).toHaveBeenCalledWith({
      jobTypes: ["send_order_confirmation"],
      leaseSeconds: 60,
      limit: 10,
      workerId,
    });
    expect(operation.emailProvider.send).toHaveBeenCalledWith({
      accessUrl: expect.stringMatching(
        /^https:\/\/orders\.example\.test\/orders\/ord_123456789012345678\/access\?token=/,
      ),
      expiresAt: new Date("2026-09-02T00:00:00.000Z"),
      idempotencyKey: accessGrantId,
      publicReference: "ord_123456789012345678",
      recipient: "customer@example.invalid",
    });
    expect(operation.accessRepository.activate).toHaveBeenCalledWith({
      accessGrantId,
    });
    expect(operation.outboxRepository.complete).toHaveBeenCalledWith({
      jobId,
      workerId,
    });
    expect(
      vi.mocked(operation.outboxRepository.renewLease).mock
        .invocationCallOrder[0],
    ).toBeLessThan(
      vi.mocked(operation.emailProvider.send).mock.invocationCallOrder[0] ?? 0,
    );
    expect(
      vi.mocked(operation.accessRepository.activate).mock
        .invocationCallOrder[0],
    ).toBeLessThan(
      vi.mocked(operation.outboxRepository.complete).mock
        .invocationCallOrder[0] ?? 0,
    );
  });

  it("records a provider failure for retry without activating or completing", async () => {
    const emailProvider: OrderConfirmationEmailProvider = {
      providerName: "test_email",
      send: vi.fn().mockRejectedValue(
        new AppError({
          code: "EMAIL_PROVIDER_UNAVAILABLE",
          message: "details must not be persisted",
          status: 503,
        }),
      ),
    };
    const operation = process({ emailProvider });

    await expect(operation.result).resolves.toEqual({
      claimed: 1,
      completed: 0,
      failed: 1,
      retryScheduled: 1,
      terminalFailures: 0,
    });
    expect(operation.outboxRepository.fail).toHaveBeenCalledWith({
      errorCode: "EMAIL_PROVIDER_UNAVAILABLE",
      jobId,
      workerId,
    });
    expect(operation.accessRepository.activate).not.toHaveBeenCalled();
    expect(operation.outboxRepository.complete).not.toHaveBeenCalled();
    expect(
      JSON.stringify(vi.mocked(operation.outboxRepository.fail).mock.calls),
    ).not.toContain("details must not be persisted");
  });

  it("uses a safe fallback code for unexpected failures", async () => {
    const emailProvider: OrderConfirmationEmailProvider = {
      providerName: "test_email",
      send: vi.fn().mockRejectedValue(new Error("customer@example.invalid")),
    };
    const operation = process({ emailProvider });

    await operation.result;

    expect(operation.outboxRepository.fail).toHaveBeenCalledWith({
      errorCode: "ORDER_CONFIRMATION_WORKER_FAILED",
      jobId,
      workerId,
    });
  });

  it("stops without sending or rewriting a job after lease loss", async () => {
    const outboxRepository = dependencies().outboxRepository;
    vi.mocked(outboxRepository.renewLease).mockRejectedValue(
      new AppError({
        code: "OUTBOX_LEASE_LOST",
        message: "lease lost",
        status: 409,
      }),
    );
    const operation = process({ outboxRepository });

    await expect(operation.result).rejects.toMatchObject({
      code: "OUTBOX_LEASE_LOST",
    });
    expect(operation.emailProvider.send).not.toHaveBeenCalled();
    expect(operation.outboxRepository.fail).not.toHaveBeenCalled();
    expect(operation.outboxRepository.complete).not.toHaveBeenCalled();
  });

  it("reuses the same token and provider idempotency key on retry", async () => {
    const selected = dependencies();

    await processOrderConfirmationOutbox({
      ...selected,
      appOrigin: "https://orders.example.test",
      leaseSeconds: 60,
      limit: 1,
      tokenSecret,
      workerId,
    });
    await processOrderConfirmationOutbox({
      ...selected,
      appOrigin: "https://orders.example.test",
      leaseSeconds: 60,
      limit: 1,
      tokenSecret,
      workerId,
    });

    const calls = vi.mocked(selected.emailProvider.send).mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[0]?.[0].accessUrl).toBe(calls[1]?.[0].accessUrl);
    expect(calls[0]?.[0].idempotencyKey).toBe(accessGrantId);
    expect(calls[1]?.[0].idempotencyKey).toBe(accessGrantId);
  });
});
