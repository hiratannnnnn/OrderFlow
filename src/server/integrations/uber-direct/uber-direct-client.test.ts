import { describe, expect, it, vi } from "vitest";
import type { AppError } from "@/lib/errors/app-error";
import type { DeliveryQuoteProviderInput } from "@/server/delivery-quotes/delivery-quote-provider";
import type { DeliveryProviderInput } from "@/server/deliveries/delivery-provider";
import { UberDirectClient } from "./uber-direct-client";
import { parseUberDirectEnv } from "./uber-direct-env";

const env = {
  UBER_DIRECT_CLIENT_ID: "client-id",
  UBER_DIRECT_CLIENT_SECRET: "client-secret",
  UBER_DIRECT_CUSTOMER_ID: "51000000-0000-0000-0000-000000000001",
};
const input: DeliveryQuoteProviderInput = {
  dropoffAddress: {
    city: "藤井寺市",
    countryCode: "JP",
    latitude: 34.57,
    longitude: 135.6,
    postalCode: "5830000",
    state: "大阪府",
    streetAddress: ["まぼろし町2-2"],
  },
  pickupAddress: {
    city: "藤井寺市",
    countryCode: "JP",
    postalCode: "5830000",
    state: "大阪府",
    streetAddress: ["架空町1-1"],
  },
  providerStoreId: "store-1",
  requestedDeliveryAt: new Date("2026-08-26T03:00:00.000Z"),
};
const deliveryInput: DeliveryProviderInput = {
  dropoff: {
    address: input.dropoffAddress,
    name: "受取 太郎",
    phone: "+819000000001",
  },
  externalId: "55000000-0000-4000-8000-000000000001",
  manifestItems: [
    { name: "シュークリーム 6個セット", quantity: 2 },
    { name: "シュークリーム 12個セット", quantity: 1 },
  ],
  manifestReference: "ORDERFLOW-000001",
  pickup: {
    address: input.pickupAddress,
    name: "OrderFlow Demo Store",
    phone: "+81720000000",
  },
  providerQuoteId: "dqt_test",
  providerStoreId: "store-1",
};

