import { describe, expect, it, vi } from "vitest";
import { FakeOrderConfirmationEmailProvider } from "@/server/integrations/fake-email/fake-order-confirmation-email-provider";
import type { OrderConfirmationAccessRepository } from "@/server/order-confirmation/order-confirmation-access-repository";
import { processOrderConfirmationOutbox } from "@/server/order-confirmation/process-order-confirmation-outbox";
import type { OutboxRepository } from "@/server/outbox/outbox-repository";
import { createOrderConfirmationWorkerGetHandler } from "./order-confirmation-worker-get-handler";

const cronSecret = "c".repeat(32);
const accessGrantId = "75000000-0000-4000-8000-000000000001";
const jobId = "73000000-0000-4000-8000-000000000001";
const orderId = "74000000-0000-4000-8000-000000000001";

describe("order confirmation worker HTTP flow", () => {
  it("claims, prepares, Fake-sends, activates, and completes one job", async () => {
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
      fail: vi.fn(),
      renewLease: vi
        .fn()
        .mockResolvedValue(new Date("2026-08-26T01:02:00.000Z")),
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
    const handler = createOrderConfirmationWorkerGetHandler({
      resolveCronSecret: () => cronSecret,
      run: ({ workerId }) =>
        processOrderConfirmationOutbox({
          accessRepository,
          appOrigin: "https://orders.example.test",
          emailProvider: new FakeOrderConfirmationEmailProvider("success"),
          leaseSeconds: 120,
          limit: 10,
          outboxRepository,
          tokenSecret: "s".repeat(32),
          workerId,
        }),
    });

    const response = await handler(
      new Request("https://orders.example.test/api/cron/order-confirmations", {
        headers: { authorization: `Bearer ${cronSecret}` },
      }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      data: {
        claimed: 1,
        completed: 1,
        failed: 0,
        retryScheduled: 0,
        terminalFailures: 0,
      },
    });
    expect(accessRepository.issue).toHaveBeenCalledWith({
      accessGrantId,
      orderId,
      tokenHash: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
    });
    expect(accessRepository.activate).toHaveBeenCalledWith({ accessGrantId });
    expect(outboxRepository.complete).toHaveBeenCalledWith({
      jobId,
      workerId: expect.stringMatching(/^cron:/),
    });
    expect(outboxRepository.fail).not.toHaveBeenCalled();
  });
});
