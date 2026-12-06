import { describe, expect, it } from "vitest";
import type { AppError } from "@/lib/errors/app-error";
import type { DeliveryProviderInput } from "@/server/deliveries/delivery-provider";
import { createDeliveryProvider } from "./delivery-provider";
import { FakeDeliveryProvider } from "./fake-delivery/fake-delivery-provider";
import { UberDirectClient } from "./uber-direct/uber-direct-client";

const address = {
  city: "藤井寺市",
  countryCode: "JP" as const,
  postalCode: "5830000",
  state: "大阪府",
  streetAddress: ["まぼろし町2-2"],
};
const input: DeliveryProviderInput = {
  dropoff: { address, name: "受取 太郎", phone: "+819000000001" },
  externalId: "55000000-0000-4000-8000-000000000001",
  manifestItems: [{ name: "シュークリーム 6個セット", quantity: 2 }],
  manifestReference: "ORDERFLOW-000001",
  pickup: {
    address: { ...address, streetAddress: ["架空町1-1"] },
    name: "OrderFlow Demo Store",
    phone: "+81720000000",
  },
  providerQuoteId: "dqt_fake_1",
  providerStoreId: null,
};

describe("FakeDeliveryProvider", () => {
  it("returns the same provider ID when an idempotent external ID is retried", async () => {
    const provider = new FakeDeliveryProvider({
      now: () => new Date("2026-09-02T00:00:00.000Z"),
    });

    const first = await provider.createDelivery(input);
    const retried = await provider.createDelivery(input);

    expect(retried).toEqual(first);
    expect(first).toEqual({
      currency: "JPY",
      deliveryFee: 850,
      estimatedDropoffAt: new Date("2026-09-02T00:45:00.000Z"),
      estimatedPickupAt: new Date("2026-09-02T00:20:00.000Z"),
      providerDeliveryId: "del_fake_55000000000040008000000000000001",
      providerQuoteId: "dqt_fake_1",
    });
  });

  it.each([
    ["rejected", "DELIVERY_REQUEST_REJECTED", 422],
    ["provider_unavailable", "DELIVERY_PROVIDER_UNAVAILABLE", 503],
  ] as const)(
    "reproduces %s without a fake success",
    async (scenario, code, status) => {
      const provider = new FakeDeliveryProvider({ scenario });

      await expect(provider.createDelivery(input)).rejects.toMatchObject({
        code,
        status,
      } satisfies Partial<AppError>);
    },
  );
});

describe("delivery provider selection", () => {
  it("defaults to Fake outside production", () => {
    expect(createDeliveryProvider({ NODE_ENV: "test" })).toBeInstanceOf(
      FakeDeliveryProvider,
    );
  });

  it("selects Uber only with complete server credentials", () => {
    expect(
      createDeliveryProvider({
        DELIVERY_PROVIDER: "uber_direct",
        NODE_ENV: "development",
        UBER_DIRECT_CLIENT_ID: "client-id",
        UBER_DIRECT_CLIENT_SECRET: "client-secret",
        UBER_DIRECT_CUSTOMER_ID: "51000000-0000-0000-0000-000000000001",
      }),
    ).toBeInstanceOf(UberDirectClient);
  });

  it("refuses Fake in production and rejects invalid scenarios", () => {
    expect(() =>
      createDeliveryProvider({
        DELIVERY_PROVIDER: "fake",
        NODE_ENV: "production",
      }),
    ).toThrowError(
      expect.objectContaining({ code: "FAKE_DELIVERY_PROVIDER_FORBIDDEN" }),
    );
    expect(() =>
      createDeliveryProvider({ FAKE_DELIVERY_SCENARIO: "always_success" }),
    ).toThrowError(
      expect.objectContaining({ code: "FAKE_DELIVERY_SCENARIO_INVALID" }),
    );
  });
});
