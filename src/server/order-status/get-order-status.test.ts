import { describe, expect, it, vi } from "vitest";
import { hashOrderAccessToken } from "@/server/security/order-access-token";
import { getOrderStatus, orderAccessCookieName } from "./get-order-status";
import type { OrderStatusRepository } from "./order-status-repository";

const accessToken = "a".repeat(43);
const publicReference = "ord_123456789012345678";
const status = {
  createdAt: "2026-08-26T00:00:00.000Z",
  currency: "JPY" as const,
  delivery: {
    estimatedDropoffAt: null,
    estimatedPickupAt: null,
    status: "not_requested" as const,
  },
  deliveryFee: 1_000,
  items: [],
  orderStatus: "pending_payment" as const,
  paymentStatus: "pending" as const,
  preparationStatus: "not_started" as const,
  publicReference,
  requestedDeliveryAt: "2026-08-26T03:00:00.000Z",
  storeSlug: "test-store",
  subtotal: 500,
  taxTotal: 37,
  total: 1_500,
};

describe("getOrderStatus", () => {
  it("hashes the cookie token before reading the customer order", async () => {
    const repository: OrderStatusRepository = {
      findByAccess: vi.fn().mockResolvedValue(status),
    };

    await expect(
      getOrderStatus({ accessToken, publicReference, repository }),
    ).resolves.toEqual(status);
    expect(repository.findByAccess).toHaveBeenCalledWith({
      publicReference,
      tokenHash: hashOrderAccessToken(accessToken),
    });
  });

  it.each([null, "short", "!".repeat(43)])(
    "hides a missing or malformed token behind not found",
    async (token) => {
      const repository: OrderStatusRepository = {
        findByAccess: vi.fn(),
      };

      await expect(
        getOrderStatus({ accessToken: token, publicReference, repository }),
      ).rejects.toMatchObject({ code: "ORDER_NOT_FOUND", status: 404 });
      expect(repository.findByAccess).not.toHaveBeenCalled();
    },
  );

  it("only creates cookie names for valid public references", () => {
    expect(orderAccessCookieName(publicReference)).toBe(
      `orderflow_order_${publicReference}`,
    );
    expect(orderAccessCookieName("../invalid")).toBeNull();
  });
});
