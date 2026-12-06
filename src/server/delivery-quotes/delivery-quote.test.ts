import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { AppError } from "@/lib/errors/app-error";
import type { Database } from "@/lib/supabase/database.types";
import { FakeDeliveryQuoteProvider } from "@/server/integrations/fake-delivery/fake-delivery-quote-provider";
import { createDeliveryQuote } from "./create-delivery-quote";
import {
  fingerprintDeliveryAddress,
  normalizeDeliveryAddress,
} from "./delivery-address";
import type { DeliveryQuoteProvider } from "./delivery-quote-provider";
import type { DeliveryQuoteRepository } from "./delivery-quote-repository";
import { SupabaseDeliveryQuoteRepository } from "./supabase-delivery-quote-repository";

const now = new Date("2026-08-26T00:00:00.000Z");
const deliveryAddress = {
  city: "藤井寺市",
  countryCode: "JP" as const,
  latitude: 34.57,
  longitude: 135.6,
  postalCode: "583-0000",
  state: "大阪府",
  streetAddress: ["まぼろし町2-2"],
};
const pickupAddress = {
  ...deliveryAddress,
  longitude: 135.59,
  postalCode: "5830000",
  streetAddress: ["架空町1-1"],
};

function dependencies() {
  const repository: DeliveryQuoteRepository = {
    findStoreContext: vi.fn().mockResolvedValue({
      pickupAddress,
      providerStoreId: "store-1",
      storeId: "42000000-0000-0000-0000-000000000001",
    }),
    save: vi.fn().mockResolvedValue("43000000-0000-0000-0000-000000000001"),
  };
  const provider: DeliveryQuoteProvider = {
    createQuote: vi.fn().mockResolvedValue({
      amount: 850,
      currency: "JPY",
      expiresAt: new Date("2026-08-26T00:15:00.000Z"),
      providerQuoteId: "dqt_test",
      quotedAt: now,
    }),
    providerName: "uber_direct",
  };
  return { provider, repository };
}

