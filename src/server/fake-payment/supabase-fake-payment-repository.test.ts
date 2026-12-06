import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { AppError } from "@/lib/errors/app-error";
import type { Database } from "@/lib/supabase/database.types";
import { SupabaseFakePaymentRepository } from "./supabase-fake-payment-repository";

describe("SupabaseFakePaymentRepository", () => {
  it("maps the atomic Fake payment RPC response", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: {
        order_status: "confirmed",
        payment_status: "paid",
        public_reference: "ord_123456789012345678",
      },
      error: null,
    });
    const repository = new SupabaseFakePaymentRepository({
      rpc,
    } as unknown as SupabaseClient<Database>);

    await expect(
      repository.complete({
        providerCheckoutId: `cs_fake_${"a".repeat(32)}`,
        publicReference: "ord_123456789012345678",
        requestId: "request-001",
        tokenHash: "h".repeat(43),
      }),
    ).resolves.toEqual({
      orderStatus: "confirmed",
      paymentStatus: "paid",
      publicReference: "ord_123456789012345678",
    });
    expect(rpc).toHaveBeenCalledWith("complete_fake_payment", {
      p_provider_checkout_id: `cs_fake_${"a".repeat(32)}`,
      p_public_reference: "ord_123456789012345678",
      p_request_id: "request-001",
      p_token_hash: "h".repeat(43),
    });
  });

  it("does not reveal which Fake payment credential mismatched", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { message: "ORDER_ACCESS_DENIED" },
    });
    const repository = new SupabaseFakePaymentRepository({
      rpc,
    } as unknown as SupabaseClient<Database>);

    await expect(
      repository.complete({
        providerCheckoutId: `cs_fake_${"x".repeat(32)}`,
        publicReference: "ord_123456789012345678",
        requestId: "request-001",
        tokenHash: "x".repeat(43),
      }),
    ).rejects.toMatchObject({
      code: "FAKE_PAYMENT_NOT_FOUND",
      status: 404,
    } satisfies Partial<AppError>);
  });
});
