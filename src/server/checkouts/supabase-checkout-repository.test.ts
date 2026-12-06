import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { AppError } from "@/lib/errors/app-error";
import type { Database } from "@/lib/supabase/database.types";
import type { BeginCheckoutInput } from "./checkout-repository";
import { SupabaseCheckoutRepository } from "./supabase-checkout-repository";

const input: BeginCheckoutInput = {
  customerEmail: "customer@example.invalid",
  customerName: "Customer",
  customerPhone: "+819012345678",
  deliveryAddress: {
    city: "藤井寺市",
    countryCode: "JP",
    latitude: 34.57,
    longitude: 135.6,
    postalCode: "5830000",
    state: "大阪府",
    streetAddress: ["まぼろし町2-2"],
  },
  deliveryAddressFingerprint: "a".repeat(43),
  deliveryQuoteId: "43000000-0000-0000-0000-000000000001",
  idempotencyKey: "checkout-request-001",
  items: [
    {
      productId: "44000000-0000-0000-0000-000000000001",
      quantity: 2,
    },
  ],
  orderAccessTokenExpiresAt: new Date("2026-09-02T00:00:00.000Z"),
  orderAccessTokenHash: "t".repeat(43),
  paymentProvider: "fake_payment",
  publicReference: "ord_123456789012345678",
  requestHash: "r".repeat(43),
  requestedDeliveryAt: new Date("2026-08-26T03:00:00.000Z"),
  storeSlug: "test-store",
};
const response = {
  amount: 2_000,
  currency: "JPY",
  decision: "execute",
  order_id: "45000000-0000-0000-0000-000000000001",
  payment_id: "46000000-0000-0000-0000-000000000001",
  provider_checkout_id: null,
  public_reference: "ord_123456789012345678",
  redirect_url: null,
  store_id: "42000000-0000-0000-0000-000000000001",
};

describe("SupabaseCheckoutRepository", () => {
  it("maps claim, completion, and failure RPC contracts", async () => {
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({ data: response, error: null })
      .mockResolvedValueOnce({
        data: {
          ...response,
          provider_checkout_id: "cs_fake_1",
          redirect_url: "https://checkout.example.test/session",
        },
        error: null,
      })
      .mockResolvedValueOnce({ data: null, error: null });
    const repository = new SupabaseCheckoutRepository({
      rpc,
    } as unknown as SupabaseClient<Database>);

    await expect(repository.begin(input)).resolves.toMatchObject({
      decision: "execute",
      orderId: response.order_id,
      paymentId: response.payment_id,
    });
    expect(rpc).toHaveBeenNthCalledWith(
      1,
      "begin_checkout",
      expect.objectContaining({
        p_delivery_address: input.deliveryAddress,
        p_items: [
          {
            product_id: input.items[0]?.productId,
            quantity: 2,
          },
        ],
        p_store_slug: "test-store",
      }),
    );

    await repository.complete({
      idempotencyKey: input.idempotencyKey,
      paymentId: response.payment_id,
      providerCheckoutId: "cs_fake_1",
      redirectUrl: "https://checkout.example.test/session",
      requestHash: input.requestHash,
      storeId: response.store_id,
    });
    await repository.fail({
      errorCode: "PAYMENT_PROVIDER_UNAVAILABLE",
      idempotencyKey: input.idempotencyKey,
      paymentId: response.payment_id,
      requestHash: input.requestHash,
      storeId: response.store_id,
    });
    expect(rpc).toHaveBeenNthCalledWith(
      3,
      "fail_checkout",
      expect.objectContaining({
        p_error_code: "PAYMENT_PROVIDER_UNAVAILABLE",
      }),
    );
  });

  it("maps an idempotency body conflict without leaking database details", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { message: "IDEMPOTENCY_KEY_REUSED" },
    });
    const repository = new SupabaseCheckoutRepository({
      rpc,
    } as unknown as SupabaseClient<Database>);

    await expect(repository.begin(input)).rejects.toMatchObject({
      code: "IDEMPOTENCY_KEY_REUSED",
      status: 409,
    } satisfies Partial<AppError>);
  });
});
