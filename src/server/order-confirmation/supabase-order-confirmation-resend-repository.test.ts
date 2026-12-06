import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { AppError } from "@/lib/errors/app-error";
import type { Database } from "@/lib/supabase/database.types";
import { SupabaseOrderConfirmationResendRepository } from "./supabase-order-confirmation-resend-repository";

const input = {
  actorUserId: "81000000-0000-4000-8000-000000000001",
  orderId: "85000000-0000-4000-8000-000000000001",
  requestId: "resend-request-001",
  storeId: "82000000-0000-4000-8000-000000000001",
};

describe("SupabaseOrderConfirmationResendRepository", () => {
  it.each([true, false])(
    "maps a created=%s resend response",
    async (created) => {
      const rpc = vi.fn().mockResolvedValue({
        data: {
          access_grant_id: "83000000-0000-4000-8000-000000000001",
          created,
          job_id: "84000000-0000-4000-8000-000000000001",
        },
        error: null,
      });
      const repository = new SupabaseOrderConfirmationResendRepository({
        rpc,
      } as unknown as SupabaseClient<Database>);

      await expect(repository.enqueue(input)).resolves.toEqual({
        accessGrantId: "83000000-0000-4000-8000-000000000001",
        created,
        jobId: "84000000-0000-4000-8000-000000000001",
      });
      expect(rpc).toHaveBeenCalledWith("enqueue_order_confirmation_resend", {
        p_actor_user_id: input.actorUserId,
        p_order_id: input.orderId,
        p_request_id: input.requestId,
        p_store_id: input.storeId,
      });
    },
  );

  it.each([
    ["RESEND_ACTOR_NOT_AUTHORIZED", 403],
    ["ORDER_NOT_FOUND", 404],
    ["ORDER_CONFIRMATION_RESEND_IN_PROGRESS", 409],
    ["ORDER_CONFIRMATION_RESEND_NOT_ALLOWED", 409],
    ["RESEND_REQUEST_REUSED", 409],
    ["STATE_REQUEST_ID_INVALID", 400],
    ["RESEND_REQUEST_INVALID", 400],
  ])("maps %s to status %s", async (code, status) => {
    const repository = new SupabaseOrderConfirmationResendRepository({
      rpc: vi.fn().mockResolvedValue({ data: null, error: { message: code } }),
    } as unknown as SupabaseClient<Database>);

    await expect(repository.enqueue(input)).rejects.toMatchObject({
      code,
      status,
    } satisfies Partial<AppError>);
  });

  it("rejects malformed database responses", async () => {
    const repository = new SupabaseOrderConfirmationResendRepository({
      rpc: vi.fn().mockResolvedValue({
        data: { created: true, job_id: "not-a-uuid" },
        error: null,
      }),
    } as unknown as SupabaseClient<Database>);

    await expect(repository.enqueue(input)).rejects.toMatchObject({
      code: "DATABASE_RESPONSE_INVALID",
      status: 500,
    } satisfies Partial<AppError>);
  });
});
