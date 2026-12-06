import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { createOrderStatusGetHandler } from "./orders/[publicReference]/order-status-get-handler";
import { createFakePaymentPostHandler } from "./orders/[publicReference]/fake-payment/fake-payment-post-handler";
import { createCheckoutPostHandler } from "./stores/[storeSlug]/checkouts/checkout-post-handler";
import { createDeliveryQuotePostHandler } from "./stores/[storeSlug]/delivery-quotes/delivery-quote-post-handler";

const appOrigin = "http://localhost:3000";
const storeSlug = "test-store";
const publicReference = "ord_123456789012345678";
const quoteId = "11111111-1111-4111-8111-111111111111";
const guard = { enforce: vi.fn().mockResolvedValue(undefined) };
const productId = "22222222-2222-4222-8222-222222222222";
const accessToken = "a".repeat(43);
const sessionId = `cs_fake_${"b".repeat(32)}`;
const requestedDeliveryAt = "2026-08-27T03:00:00.000Z";

describe("Fake order HTTP flow", () => {
  it("carries the quote, order cookie, Fake session, and paid status through the public routes", async () => {
    let paid = false;
    const createQuote = vi.fn().mockResolvedValue({
      amount: 850,
      currency: "JPY",
      expiresAt: "2026-08-26T01:15:00.000Z",
      quoteId,
      requestedDeliveryAt,
    });
    const startCheckout = vi.fn().mockResolvedValue({
      accessToken: {
        expiresAt: new Date("2026-09-02T00:00:00.000Z"),
        hash: "server-only-hash",
        token: accessToken,
      },
      orderReference: publicReference,
      redirectUrl: `${appOrigin}/orders/${publicReference}/fake-payment?session_id=${sessionId}`,
    });
    const completePayment = vi.fn().mockImplementation(async (input) => {
      expect(input).toMatchObject({
        accessToken,
        providerCheckoutId: sessionId,
        publicReference,
      });
      paid = true;
      return {
        orderStatus: "confirmed",
        paymentStatus: "paid",
        publicReference,
      };
    });
    const getStatus = vi.fn().mockImplementation(async (input) => {
      expect(input).toEqual({ accessToken, publicReference });
      return customerOrderStatus(paid);
    });

    const quoteResponse = await createDeliveryQuotePostHandler(() => ({
      create: createQuote,
      guard,
    }))(
      new Request(`${appOrigin}/api/stores/${storeSlug}/delivery-quotes`, {
        body: JSON.stringify({
          deliveryAddress: {
            addressLine1: "まぼろし町2-2",
            city: "藤井寺市",
            postalCode: "583-0000",
            prefecture: "大阪府",
          },
          requestedDeliveryAt,
        }),
        headers: { "content-type": "application/json" },
        method: "POST",
      }),
      { params: Promise.resolve({ storeSlug }) },
    );
    expect(quoteResponse.status).toBe(201);
    const quote = (await quoteResponse.json()).data;
    expect(quote).toMatchObject({ amount: 850, quoteId });

    const checkoutBody = JSON.stringify({
      customer: {
        email: "customer@example.test",
        name: "Test Customer",
        phone: "+81 90-1234-5678",
      },
      deliveryAddress: {
        addressLine1: "まぼろし町2-2",
        city: "藤井寺市",
        postalCode: "583-0000",
        prefecture: "大阪府",
      },
      deliveryQuoteId: quote.quoteId,
      items: [{ productId, quantity: 2 }],
      requestedDeliveryAt: quote.requestedDeliveryAt,
    });
    const checkoutResponse = await createCheckoutPostHandler(() => ({
      appOrigin,
      guard,
      start: startCheckout,
    }))(
      new Request(`${appOrigin}/api/stores/${storeSlug}/checkouts`, {
        body: checkoutBody,
        headers: {
          "content-type": "application/json",
          "idempotency-key": "fake-flow-001",
        },
        method: "POST",
      }),
      { params: Promise.resolve({ storeSlug }) },
    );
    expect(checkoutResponse.status).toBe(201);
    const checkout = (await checkoutResponse.json()).data;
    expect(checkout).toEqual({
      orderReference: publicReference,
      redirectUrl: `${appOrigin}/orders/${publicReference}/fake-payment?session_id=${sessionId}`,
    });
    expect(startCheckout).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: "fake-flow-001",
        storeSlug,
      }),
    );
    const cookie = checkoutResponse.headers.get("set-cookie")?.split(";", 1)[0];
    expect(cookie).toBe(`orderflow_order_${publicReference}=${accessToken}`);
    expect(checkoutResponse.headers.get("set-cookie")).not.toContain(
      "server-only-hash",
    );

    const statusHandler = createOrderStatusGetHandler(() => ({
      getStatus,
      guard,
    }));
    const pendingStatusResponse = await statusHandler(
      orderStatusRequest(cookie),
      { params: Promise.resolve({ publicReference }) },
    );
    expect(pendingStatusResponse.status).toBe(200);
    await expect(pendingStatusResponse.json()).resolves.toMatchObject({
      data: {
        orderStatus: "pending_payment",
        paymentStatus: "pending",
        publicReference,
      },
    });

    const paymentResponse = await createFakePaymentPostHandler(() => ({
      appOrigin,
      complete: completePayment,
      enabled: true,
    }))(
      new NextRequest(
        `${appOrigin}/api/orders/${publicReference}/fake-payment`,
        {
          body: new URLSearchParams({ sessionId }),
          headers: { cookie: cookie ?? "", origin: appOrigin },
          method: "POST",
        },
      ),
      { params: Promise.resolve({ publicReference }) },
    );
    expect(paymentResponse.status).toBe(303);
    expect(paymentResponse.headers.get("location")).toBe(
      `${appOrigin}/orders/${publicReference}?payment=complete`,
    );

    const statusResponse = await statusHandler(orderStatusRequest(cookie), {
      params: Promise.resolve({ publicReference }),
    });
    expect(statusResponse.status).toBe(200);
    await expect(statusResponse.json()).resolves.toMatchObject({
      data: {
        orderStatus: "confirmed",
        paymentStatus: "paid",
        publicReference,
      },
    });
  });
});

function orderStatusRequest(cookie: string | undefined): NextRequest {
  return new NextRequest(`${appOrigin}/api/orders/${publicReference}`, {
    headers: { cookie: cookie ?? "" },
  });
}

function customerOrderStatus(paid: boolean) {
  return {
    createdAt: "2026-08-26T00:00:00.000Z",
    currency: "JPY" as const,
    delivery: {
      estimatedDropoffAt: null,
      estimatedPickupAt: null,
      status: "not_requested" as const,
    },
    deliveryFee: 850,
    items: [
      {
        lineTotal: 1_000,
        name: "Cream puff",
        options: [],
        quantity: 2,
        unitPrice: 500,
      },
    ],
    orderStatus: paid ? ("confirmed" as const) : ("pending_payment" as const),
    paymentStatus: paid ? ("paid" as const) : ("pending" as const),
    preparationStatus: "not_started" as const,
    publicReference,
    requestedDeliveryAt,
    subtotal: 1_000,
    taxTotal: 74,
    total: 1_850,
  };
}
