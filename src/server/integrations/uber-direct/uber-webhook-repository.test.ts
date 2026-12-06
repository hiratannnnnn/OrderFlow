import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { AppError } from "@/lib/errors/app-error";
import type { Database } from "@/lib/supabase/database.types";
import type { VerifiedUberWebhookEvent } from "./uber-webhook";
import { SupabaseUberWebhookRepository } from "./uber-webhook-repository";

const event = {
  eventId: "86000000-0000-4000-8000-000000000001",
  eventType: "dapi.status_changed",
  externalId: "85000000-0000-4000-8000-000000000001",
  isReturning: false,
  kind: "delivery_status",
  occurredAt: new Date("2026-09-02T00:00:00.000Z"),
  payloadHash: "h".repeat(43),
  providerDeliveryId: "uber-delivery-1",
  providerStatus: "EN_ROUTE_TO_PICKUP",
} satisfies Extract<VerifiedUberWebhookEvent, { kind: "delivery_status" }>;

describe("SupabaseUberWebhookRepository", () => {
  it("passes only verified normalized fields to the atomic inbox RPC", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: { decision: "received" },
      error: null,
    });
    const repository = new SupabaseUberWebhookRepository({
      rpc,
    } as unknown as SupabaseClient<Database>);

    await expect(
      repository.receive(event, "uber-request-001"),
    ).resolves.toEqual({ decision: "received" });
    expect(rpc).toHaveBeenCalledWith("receive_uber_delivery_event", {
      p_event_id: event.eventId,
      p_event_type: "dapi.status_changed",
      p_external_id: event.externalId,
      p_is_returning: false,
      p_occurred_at: "2026-09-02T00:00:00.000Z",
      p_payload_hash: "h".repeat(43),
      p_provider_delivery_id: "uber-delivery-1",
      p_provider_status: "EN_ROUTE_TO_PICKUP",
      p_request_id: "uber-request-001",
    });
  });

  it("turns an identity mismatch into a retryable server response", async () => {
    const repository = new SupabaseUberWebhookRepository({
      rpc: vi.fn().mockResolvedValue({
        data: { decision: "failed", error_code: "UBER_DELIVERY_MISMATCH" },
        error: null,
      }),
    } as unknown as SupabaseClient<Database>);

    await expect(
      repository.receive(event, "uber-request-001"),
    ).rejects.toMatchObject({
      code: "UBER_WEBHOOK_PROCESSING_FAILED",
      details: {
        error_code: "UBER_DELIVERY_MISMATCH",
        operation: "receive_uber_delivery_event",
      },
      status: 500,
    } satisfies Partial<AppError>);
  });

  it("does not expose database error details", async () => {
    const repository = new SupabaseUberWebhookRepository({
      rpc: vi.fn().mockResolvedValue({
        data: null,
        error: { message: "private-database-detail" },
      }),
    } as unknown as SupabaseClient<Database>);

    await expect(
      repository.receive(event, "uber-request-001"),
    ).rejects.toMatchObject({
      code: "DATABASE_OPERATION_FAILED",
      message: expect.not.stringContaining("private-database-detail"),
      status: 500,
    } satisfies Partial<AppError>);
  });

  it("rejects malformed database decisions", async () => {
    const repository = new SupabaseUberWebhookRepository({
      rpc: vi.fn().mockResolvedValue({
        data: { decision: "processed" },
        error: null,
      }),
    } as unknown as SupabaseClient<Database>);

    await expect(
      repository.receive(event, "uber-request-001"),
    ).rejects.toMatchObject({
      code: "DATABASE_RESPONSE_INVALID",
      status: 500,
    } satisfies Partial<AppError>);
  });
});
