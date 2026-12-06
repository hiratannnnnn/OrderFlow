import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors/app-error";
import { createOrderStatusGetHandler } from "./order-status-get-handler";

const publicReference = "ord_123456789012345678";
const context = { params: Promise.resolve({ publicReference }) };
const status = {
  createdAt: "2026-08-26T00:00:00.000Z",
  currency: "JPY" as const,
  delivery: {
    estimatedDropoffAt: null,
    estimatedPickupAt: null,
    status: "not_requested" as const,
  },
  deliveryFee: 1_000,
  items: [
    {
      lineTotal: 500,
      name: "Cream puff",
      options: [],
      quantity: 1,
      unitPrice: 500,
    },
  ],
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

describe("order status route", () => {
  it("reads the scoped HttpOnly cookie and returns a non-cacheable public view", async () => {
    const getStatus = vi.fn().mockResolvedValue(status);
    const handler = createOrderStatusGetHandler(() => ({
      getStatus,
      guard: { enforce: vi.fn().mockResolvedValue(undefined) },
    }));
    const request = new NextRequest(
      `https://orders.example.test/api/orders/${publicReference}`,
      {
        headers: {
          cookie: `orderflow_order_${publicReference}=${"a".repeat(43)}`,
          "x-request-id": "request-001",
        },
      },
    );

    const response = await handler(request, context);

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-request-id")).toBe("request-001");
    expect(await response.json()).toEqual({ data: status });
    expect(getStatus).toHaveBeenCalledWith({
      accessToken: "a".repeat(43),
      publicReference,
    });
    expect(JSON.stringify(status)).not.toContain("customer@example");
    expect(JSON.stringify(status)).not.toContain("provider_");
    expect(JSON.stringify(status)).not.toContain("store_id");
  });

  it("passes a missing cookie through the indistinguishable access check", async () => {
    const getStatus = vi.fn().mockRejectedValue(
      new AppError({
        code: "ORDER_NOT_FOUND",
        message: "not found",
        status: 404,
      }),
    );
    const handler = createOrderStatusGetHandler(() => ({
      getStatus,
      guard: { enforce: vi.fn().mockResolvedValue(undefined) },
    }));

    const response = await handler(
      new NextRequest(`http://localhost:3000/api/orders/${publicReference}`),
      context,
    );

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "ORDER_NOT_FOUND" },
    });
    expect(getStatus).toHaveBeenCalledWith({
      accessToken: null,
      publicReference,
    });
  });
});
