import { createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";
import { describe, expect, it, vi } from "vitest";
import type { AppError } from "@/lib/errors/app-error";
import type { DeliveryQuoteProviderInput } from "@/server/delivery-quotes/delivery-quote-provider";
import type { DeliveryProviderInput } from "@/server/deliveries/delivery-provider";
import {
  type StripeCheckoutGateway,
  StripePaymentCheckoutProvider,
} from "./stripe/stripe-checkout-provider";
import { UberDirectClient } from "./uber-direct/uber-direct-client";
import { UberWebhookVerifier } from "./uber-direct/uber-webhook";

type ContractFixture<T> = Readonly<{
  provenance: {
    anonymization: string;
    confirmed_on: string;
    contract: string;
    provider: string;
    source: string;
  };
  response: T;
}>;

const uberEnv = {
  UBER_DIRECT_CLIENT_ID: "contract-client-id",
  UBER_DIRECT_CLIENT_SECRET: "contract-client-secret",
  UBER_DIRECT_CUSTOMER_ID: "51000000-0000-0000-0000-000000000020",
};
const quoteInput: DeliveryQuoteProviderInput = {
  dropoffAddress: {
    city: "テスト市",
    countryCode: "JP",
    postalCode: "0000000",
    state: "架空県",
    streetAddress: ["架空町2-2"],
  },
  pickupAddress: {
    city: "テスト市",
    countryCode: "JP",
    postalCode: "0000000",
    state: "架空県",
    streetAddress: ["架空町1-1"],
  },
  providerStoreId: "contract-store-1",
  requestedDeliveryAt: new Date("2026-09-02T01:00:00.000Z"),
};
const deliveryInput: DeliveryProviderInput = {
  dropoff: {
    address: quoteInput.dropoffAddress,
    name: "契約試験 顧客",
    phone: "+819000000020",
  },
  externalId: "55000000-0000-4000-8000-000000000001",
  manifestItems: [{ name: "試験商品", quantity: 1 }],
  manifestReference: "CONTRACT-0001",
  pickup: {
    address: quoteInput.pickupAddress,
    name: "契約試験 店舗",
    phone: "+81720000020",
  },
  providerQuoteId: "dqt_contract_quote_1",
  providerStoreId: "contract-store-1",
};

describe("provider contract fixtures", () => {
  it("keeps provenance and anonymization rules machine-checkable", async () => {
    const names = [
      "stripe-checkout-session.success.json",
      "uber-direct.quote.success.json",
      "uber-direct.delivery.success.json",
      "uber-direct.error-responses.json",
      "uber-direct.webhook.status-changed.json",
    ];

    for (const name of names) {
      const raw = await readFixtureText(name);
      const fixture = JSON.parse(raw) as {
        provenance?: Record<string, unknown>;
      };
      expect(fixture.provenance).toMatchObject({
        anonymization: expect.any(String),
        confirmed_on: "2026-09-02",
        contract: expect.any(String),
        provider: expect.stringMatching(/^(stripe|uber_direct)$/),
        source: expect.stringMatching(
          /^https:\/\/(docs\.stripe\.com|developer\.uber\.com)\//,
        ),
      });
      expect(raw).not.toMatch(/(?:sk|whsec)_(?:test|live)_/);
      expect(raw).not.toContain("client_secret");
      expect(raw).not.toMatch(
        /[\w.+-]+@(?!example\.invalid)[\w.-]+\.[A-Za-z]{2,}/,
      );
    }
  });

  it("accepts the documented Stripe Checkout Session response shape", async () => {
    const fixture = await readFixture<{
      id: string;
      url: string;
    }>("stripe-checkout-session.success.json");
    const provider = new StripePaymentCheckoutProvider(
      "https://orders.example.test",
      {
        create: vi.fn().mockResolvedValue(fixture.response),
      } as StripeCheckoutGateway,
    );

    await expect(
      provider.createCheckout({
        amount: 2_850,
        currency: "JPY",
        customerEmail: "contract@example.invalid",
        idempotencyKey: "checkout_session:contract-payment-1",
        orderId: "contract-order-1",
        paymentId: "contract-payment-1",
        publicReference: "contract-public-1",
      }),
    ).resolves.toEqual({
      providerCheckoutId: "cs_test_contract_session_1",
      redirectUrl:
        "https://checkout.stripe.com/c/pay/cs_test_contract_session_1",
    });
  });

  it("accepts documented Uber quote and delivery response shapes", async () => {
    const quote = await readFixture<Record<string, unknown>>(
      "uber-direct.quote.success.json",
    );
    const delivery = await readFixture<Record<string, unknown>>(
      "uber-direct.delivery.success.json",
    );
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(tokenResponse())
      .mockResolvedValueOnce(Response.json(quote.response))
      .mockResolvedValueOnce(Response.json(delivery.response));
    const client = new UberDirectClient(
      uberEnv,
      fetcher as unknown as typeof fetch,
    );

    await expect(client.createQuote(quoteInput)).resolves.toMatchObject({
      amount: 850,
      currency: "JPY",
      providerQuoteId: "dqt_contract_quote_1",
    });
    await expect(client.createDelivery(deliveryInput)).resolves.toMatchObject({
      currency: "JPY",
      deliveryFee: 850,
      providerDeliveryId: "del_contract_delivery_1",
      providerQuoteId: "dqt_contract_quote_1",
    });
  });

  it("classifies documented 403 as rejection and 429/500 as retryable", async () => {
    const fixture = JSON.parse(
      await readFixtureText("uber-direct.error-responses.json"),
    ) as { responses: Array<{ body: unknown; status: number }> };

    for (const response of fixture.responses) {
      const client = new UberDirectClient(
        uberEnv,
        vi
          .fn()
          .mockResolvedValueOnce(tokenResponse())
          .mockResolvedValueOnce(
            Response.json(response.body, { status: response.status }),
          ) as unknown as typeof fetch,
      );
      const expected =
        response.status === 403
          ? { code: "DELIVERY_REQUEST_REJECTED", status: 422 }
          : { code: "DELIVERY_PROVIDER_UNAVAILABLE", status: 503 };

      await expect(client.createDelivery(deliveryInput)).rejects.toMatchObject(
        expected satisfies Partial<AppError>,
      );
    }
  });

  it("verifies the documented Uber status event shape as exact raw bytes", async () => {
    const fixture = JSON.parse(
      await readFixtureText("uber-direct.webhook.status-changed.json"),
    ) as { payload: Record<string, unknown> };
    const rawBody = new TextEncoder().encode(JSON.stringify(fixture.payload));
    const signingKey = "contract-signing-key";
    const signature = createHmac("sha256", signingKey)
      .update(rawBody)
      .digest("hex");

    expect(
      new UberWebhookVerifier(signingKey).verify(
        rawBody,
        new Headers({ "x-uber-signature": signature }),
      ),
    ).toMatchObject({
      eventId: "86000000-0000-4000-8000-000000000020",
      externalId: "85000000-0000-4000-8000-000000000020",
      kind: "delivery_status",
      providerDeliveryId: "del_contract_delivery_1",
      providerStatus: "SCHEDULED",
    });
  });
});

async function readFixture<T>(name: string): Promise<ContractFixture<T>> {
  return JSON.parse(await readFixtureText(name)) as ContractFixture<T>;
}

async function readFixtureText(name: string): Promise<string> {
  return readFile(
    new URL(
      `../../../test/fixtures/provider-contracts/${name}`,
      import.meta.url,
    ),
    "utf8",
  );
}

function tokenResponse(): Response {
  return Response.json({
    access_token: "contract-access-token",
    expires_in: 3_600,
    token_type: "Bearer",
  });
}