describe("delivery quote", () => {
  it("normalizes equivalent postal codes to the same opaque fingerprint", () => {
    const normalized = normalizeDeliveryAddress(deliveryAddress);

    expect(normalized.postalCode).toBe("5830000");
    expect(fingerprintDeliveryAddress(deliveryAddress)).toBe(
      fingerprintDeliveryAddress(normalized),
    );
    expect(fingerprintDeliveryAddress(normalized)).toHaveLength(43);
  });

  it("gets a provider quote, saves trusted values, and returns only public fields", async () => {
    const { provider, repository } = dependencies();

    const result = await createDeliveryQuote({
      body: {
        deliveryAddress,
        requestedDeliveryAt: "2026-08-26T12:00:00+09:00",
      },
      now,
      provider,
      repository,
      storeSlug: "test-store",
    });

    expect(provider.createQuote).toHaveBeenCalledWith({
      dropoffAddress: { ...deliveryAddress, postalCode: "5830000" },
      pickupAddress,
      providerStoreId: "store-1",
      requestedDeliveryAt: new Date("2026-08-26T03:00:00.000Z"),
    });
    expect(repository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 850,
        currency: "JPY",
        provider: "uber_direct",
        providerQuoteId: "dqt_test",
      }),
    );
    expect(result).toEqual({
      amount: 850,
      currency: "JPY",
      expiresAt: "2026-08-26T00:15:00.000Z",
      quoteId: "43000000-0000-0000-0000-000000000001",
      requestedDeliveryAt: "2026-08-26T03:00:00.000Z",
    });
    expect(result).not.toHaveProperty("providerQuoteId");
    expect(result).not.toHaveProperty("storeId");
  });

  it("rejects delivery times outside the supported range before external calls", async () => {
    const { provider, repository } = dependencies();

    await expect(
      createDeliveryQuote({
        body: {
          deliveryAddress,
          requestedDeliveryAt: "2026-08-26T00:59:59.000Z",
        },
        now,
        provider,
        repository,
        storeSlug: "test-store",
      }),
    ).rejects.toMatchObject({
      code: "REQUESTED_DELIVERY_TIME_UNAVAILABLE",
      status: 422,
    } satisfies Partial<AppError>);
    expect(repository.findStoreContext).not.toHaveBeenCalled();
    expect(provider.createQuote).not.toHaveBeenCalled();
  });

  it("rejects malformed or non-Japanese addresses", async () => {
    const { provider, repository } = dependencies();

    await expect(
      createDeliveryQuote({
        body: {
          deliveryAddress: { ...deliveryAddress, countryCode: "US" },
          requestedDeliveryAt: "2026-08-26T02:00:00.000Z",
        },
        now,
        provider,
        repository,
        storeSlug: "test-store",
      }),
    ).rejects.toMatchObject({
      code: "DELIVERY_QUOTE_INPUT_INVALID",
      status: 400,
    } satisfies Partial<AppError>);
    expect(provider.createQuote).not.toHaveBeenCalled();
  });

  it("requires an explicit timezone in the requested delivery timestamp", async () => {
    const { provider, repository } = dependencies();

    await expect(
      createDeliveryQuote({
        body: {
          deliveryAddress,
          requestedDeliveryAt: "2026-08-26T12:00:00",
        },
        now,
        provider,
        repository,
        storeSlug: "test-store",
      }),
    ).rejects.toMatchObject({
      code: "DELIVERY_QUOTE_INPUT_INVALID",
      status: 400,
    } satisfies Partial<AppError>);
    expect(provider.createQuote).not.toHaveBeenCalled();
  });

  it("does not persist a provider quote in an unsupported currency", async () => {
    const { provider, repository } = dependencies();
    vi.mocked(provider.createQuote).mockResolvedValue({
      amount: 850,
      currency: "USD",
      expiresAt: new Date("2026-08-26T00:15:00.000Z"),
      providerQuoteId: "dqt_wrong_currency",
      quotedAt: now,
    });

    await expect(
      createDeliveryQuote({
        body: {
          deliveryAddress,
          requestedDeliveryAt: "2026-08-26T03:00:00.000Z",
        },
        now,
        provider,
        repository,
        storeSlug: "test-store",
      }),
    ).rejects.toMatchObject({
      code: "DELIVERY_PROVIDER_RESPONSE_INVALID",
      status: 503,
    } satisfies Partial<AppError>);
    expect(repository.save).not.toHaveBeenCalled();
  });

  it("does not persist an expired quote returned by the local Fake", async () => {
    const { repository } = dependencies();
    const provider = new FakeDeliveryQuoteProvider({
      now: () => now,
      scenario: "expired",
    });

    await expect(
      createDeliveryQuote({
        body: {
          deliveryAddress,
          requestedDeliveryAt: "2026-08-26T03:00:00.000Z",
        },
        now,
        provider,
        repository,
        storeSlug: "test-store",
      }),
    ).rejects.toMatchObject({
      code: "DELIVERY_PROVIDER_RESPONSE_INVALID",
      status: 503,
    } satisfies Partial<AppError>);
    expect(repository.save).not.toHaveBeenCalled();
  });

  it("maps the trusted store context and quote persistence RPCs", async () => {
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({
        data: {
          pickup_address: {
            city: "藤井寺市",
            country: "JP",
            state: "大阪府",
            street_address: ["架空町1-1"],
            zip_code: "5830000",
          },
          pickup_latitude: 34.57,
          pickup_longitude: 135.59,
          provider_store_id: "store-1",
          store_id: "42000000-0000-0000-0000-000000000001",
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: "43000000-0000-0000-0000-000000000001",
        error: null,
      });
    const repository = new SupabaseDeliveryQuoteRepository({
      rpc,
    } as unknown as SupabaseClient<Database>);

    await expect(repository.findStoreContext("test-store")).resolves.toEqual({
      pickupAddress,
      providerStoreId: "store-1",
      storeId: "42000000-0000-0000-0000-000000000001",
    });
    await expect(
      repository.save({
        addressFingerprint: "a".repeat(43),
        amount: 850,
        currency: "JPY",
        expiresAt: new Date("2026-08-26T00:15:00.000Z"),
        provider: "uber_direct",
        providerQuoteId: "dqt_test",
        quotedAt: now,
        requestedDeliveryAt: new Date("2026-08-26T02:00:00.000Z"),
        storeId: "42000000-0000-0000-0000-000000000001",
      }),
    ).resolves.toBe("43000000-0000-0000-0000-000000000001");
    expect(rpc).toHaveBeenLastCalledWith("save_delivery_quote", {
      p_address_fingerprint: "a".repeat(43),
      p_amount: 850,
      p_currency: "JPY",
      p_expires_at: "2026-08-26T00:15:00.000Z",
      p_provider: "uber_direct",
      p_provider_quote_id: "dqt_test",
      p_quoted_at: "2026-08-26T00:00:00.000Z",
      p_requested_delivery_at: "2026-08-26T02:00:00.000Z",
      p_store_id: "42000000-0000-0000-0000-000000000001",
    });
  });

  it("maps missing store configuration without leaking database errors", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { message: "STORE_DELIVERY_NOT_CONFIGURED" },
    });
    const repository = new SupabaseDeliveryQuoteRepository({
      rpc,
    } as unknown as SupabaseClient<Database>);

    await expect(
      repository.findStoreContext("test-store"),
    ).rejects.toMatchObject({
      code: "STORE_DELIVERY_NOT_CONFIGURED",
      status: 503,
    } satisfies Partial<AppError>);
  });
});
