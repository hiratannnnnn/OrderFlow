import { describe, expect, it, vi } from "vitest";
import { hashOrderAccessToken } from "@/server/security/order-access-token";
import { completeFakePayment } from "./complete-fake-payment";
import type { FakePaymentRepository } from "./fake-payment-repository";

const accessToken = "a".repeat(43);
const providerCheckoutId = `cs_fake_${"b".repeat(32)}`;
const publicReference = "ord_123456789012345678";

describe("completeFakePayment", () => {
  it("authorizes by token hash and completes only the matching Fake session", async () => {
    const completed = {
      orderStatus: "confirmed" as const,
      paymentStatus: "paid" as const,
      publicReference,
    };
    const repository: FakePaymentRepository = {
      complete: vi.fn().mockResolvedValue(completed),
    };

    await expect(
      completeFakePayment({
        accessToken,
        providerCheckoutId,
        publicReference,
        repository,
        requestId: "request-001",
      }),
    ).resolves.toEqual(completed);
    expect(repository.complete).toHaveBeenCalledWith({
      providerCheckoutId,
      publicReference,
      requestId: "request-001",
      tokenHash: hashOrderAccessToken(accessToken),
    });
  });

  it.each(["invalid", `cs_other_${"b".repeat(32)}`])(
    "rejects a non-Fake session before database access",
    async (sessionId) => {
      const repository: FakePaymentRepository = { complete: vi.fn() };

      await expect(
        completeFakePayment({
          accessToken,
          providerCheckoutId: sessionId,
          publicReference,
          repository,
          requestId: "request-001",
        }),
      ).rejects.toMatchObject({ code: "FAKE_PAYMENT_NOT_FOUND", status: 404 });
      expect(repository.complete).not.toHaveBeenCalled();
    },
  );
});