describe("UberDirectClient", () => {
  it("uses client credentials, structured addresses, and caches the token", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          access_token: "access-token",
          expires_in: 2_592_000,
          token_type: "Bearer",
        }),
      )
      .mockImplementation(() =>
        Promise.resolve(
          Response.json({
            created: "2026-08-26T00:00:00.000Z",
            currency: "jpy",
            expires: "2026-08-26T00:15:00.000Z",
            fee: 850,
            id: "dqt_test",
          }),
        ),
      );
    const client = new UberDirectClient(
      env,
      fetcher as unknown as typeof fetch,
      () => new Date("2026-08-26T00:00:00.000Z").getTime(),
    );

    await expect(client.createQuote(input)).resolves.toEqual({
      amount: 850,
      currency: "JPY",
      expiresAt: new Date("2026-08-26T00:15:00.000Z"),
      providerQuoteId: "dqt_test",
      quotedAt: new Date("2026-08-26T00:00:00.000Z"),
    });
    await client.createQuote(input);

    expect(fetcher).toHaveBeenCalledTimes(3);
    const authRequest = fetcher.mock.calls[0];
    expect(authRequest?.[0]).toBe("https://auth.uber.com/oauth/v2/token");
    expect(String(authRequest?.[1]?.body)).toContain("scope=eats.deliveries");

    const quoteRequest = fetcher.mock.calls[1];
    expect(quoteRequest?.[0]).toBe(
      "https://api.uber.com/v1/customers/51000000-0000-0000-0000-000000000001/delivery_quotes",
    );
    const body = JSON.parse(String(quoteRequest?.[1]?.body));
    expect(JSON.parse(body.dropoff_address)).toEqual({
      city: "藤井寺市",
      country: "JP",
      state: "大阪府",
      street_address: ["まぼろし町2-2"],
      zip_code: "5830000",
    });
    expect(body).toMatchObject({
      dropoff_latitude: 34.57,
      dropoff_longitude: 135.6,
      dropoff_ready_dt: "2026-08-26T03:00:00.000Z",
      external_store_id: "store-1",
    });
  });

  it("maps rejected addresses to a public 422 without provider details", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          access_token: "access-token",
          expires_in: 2_592_000,
          token_type: "Bearer",
        }),
      )
      .mockResolvedValueOnce(
        Response.json({ code: "provider-private-code" }, { status: 400 }),
      );
    const client = new UberDirectClient(
      env,
      fetcher as unknown as typeof fetch,
    );

    await expect(client.createQuote(input)).rejects.toMatchObject({
      code: "DELIVERY_QUOTE_UNAVAILABLE",
      status: 422,
    } satisfies Partial<AppError>);
  });

  it("maps network failures to a retryable provider error", async () => {
    const fetcher = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
    const client = new UberDirectClient(
      env,
      fetcher as unknown as typeof fetch,
    );

    await expect(client.createQuote(input)).rejects.toMatchObject({
      code: "DELIVERY_PROVIDER_UNAVAILABLE",
      status: 503,
    } satisfies Partial<AppError>);
  });

  it("creates a delivery with the quoted structured addresses and stable external ID", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          access_token: "access-token",
          expires_in: 2_592_000,
          token_type: "Bearer",
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          currency: "jpy",
          dropoff_eta: "2026-08-26T01:00:00.000Z",
          fee: 850,
          id: "del_test",
          pickup_eta: "2026-08-26T00:30:00.000Z",
          quote_id: "dqt_test",
          status: "pending",
        }),
      );
    const client = new UberDirectClient(
      env,
      fetcher as unknown as typeof fetch,
    );

    await expect(client.createDelivery(deliveryInput)).resolves.toEqual({
      currency: "JPY",
      deliveryFee: 850,
      estimatedDropoffAt: new Date("2026-08-26T01:00:00.000Z"),
      estimatedPickupAt: new Date("2026-08-26T00:30:00.000Z"),
      providerDeliveryId: "del_test",
      providerQuoteId: "dqt_test",
    });

    const request = fetcher.mock.calls[1];
    expect(request?.[0]).toBe(
      "https://api.uber.com/v1/customers/51000000-0000-0000-0000-000000000001/deliveries",
    );
    const body = JSON.parse(String(request?.[1]?.body));
    expect(body).toMatchObject({
      dropoff_latitude: 34.57,
      dropoff_longitude: 135.6,
      dropoff_name: "受取 太郎",
      dropoff_phone_number: "+819000000001",
      external_id: "55000000-0000-4000-8000-000000000001",
      external_store_id: "store-1",
      manifest_items: [
        { name: "シュークリーム 6個セット", quantity: 2 },
        { name: "シュークリーム 12個セット", quantity: 1 },
      ],
      manifest_reference: "ORDERFLOW-000001",
      pickup_name: "OrderFlow Demo Store",
      pickup_phone_number: "+81720000000",
      quote_id: "dqt_test",
    });
    expect(JSON.parse(body.dropoff_address)).toEqual({
      city: "藤井寺市",
      country: "JP",
      state: "大阪府",
      street_address: ["まぼろし町2-2"],
      zip_code: "5830000",
    });
  });

  it.each([
    [{ ...baseDeliveryResponse(), quote_id: "dqt_other" }, 200],
    [{ ...baseDeliveryResponse(), pickup_eta: "not-a-date" }, 200],
    [{ ...baseDeliveryResponse(), fee: -1 }, 200],
    [{ ...baseDeliveryResponse(), status: "delivered" }, 200],
  ])(
    "rejects malformed or mismatched create-delivery responses",
    async (body, status) => {
      const fetcher = authorizedDeliveryFetcher(body, status);
      const client = new UberDirectClient(
        env,
        fetcher as unknown as typeof fetch,
      );

      await expect(client.createDelivery(deliveryInput)).rejects.toMatchObject({
        code: "DELIVERY_PROVIDER_RESPONSE_INVALID",
        status: 503,
      } satisfies Partial<AppError>);
    },
  );

  it.each([400, 409, 422])(
    "maps provider rejection status %s without exposing its body",
    async (status) => {
      const fetcher = authorizedDeliveryFetcher(
        { code: "customer_blocked", message: "private provider detail" },
        status,
      );
      const client = new UberDirectClient(
        env,
        fetcher as unknown as typeof fetch,
      );

      await expect(client.createDelivery(deliveryInput)).rejects.toMatchObject({
        code: "DELIVERY_REQUEST_REJECTED",
        message: expect.not.stringContaining("customer_blocked"),
        status: 422,
      } satisfies Partial<AppError>);
    },
  );

  it("treats an ambiguous network failure as unavailable, never as success", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          access_token: "access-token",
          expires_in: 2_592_000,
          token_type: "Bearer",
        }),
      )
      .mockRejectedValueOnce(new TypeError("connection closed after write"));
    const client = new UberDirectClient(
      env,
      fetcher as unknown as typeof fetch,
    );

    await expect(client.createDelivery(deliveryInput)).rejects.toMatchObject({
      code: "DELIVERY_PROVIDER_UNAVAILABLE",
      status: 503,
    } satisfies Partial<AppError>);
  });

  it("reports missing credential names without exposing configured secrets", () => {
    const secret = "must-not-appear";

    expect(() =>
      parseUberDirectEnv({
        UBER_DIRECT_CLIENT_ID: "client-id",
        UBER_DIRECT_CLIENT_SECRET: secret,
      }),
    ).toThrowError(
      expect.objectContaining({
        details: { keys: ["UBER_DIRECT_CUSTOMER_ID"] },
        message: expect.not.stringContaining(secret),
      }),
    );
  });
});

function baseDeliveryResponse(): Record<string, unknown> {
  return {
    currency: "jpy",
    dropoff_eta: null,
    fee: 850,
    id: "del_test",
    pickup_eta: null,
    quote_id: "dqt_test",
    status: "pending",
  };
}

function authorizedDeliveryFetcher(
  body: unknown,
  status: number,
): ReturnType<typeof vi.fn> {
  return vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        access_token: "access-token",
        expires_in: 2_592_000,
        token_type: "Bearer",
      }),
    )
    .mockResolvedValueOnce(Response.json(body, { status }));
}
