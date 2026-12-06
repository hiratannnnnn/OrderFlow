import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { Database } from "@/lib/supabase/database.types";
import { SupabaseOrderConfirmationAccessRepository } from "./supabase-order-confirmation-access-repository";

const accessGrantId = "27000000-0000-4000-8000-000000000001";

describe("SupabaseOrderConfirmationAccessRepository", () => {
  it("maps issue and activation RPC contracts", async () => {
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({
        data: {
          access_grant_id: accessGrantId,
          customer_email: "customer@example.invalid",
          expires_at: "2026-09-02T00:00:00+00:00",
          public_reference: "ord_123456789012345678",
        },
        error: null,
      })
      .mockResolvedValueOnce({ data: true, error: null });
    const repository = new SupabaseOrderConfirmationAccessRepository({
      rpc,
    } as unknown as SupabaseClient<Database>);

    await expect(
      repository.issue({
        accessGrantId,
        orderId: "24000000-0000-4000-8000-000000000001",
        tokenHash: "h".repeat(43),
      }),
    ).resolves.toEqual({
      accessGrantId,
      customerEmail: "customer@example.invalid",
      expiresAt: new Date("2026-09-02T00:00:00.000Z"),
      publicReference: "ord_123456789012345678",
    });
    await expect(
      repository.activate({ accessGrantId }),
    ).resolves.toBeUndefined();
    expect(rpc).toHaveBeenNthCalledWith(1, "issue_order_email_access_grant", {
      p_access_grant_id: accessGrantId,
      p_order_id: "24000000-0000-4000-8000-000000000001",
      p_token_hash: "h".repeat(43),
    });
    expect(rpc).toHaveBeenNthCalledWith(
      2,
      "activate_order_email_access_grant",
      { p_access_grant_id: accessGrantId },
    );
  });

  it("rejects malformed database responses", async () => {
    const repository = new SupabaseOrderConfirmationAccessRepository({
      rpc: vi
        .fn()
        .mockResolvedValue({ data: { unexpected: true }, error: null }),
    } as unknown as SupabaseClient<Database>);

    await expect(
      repository.issue({
        accessGrantId,
        orderId: "24000000-0000-4000-8000-000000000001",
        tokenHash: "h".repeat(43),
      }),
    ).rejects.toMatchObject({ code: "DATABASE_RESPONSE_INVALID" });
  });

  it("maps permanent access grant conflicts", async () => {
    const repository = new SupabaseOrderConfirmationAccessRepository({
      rpc: vi.fn().mockResolvedValue({
        data: null,
        error: { message: "ACCESS_GRANT_CONFLICT" },
      }),
    } as unknown as SupabaseClient<Database>);

    await expect(
      repository.issue({
        accessGrantId,
        orderId: "24000000-0000-4000-8000-000000000001",
        tokenHash: "h".repeat(43),
      }),
    ).rejects.toMatchObject({ code: "ACCESS_GRANT_CONFLICT", status: 409 });
  });
});
