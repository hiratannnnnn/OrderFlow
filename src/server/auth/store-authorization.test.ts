import { describe, expect, it, vi } from "vitest";
import type { AppError } from "@/lib/errors/app-error";
import {
  requireStoreMembership,
  type StoreMembershipRepository,
} from "./store-authorization";

describe("requireStoreMembership", () => {
  it("rejects unauthenticated access before querying", async () => {
    const repository: StoreMembershipRepository = {
      findActiveMembership: vi.fn(),
    };

    await expect(
      requireStoreMembership({ repository, storeId: "store-1", userId: null }),
    ).rejects.toMatchObject({
      code: "AUTHENTICATION_REQUIRED",
      status: 401,
    } satisfies Partial<AppError>);
    expect(repository.findActiveMembership).not.toHaveBeenCalled();
  });

  it("rejects access outside the requested store", async () => {
    const repository: StoreMembershipRepository = {
      findActiveMembership: vi.fn().mockResolvedValue(null),
    };

    await expect(
      requireStoreMembership({
        repository,
        storeId: "store-2",
        userId: "user-1",
      }),
    ).rejects.toMatchObject({
      code: "STORE_ACCESS_DENIED",
      status: 403,
    } satisfies Partial<AppError>);
  });
});
