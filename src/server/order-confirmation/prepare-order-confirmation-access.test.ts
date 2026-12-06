import { describe, expect, it, vi } from "vitest";
import { hashOrderAccessToken } from "@/server/security/order-access-token";
import { deriveOrderEmailAccessToken } from "./order-email-access-token";
import type { OrderConfirmationAccessRepository } from "./order-confirmation-access-repository";
import {
  markOrderConfirmationAccessDelivered,
  prepareOrderConfirmationAccess,
} from "./prepare-order-confirmation-access";

const accessGrantId = "27000000-0000-4000-8000-000000000001";
const orderId = "24000000-0000-4000-8000-000000000001";
const tokenSecret = "s".repeat(32);

function repository(): OrderConfirmationAccessRepository {
  return {
    activate: vi.fn().mockResolvedValue(undefined),
    issue: vi.fn().mockResolvedValue({
      accessGrantId,
      customerEmail: "customer@example.invalid",
      expiresAt: new Date("2026-09-02T00:00:00.000Z"),
      publicReference: "ord_123456789012345678",
    }),
  };
}

describe("order confirmation access", () => {
  it("keeps plaintext in memory while persisting only its hash", async () => {
    const accessRepository = repository();
    const accessToken = deriveOrderEmailAccessToken({
      accessGrantId,
      secret: tokenSecret,
    });

    await expect(
      prepareOrderConfirmationAccess({
        accessGrantId,
        appOrigin: "https://orders.example.test",
        orderId,
        repository: accessRepository,
        tokenSecret,
      }),
    ).resolves.toEqual({
      accessUrl: `https://orders.example.test/orders/ord_123456789012345678/access?token=${accessToken}`,
      expiresAt: new Date("2026-09-02T00:00:00.000Z"),
      publicReference: "ord_123456789012345678",
      recipient: "customer@example.invalid",
    });
    expect(accessRepository.issue).toHaveBeenCalledWith({
      accessGrantId,
      orderId,
      tokenHash: hashOrderAccessToken(accessToken),
    });
    expect(
      JSON.stringify(vi.mocked(accessRepository.issue).mock.calls),
    ).not.toContain(accessToken);
  });

  it("activates the delivered grant only after the sender succeeds", async () => {
    const accessRepository = repository();

    await markOrderConfirmationAccessDelivered({
      accessGrantId,
      repository: accessRepository,
    });

    expect(accessRepository.activate).toHaveBeenCalledWith({ accessGrantId });
  });
});
