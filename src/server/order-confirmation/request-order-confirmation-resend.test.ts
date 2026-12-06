import { describe, expect, it, vi } from "vitest";
import type { OrderConfirmationResendRepository } from "./order-confirmation-resend-repository";
import { requestOrderConfirmationResend } from "./request-order-confirmation-resend";

describe("requestOrderConfirmationResend", () => {
  it("delegates the authenticated actor and idempotency request to the repository", async () => {
    const result = {
      accessGrantId: "83000000-0000-4000-8000-000000000001",
      created: true,
      jobId: "84000000-0000-4000-8000-000000000001",
    };
    const repository: OrderConfirmationResendRepository = {
      enqueue: vi.fn().mockResolvedValue(result),
    };

    await expect(
      requestOrderConfirmationResend({
        actorUserId: "81000000-0000-4000-8000-000000000001",
        orderId: "85000000-0000-4000-8000-000000000001",
        repository,
        requestId: "resend-request-001",
        storeId: "82000000-0000-4000-8000-000000000001",
      }),
    ).resolves.toEqual(result);
    expect(repository.enqueue).toHaveBeenCalledWith({
      actorUserId: "81000000-0000-4000-8000-000000000001",
      orderId: "85000000-0000-4000-8000-000000000001",
      requestId: "resend-request-001",
      storeId: "82000000-0000-4000-8000-000000000001",
    });
  });
});
