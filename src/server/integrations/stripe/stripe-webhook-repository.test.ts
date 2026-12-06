import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { AppError } from "@/lib/errors/app-error";
import type { Database } from "@/lib/supabase/database.types";
import type { VerifiedStripeWebhookEvent } from "./stripe-webhook";
import { SupabaseStripeWebhookRepository } from "./stripe-webhook-repository";

const event = {
  amount: 2_850,
  currency: "JPY",
  eventId: "evt_webhook_1",
  eventType: "checkout.session.completed",
  kind: "checkout",
  occurredAt: new Date("2026-08-28T00:00:00.000Z"),
  orderId: "45000000-0000-4000-8000-000000000001",
  outcome: "paid",
  payloadHash: "h".repeat(43),
  paymentId: "46000000-0000-4000-8000-000000000001",
  paymentStatus: "paid",
  providerCheckoutId: "cs_test_webhook_session_1",
  providerPaymentId: "pi_webhook_payment_1",
} satisfies Extract<VerifiedStripeWebhookEvent, { kind: "checkout" }>;

describe("SupabaseStripeWebhookRepository", () => {
  it("passes only the verified normalized event to the atomic RPC", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: {
        decision: "processed",
        order_status: "confirmed",
        payment_status: "paid",
      },
      error: null,
    });
    const repository = new SupabaseStripeWebhookRepository({
      rpc,
    } as unknown as SupabaseClient<Database>);

    await expect(
      repository.process(event, "request-webhook-001"),
    ).resolves.toEqual({
      decision: "processed",
      orderStatus: "confirmed",
      paymentStatus: "paid",
    });
    expect(rpc).toHaveBeenCalledWith("process_stripe_checkout_event", {
      p_amount: 2_850,
      p_currency: "JPY",
      p_event_id: "evt_webhook_1",
      p_event_type: "checkout.session.completed",
      p_occurred_at: "2026-08-28T00:00:00.000Z",
      p_order_id: event.orderId,
      p_outcome: "paid",
      p_payload_hash: "h".repeat(43),
      p_payment_id: event.paymentId,
      p_payment_status: "paid",
      p_provider_checkout_id: "cs_test_webhook_session_1",
      p_provider_payment_id: "pi_webhook_payment_1",
      p_request_id: "request-webhook-001",
    });
  });

  it("turns a persisted processing failure into a retryable server error", async () => {
    const repository = new SupabaseStripeWebhookRepository({
      rpc: vi.fn().mockResolvedValue({
        data: { decision: "failed", error_code: "STRIPE_PAYMENT_MISMATCH" },
        error: null,
      }),
    } as unknown as SupabaseClient<Database>);

    await expect(
      repository.process(event, "request-webhook-001"),
    ).rejects.toMatchObject({
      code: "STRIPE_WEBHOOK_PROCESSING_FAILED",
      details: {
        error_code: "STRIPE_PAYMENT_MISMATCH",
        operation: "process_stripe_checkout_event",
      },
      status: 500,
    } satisfies Partial<AppError>);
  });

  it("maps a Supabase RPC failure without exposing its message", async () => {
    const repository = new SupabaseStripeWebhookRepository({
      rpc: vi.fn().mockResolvedValue({
        data: null,
        error: { message: "database-private-detail" },
      }),
    } as unknown as SupabaseClient<Database>);

    await expect(
      repository.process(event, "request-webhook-001"),
    ).rejects.toMatchObject({
      code: "DATABASE_OPERATION_FAILED",
      message: expect.not.stringContaining("database-private-detail"),
      status: 500,
    } satisfies Partial<AppError>);
  });

  it("rejects a malformed database response", async () => {
    const repository = new SupabaseStripeWebhookRepository({
      rpc: vi
        .fn()
        .mockResolvedValue({ data: { decision: "processed" }, error: null }),
    } as unknown as SupabaseClient<Database>);

    await expect(
      repository.process(event, "request-webhook-001"),
    ).rejects.toMatchObject({
      code: "DATABASE_RESPONSE_INVALID",
      status: 500,
    } satisfies Partial<AppError>);
  });
});
