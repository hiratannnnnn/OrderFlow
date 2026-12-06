import { describe, expect, it, vi } from "vitest";
import type { ProductImageReferenceRepository } from "@/server/product-images/product-image-reference-repository";
import type { ProductImageStorage } from "@/server/product-images/product-image-storage";
import { createAdminProductImageHandler } from "./admin-product-image-handler";

const appOrigin = "https://orders.example.test";
const actorUserId = "c1000000-0000-4000-8000-000000000001";
const storeId = "c3000000-0000-4000-8000-000000000001";
const tenantId = "c2000000-0000-4000-8000-000000000001";
const productId = "c5000000-0000-4000-8000-000000000001";
const oldImagePath = `${storeId}/${productId}/c7000000-0000-4000-8000-000000000001.jpg`;
const membership = {
  role: "owner" as const,
  storeId,
  tenantId,
  userId: actorUserId,
};

function dependencies(overrides?: {
  authenticated?: boolean;
  referenceRepository?: ProductImageReferenceRepository;
  storage?: ProductImageStorage;
}) {
  const storage = overrides?.storage ?? {
    download: vi.fn(),
    remove: vi.fn().mockResolvedValue(undefined),
    upload: vi.fn().mockResolvedValue(undefined),
  };
  const referenceRepository = overrides?.referenceRepository ?? {
    setImage: vi.fn().mockResolvedValue({
      imagePath: "new-path",
      oldImagePath,
    }),
  };
  return {
    appOrigin,
    getVerifiedUserId: vi
      .fn()
      .mockResolvedValue(
        overrides?.authenticated === false ? null : actorUserId,
      ),
    membershipRepository: {
      findActiveMembership: vi.fn().mockResolvedValue(membership),
    },
    referenceRepository,
    storage,
  };
}

function uploadRequest(file?: File, origin = appOrigin): Request {
  const body = new FormData();
  body.set(
    "image",
    file ??
      new File([new Uint8Array([0xff, 0xd8, 0xff, 0x00])], "product.jpg", {
        type: "image/jpeg",
      }),
  );
  return new Request(`${appOrigin}/api/admin/image`, {
    body,
    headers: { origin },
    method: "POST",
  });
}

const context = {
  params: Promise.resolve({ productId, storeId }),
};

describe("admin product image handler", () => {
  it("uploads a validated image, links it to the scoped product, and removes the old object", async () => {
    const options = dependencies();
    const response = await createAdminProductImageHandler(() => options).POST(
      uploadRequest(),
      context,
    );

    expect(response.status).toBe(200);
    expect(options.storage.upload).toHaveBeenCalledWith({
      body: expect.any(Uint8Array),
      contentType: "image/jpeg",
      path: expect.stringMatching(
        new RegExp(`^${storeId}/${productId}/[0-9a-f-]{36}\\.jpg$`),
      ),
    });
    expect(options.referenceRepository.setImage).toHaveBeenCalledWith({
      actorUserId,
      imagePath: expect.stringMatching(new RegExp(`^${storeId}/${productId}/`)),
      productId,
      requestId: expect.any(String),
      storeId,
    });
    expect(options.storage.remove).toHaveBeenCalledWith(oldImagePath);
    expect(await response.json()).toEqual({
      data: {
        imagePath: expect.stringMatching(/^\/api\/product-images\//),
      },
    });
  });

  it("rejects forged image bytes without touching Storage or the database", async () => {
    const options = dependencies();
    const response = await createAdminProductImageHandler(() => options).POST(
      uploadRequest(
        new File(["<svg></svg>"], "fake.png", { type: "image/png" }),
      ),
      context,
    );

    expect(response.status).toBe(400);
    expect(options.storage.upload).not.toHaveBeenCalled();
    expect(options.referenceRepository.setImage).not.toHaveBeenCalled();
  });

  it("rejects cross-origin and unauthenticated uploads before Storage access", async () => {
    const crossOrigin = dependencies();
    const crossOriginResponse = await createAdminProductImageHandler(
      () => crossOrigin,
    ).POST(uploadRequest(undefined, "https://attacker.example"), context);
    expect(crossOriginResponse.status).toBe(403);
    expect(crossOrigin.getVerifiedUserId).not.toHaveBeenCalled();
    expect(crossOrigin.storage.upload).not.toHaveBeenCalled();

    const unauthenticated = dependencies({ authenticated: false });
    const unauthenticatedResponse = await createAdminProductImageHandler(
      () => unauthenticated,
    ).POST(uploadRequest(), context);
    expect(unauthenticatedResponse.status).toBe(401);
    expect(unauthenticated.storage.upload).not.toHaveBeenCalled();
  });

  it("removes a newly uploaded object when linking the database reference fails", async () => {
    const referenceRepository = {
      setImage: vi.fn().mockRejectedValue(new Error("database unavailable")),
    };
    const options = dependencies({ referenceRepository });
    const response = await createAdminProductImageHandler(() => options).POST(
      uploadRequest(),
      context,
    );

    expect(response.status).toBe(500);
    const uploadedPath = vi.mocked(options.storage.upload).mock.calls[0]?.[0]
      .path;
    expect(options.storage.remove).toHaveBeenCalledWith(uploadedPath);
  });

  it("unlinks and removes the current object on DELETE", async () => {
    const options = dependencies();
    const response = await createAdminProductImageHandler(() => options).DELETE(
      new Request(`${appOrigin}/api/admin/image`, {
        headers: { origin: appOrigin },
        method: "DELETE",
      }),
      context,
    );

    expect(response.status).toBe(200);
    expect(options.referenceRepository.setImage).toHaveBeenCalledWith(
      expect.objectContaining({ imagePath: null, productId, storeId }),
    );
    expect(options.storage.remove).toHaveBeenCalledWith(oldImagePath);
  });

  it("keeps the successful reference update when best-effort old object cleanup fails", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const options = dependencies({
      storage: {
        download: vi.fn(),
        remove: vi.fn().mockRejectedValue(new Error("cleanup unavailable")),
        upload: vi.fn().mockResolvedValue(undefined),
      },
    });
    const response = await createAdminProductImageHandler(() => options).POST(
      uploadRequest(),
      context,
    );

    expect(response.status).toBe(200);
    expect(consoleError).toHaveBeenCalledWith(
      "Failed to remove a replaced product image",
      expect.objectContaining({ requestId: expect.any(String) }),
    );
    consoleError.mockRestore();
  });
});
