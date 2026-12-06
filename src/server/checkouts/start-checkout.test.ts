import { describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors/app-error";
import type { IssuedOrderAccessToken } from "@/server/security/order-access-token";
import type {
  CheckoutContext,
  CheckoutRepository,
} from "./checkout-repository";
import type { PaymentCheckoutProvider } from "./payment-checkout-provider";
import {
  calculateOrderAccessTtlSeconds,
  startCheckout,
} from "./start-checkout";

const now = new Date("2026-08-26T00:00:00.000Z");
const token: IssuedOrderAccessToken = {
  expiresAt: new Date("2026-09-02T00:00:00.000Z"),
  hash: "h".repeat(43),
  token: "secret-order-token",
};
const requestBody = {
  customer: {
    email: "customer@example.invalid",
    name: "Customer",
    phone: "+819012345678",
  },
  deliveryAddress: {
    city: "藤井寺市",
    countryCode: "JP" as const,
    latitude: 34.57,
    longitude: 135.6,
    postalCode: "583-0000",
    state: "大阪府",
    streetAddress: ["まぼろし町2-2"],
  },
  deliveryQuoteId: "43000000-0000-0000-0000-000000000001",
  items: [
    {
      productId: "44000000-0000-0000-0000-000000000001",
      quantity: 2,
    },
  ],
  requestedDeliveryAt: "2026-08-26T12:00:00+09:00",
};
const executeContext: CheckoutContext = {
  amount: 2_000,
  currency: "JPY",
  decision: "execute",
  orderId: "45000000-0000-0000-0000-000000000001",
  paymentId: "46000000-0000-0000-0000-000000000001",
  providerCheckoutId: null,
  publicReference: "ord_123456789012345678",
  redirectUrl: null,
  storeId: "42000000-0000-0000-0000-000000000001",
};

function dependencies(context: CheckoutContext = executeContext) {
  const repository: CheckoutRepository = {
    begin: vi.fn().mockResolvedValue(context),
    complete: vi.fn().mockResolvedValue({
      ...context,
      providerCheckoutId: "cs_fake_1",
      redirectUrl:
        "http://localhost:3000/orders/ord_123456789012345678/fake-payment",
    }),
    fail: vi.fn().mockResolvedValue(undefined),
  };
  const paymentProvider: PaymentCheckoutProvider = {
    createCheckout: vi.fn().mockResolvedValue({
      providerCheckoutId: "cs_fake_1",
      redirectUrl:
        "http://localhost:3000/orders/ord_123456789012345678/fake-payment",
    }),
    providerName: "fake_payment",
  };
  return { paymentProvider, repository };
}

function start(
  deps: ReturnType<typeof dependencies>,
  overrides: Partial<Parameters<typeof startCheckout>[0]> = {},
) {
  const rawBody = JSON.stringify(requestBody);
  return startCheckout({
    body: requestBody,
    idempotencyKey: "checkout-request-001",
    issueAccessToken: () => token,
    now,
    rawBody,
    storeSlug: "test-store",
    ...deps,
    ...overrides,
  });
}

describe("startCheckout", () => {
  it("keeps access valid through seven days after the requested delivery", () => {
    expect(
      calculateOrderAccessTtlSeconds(now, new Date("2026-08-26T03:00:00.000Z")),
    ).toBe(7 * 24 * 60 * 60 + 3 * 60 * 60);
    expect(
      calculateOrderAccessTtlSeconds(now, new Date("2026-09-15T00:00:00.000Z")),
    ).toBe(27 * 24 * 60 * 60);
  });

  it("creates one provider checkout from the trusted database total and completes it", async () => {
    const deps = dependencies();

    await expect(start(deps)).resolves.toEqual({
      accessToken: token,
      orderReference: executeContext.publicReference,
      redirectUrl:
        "http://localhost:3000/orders/ord_123456789012345678/fake-payment",
    });
    expect(deps.repository.begin).toHaveBeenCalledWith(
      expect.objectContaining({
        orderAccessTokenHash: token.hash,
        paymentProvider: "fake_payment",
        storeSlug: "test-store",
      }),
    );
    expect(deps.paymentProvider.createCheckout).toHaveBeenCalledWith({
      amount: 2_000,
      currency: "JPY",
      customerEmail: "customer@example.invalid",
      idempotencyKey: `checkout_session:${executeContext.paymentId}`,
      orderId: executeContext.orderId,
      paymentId: executeContext.paymentId,
      publicReference: executeContext.publicReference,
    });
    expect(deps.repository.complete).toHaveBeenCalledWith(
      expect.objectContaining({
        paymentId: executeContext.paymentId,
        providerCheckoutId: "cs_fake_1",
      }),
    );
    expect(deps.repository.fail).not.toHaveBeenCalled();
  });

  it("replays the stored redirect without calling the provider again", async () => {
    const deps = dependencies({
      ...executeContext,
      decision: "replay",
      providerCheckoutId: "cs_fake_existing",
      redirectUrl: "https://checkout.example.test/existing",
    });

    await expect(start(deps)).resolves.toMatchObject({
      orderReference: executeContext.publicReference,
      redirectUrl: "https://checkout.example.test/existing",
    });
    expect(deps.paymentProvider.createCheckout).not.toHaveBeenCalled();
    expect(deps.repository.complete).not.toHaveBeenCalled();
  });

  it("records provider creation failures as retryable", async () => {
    const deps = dependencies();
    vi.mocked(deps.paymentProvider.createCheckout).mockRejectedValue(
      new AppError({
        code: "PAYMENT_PROVIDER_UNAVAILABLE",
        message: "unavailable",
        status: 503,
      }),
    );

    await expect(start(deps)).rejects.toMatchObject({
      code: "PAYMENT_PROVIDER_UNAVAILABLE",
    });
    expect(deps.repository.fail).toHaveBeenCalledWith(
      expect.objectContaining({
        errorCode: "PAYMENT_PROVIDER_UNAVAILABLE",
        paymentId: executeContext.paymentId,
      }),
    );
    expect(deps.repository.complete).not.toHaveBeenCalled();
  });

  it("does not downgrade a checkout when only completion acknowledgement fails", async () => {
    const deps = dependencies();
    vi.mocked(deps.repository.complete).mockRejectedValue(
      new Error("database response was lost"),
    );

    await expect(start(deps)).rejects.toThrow("database response was lost");
    expect(deps.repository.fail).not.toHaveBeenCalled();
  });

  it("rejects invalid input before issuing tokens or touching dependencies", async () => {
    const deps = dependencies();
    const issueAccessToken = vi.fn(() => token);

    await expect(
      start(deps, {
        body: { ...requestBody, deliveryQuoteId: "not-a-uuid" },
        issueAccessToken,
      }),
    ).rejects.toMatchObject({ code: "CHECKOUT_INPUT_INVALID", status: 400 });
    expect(issueAccessToken).not.toHaveBeenCalled();
    expect(deps.repository.begin).not.toHaveBeenCalled();
    expect(deps.paymentProvider.createCheckout).not.toHaveBeenCalled();
  });

  it("rejects product options until a trusted option model exists", async () => {
    const deps = dependencies();
    const issueAccessToken = vi.fn(() => token);

    await expect(
      start(deps, {
        body: {
          ...requestBody,
          items: [
            {
              ...requestBody.items[0],
              options: [{ name: "cream", value: "vanilla" }],
            },
          ],
        },
        issueAccessToken,
      }),
    ).rejects.toMatchObject({ code: "CHECKOUT_INPUT_INVALID", status: 400 });
    expect(issueAccessToken).not.toHaveBeenCalled();
    expect(deps.repository.begin).not.toHaveBeenCalled();
    expect(deps.paymentProvider.createCheckout).not.toHaveBeenCalled();
  });

  it("rejects a phone-shaped string that cannot be used to contact the customer", async () => {
    const deps = dependencies();
    const issueAccessToken = vi.fn(() => token);

    await expect(
      start(deps, {
        body: {
          ...requestBody,
          customer: { ...requestBody.customer, phone: "--------" },
        },
        issueAccessToken,
      }),
    ).rejects.toMatchObject({ code: "CHECKOUT_INPUT_INVALID", status: 400 });
    expect(issueAccessToken).not.toHaveBeenCalled();
    expect(deps.repository.begin).not.toHaveBeenCalled();
    expect(deps.paymentProvider.createCheckout).not.toHaveBeenCalled();
  });

  it("rejects duplicate product lines before totals or side effects become ambiguous", async () => {
    const deps = dependencies();
    const issueAccessToken = vi.fn(() => token);

    await expect(
      start(deps, {
        body: {
          ...requestBody,
          items: [requestBody.items[0], requestBody.items[0]],
        },
        issueAccessToken,
      }),
    ).rejects.toMatchObject({ code: "CHECKOUT_INPUT_INVALID", status: 400 });
    expect(issueAccessToken).not.toHaveBeenCalled();
    expect(deps.repository.begin).not.toHaveBeenCalled();
    expect(deps.paymentProvider.createCheckout).not.toHaveBeenCalled();
  });
});
