import { describe, expect, it, vi } from "vitest";
import { hashOrderAccessToken } from "@/server/security/order-access-token";
import { establishOrderAccess } from "./establish-order-access";
import type { OrderAccessRepository } from "./order-access-repository";

const publicReference = "ord_123456789012345678";
const accessToken = "a".repeat(43);

describe("establishOrderAccess", () => {
  it("validates the email token hash and returns plaintext only for the cookie", async () => {
    const expiresAt = new Date("2026-09-02T00:00:00.000Z");
    const repository: OrderAccessRepository = {
      validateEmailLink: vi.fn().mockResolvedValue(expiresAt),
    };

    await expect(
      establishOrderAccess({ accessToken, publicReference, repository }),
    ).resolves.toEqual({ accessToken, expiresAt });
    expect(repository.validateEmailLink).toHaveBeenCalledWith({
      publicReference,
      tokenHash: hashOrderAccessToken(accessToken),
    });
  });

  it("rejects malformed credentials before touching the repository", async () => {
    const repository: OrderAccessRepository = {
      validateEmailLink: vi.fn(),
    };

    await expect(
      establishOrderAccess({
        accessToken: "short",
        publicReference,
        repository,
      }),
    ).rejects.toMatchObject({ code: "ORDER_NOT_FOUND", status: 404 });
    expect(repository.validateEmailLink).not.toHaveBeenCalled();
  });
});
