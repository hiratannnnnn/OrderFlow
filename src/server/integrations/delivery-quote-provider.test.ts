import { describe, expect, it } from "vitest";
import type { AppError } from "@/lib/errors/app-error";
import type { DeliveryQuoteProviderInput } from "@/server/delivery-quotes/delivery-quote-provider";
import { createDeliveryQuoteProvider } from "./delivery-quote-provider";
import { FakeDeliveryQuoteProvider } from "./fake-delivery/fake-delivery-quote-provider";
import { UberDirectClient } from "./uber-direct/uber-direct-client";

const now = new Date("2026-08-26T00:00:00.000Z");
const input: DeliveryQuoteProviderInput = {
  dropoffAddress: {
    city: "藤井寺市",
    countryCode: "JP",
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
  providerStoreId: null,
  requestedDeliveryAt: new Date("2026-08-26T03:00:00.000Z"),
};

describe("FakeDeliveryQuoteProvider", () => {
  it("returns a deterministic 15-minute JPY quote for local development", async () => {
    const provider = new FakeDeliveryQuoteProvider({
      createId: () => "52000000-0000-0000-0000-000000000001",
      now: () => now,
      scenario: "success",
    });

    await expect(provider.createQuote(input)).resolves.toEqual({
      amount: 850,
      currency: "JPY",
      expiresAt: new Date("2026-08-26T00:15:00.000Z"),
      providerQuoteId: "dqt_fake_52000000000000000000000000000001",
      quotedAt: now,
    });
    expect(provider.providerName).toBe("fake_delivery");
  });

  it.each([
    ["まぼろし町1-1", 450],
    ["まぼろし町2-2", 850],
    ["おとぎ町3-3", 1_350],
  ] as const)(
    "returns the development fee marker for %s",
    async (streetAddress, amount) => {
      const provider = new FakeDeliveryQuoteProvider({
        createId: () => "52000000-0000-0000-0000-000000000003",
        now: () => now,
      });

      await expect(
        provider.createQuote({
          ...input,
          dropoffAddress: {
            ...input.dropoffAddress,
            streetAddress: [streetAddress],
          },
        }),
      ).resolves.toMatchObject({ amount });
    },
  );

  it("keeps unrecognized addresses deterministic without pretending to geocode", async () => {
    const provider = new FakeDeliveryQuoteProvider({ now: () => now });

    await expect(
      provider.createQuote({
        ...input,
        dropoffAddress: {
          ...input.dropoffAddress,
          streetAddress: ["未知の架空町9-9"],
        },
      }),
    ).resolves.toMatchObject({ amount: 850 });
  });

  it.each([
    ["unserviceable", "DELIVERY_QUOTE_UNAVAILABLE", 422],
    ["provider_unavailable", "DELIVERY_PROVIDER_UNAVAILABLE", 503],
  ] as const)(
    "reproduces the %s failure scenario",
    async (scenario, code, status) => {
      const provider = new FakeDeliveryQuoteProvider({ scenario });

      await expect(provider.createQuote(input)).rejects.toMatchObject({
        code,
        status,
      } satisfies Partial<AppError>);
    },
  );

  it("returns an already expired quote for expiry-boundary tests", async () => {
    const provider = new FakeDeliveryQuoteProvider({
      createId: () => "52000000-0000-0000-0000-000000000002",
      now: () => now,
      scenario: "expired",
    });

    await expect(provider.createQuote(input)).resolves.toMatchObject({
      expiresAt: new Date("2026-08-25T23:59:00.000Z"),
      quotedAt: new Date("2026-08-25T23:44:00.000Z"),
    });
  });
});

describe("delivery quote provider selection", () => {
  it("defaults to Fake outside production", () => {
    expect(
      createDeliveryQuoteProvider({ NODE_ENV: "development" }),
    ).toBeInstanceOf(FakeDeliveryQuoteProvider);
  });

  it("selects Uber Direct only with complete server credentials", () => {
    expect(
      createDeliveryQuoteProvider({
        DELIVERY_QUOTE_PROVIDER: "uber_direct",
        NODE_ENV: "development",
        UBER_DIRECT_CLIENT_ID: "client-id",
        UBER_DIRECT_CLIENT_SECRET: "client-secret",
        UBER_DIRECT_CUSTOMER_ID: "51000000-0000-0000-0000-000000000001",
      }),
    ).toBeInstanceOf(UberDirectClient);
  });

  it("refuses Fake explicitly in production", () => {
    expect(() =>
      createDeliveryQuoteProvider({
        DELIVERY_QUOTE_PROVIDER: "fake",
        NODE_ENV: "production",
      }),
    ).toThrowError(
      expect.objectContaining({
        code: "FAKE_DELIVERY_PROVIDER_FORBIDDEN",
        status: 503,
      }),
    );
  });

  it("defaults production to Uber Direct and requires its credentials", () => {
    expect(() =>
      createDeliveryQuoteProvider({ NODE_ENV: "production" }),
    ).toThrowError(
      expect.objectContaining({
        code: "DELIVERY_PROVIDER_NOT_CONFIGURED",
        status: 503,
      }),
    );
  });

  it("rejects unknown modes and Fake scenarios", () => {
    expect(() =>
      createDeliveryQuoteProvider({ DELIVERY_QUOTE_PROVIDER: "unknown" }),
    ).toThrowError(
      expect.objectContaining({ code: "DELIVERY_PROVIDER_MODE_INVALID" }),
    );
    expect(() =>
      createDeliveryQuoteProvider({
        DELIVERY_QUOTE_PROVIDER: "fake",
        FAKE_DELIVERY_QUOTE_SCENARIO: "unknown",
      }),
    ).toThrowError(
      expect.objectContaining({ code: "FAKE_DELIVERY_SCENARIO_INVALID" }),
    );
  });
});
