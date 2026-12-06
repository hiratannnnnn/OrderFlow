import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { AppError } from "@/lib/errors/app-error";
import type { Database } from "@/lib/supabase/database.types";
import { SupabaseStoreMembershipRepository } from "./supabase-store-membership-repository";

const userId = "81000000-0000-4000-8000-000000000001";
const storeId = "82000000-0000-4000-8000-000000000001";
const tenantId = "80000000-0000-4000-8000-000000000001";

function clientReturning(response: unknown) {
  const maybeSingle = vi.fn().mockResolvedValue(response);
  const eq = vi.fn();
  eq.mockReturnValue({ eq, maybeSingle });
  const select = vi.fn().mockReturnValue({ eq });
  const from = vi.fn().mockReturnValue({ select });
  return { client: { from } as unknown as SupabaseClient<Database>, eq, from };
}

describe("SupabaseStoreMembershipRepository", () => {
  it("returns only the active membership matching the verified user and store", async () => {
    const { client, eq, from } = clientReturning({
      data: {
        role: "manager",
        store_id: storeId,
        tenant_id: tenantId,
        user_id: userId,
      },
      error: null,
    });

    await expect(
      new SupabaseStoreMembershipRepository(client).findActiveMembership(
        userId,
        storeId,
      ),
    ).resolves.toEqual({ role: "manager", storeId, tenantId, userId });
    expect(from).toHaveBeenCalledWith("admin_memberships");
    expect(eq.mock.calls).toEqual([
      ["user_id", userId],
      ["store_id", storeId],
      ["is_active", true],
    ]);
  });

  it("returns null when RLS exposes no active membership", async () => {
    const { client } = clientReturning({ data: null, error: null });
    await expect(
      new SupabaseStoreMembershipRepository(client).findActiveMembership(
        userId,
        storeId,
      ),
    ).resolves.toBeNull();
  });

  it("sanitizes database failures", async () => {
    const { client } = clientReturning({
      data: null,
      error: { message: "secret database detail" },
    });
    await expect(
      new SupabaseStoreMembershipRepository(client).findActiveMembership(
        userId,
        storeId,
      ),
    ).rejects.toMatchObject({
      code: "DATABASE_OPERATION_FAILED",
      status: 500,
    } satisfies Partial<AppError>);
  });

  it("fails closed when the database returns an unknown role", async () => {
    const { client } = clientReturning({
      data: {
        role: "superuser",
        store_id: storeId,
        tenant_id: tenantId,
        user_id: userId,
      },
      error: null,
    });

    await expect(
      new SupabaseStoreMembershipRepository(client).findActiveMembership(
        userId,
        storeId,
      ),
    ).rejects.toMatchObject({
      code: "DATABASE_OPERATION_FAILED",
      status: 500,
    } satisfies Partial<AppError>);
  });
});
