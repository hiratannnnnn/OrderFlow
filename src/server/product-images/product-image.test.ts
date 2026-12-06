import { describe, expect, it } from "vitest";
import {
  PRODUCT_IMAGE_MAX_BYTES,
  hasExpectedProductImageContentType,
  isProductImageStoragePath,
  productImagePublicPath,
  validateProductImage,
} from "./product-image";

describe("product image validation", () => {
  it.each([
    {
      bytes: [0xff, 0xd8, 0xff, 0x00],
      extension: "jpg",
      name: "product.jpeg",
      type: "image/jpeg",
    },
    {
      bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
      extension: "png",
      name: "product.png",
      type: "image/png",
    },
    {
      bytes: [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50],
      extension: "webp",
      name: "product.webp",
      type: "image/webp",
    },
  ])(
    "accepts a genuine $type file",
    async ({ bytes, extension, name, type }) => {
      await expect(
        validateProductImage(new File([new Uint8Array(bytes)], name, { type })),
      ).resolves.toMatchObject({ contentType: type, extension });
    },
  );

  it("rejects a file whose declared MIME type does not match its bytes", async () => {
    await expect(
      validateProductImage(
        new File([new Uint8Array([0x3c, 0x73, 0x76, 0x67])], "fake.png", {
          type: "image/png",
        }),
      ),
    ).rejects.toMatchObject({ code: "PRODUCT_IMAGE_INVALID", status: 400 });
  });

  it("rejects a valid MIME type paired with a misleading extension", async () => {
    await expect(
      validateProductImage(
        new File([new Uint8Array([0xff, 0xd8, 0xff])], "fake.svg", {
          type: "image/jpeg",
        }),
      ),
    ).rejects.toMatchObject({ code: "PRODUCT_IMAGE_INVALID", status: 400 });
  });

  it("rejects empty and oversized files", async () => {
    await expect(
      validateProductImage(new File([], "empty.png", { type: "image/png" })),
    ).rejects.toMatchObject({ code: "PRODUCT_IMAGE_INVALID" });
    await expect(
      validateProductImage(
        new File([new Uint8Array(PRODUCT_IMAGE_MAX_BYTES + 1)], "large.png", {
          type: "image/png",
        }),
      ),
    ).rejects.toMatchObject({ code: "PRODUCT_IMAGE_TOO_LARGE", status: 413 });
  });
});

describe("product image paths", () => {
  const storagePath =
    "c3000000-0000-4000-8000-000000000001/c5000000-0000-4000-8000-000000000001/c7000000-0000-4000-8000-000000000001.webp";

  it("creates a same-origin public image path", () => {
    expect(productImagePublicPath(storagePath)).toBe(
      `/api/product-images/${storagePath}`,
    );
  });

  it("only accepts the scoped immutable object path shape", () => {
    expect(isProductImageStoragePath(storagePath)).toBe(true);
    expect(isProductImageStoragePath("../secret.webp")).toBe(false);
    expect(isProductImageStoragePath(`${storagePath}/extra`)).toBe(false);
    expect(
      isProductImageStoragePath(
        `${"-".repeat(36)}/${"-".repeat(36)}/${"-".repeat(36)}.webp`,
      ),
    ).toBe(false);
    expect(
      isProductImageStoragePath(storagePath.replace("c3000000", "zzzzzzzz")),
    ).toBe(false);
    expect(
      isProductImageStoragePath(storagePath.replace(".webp", ".svg")),
    ).toBe(false);
  });

  it("requires immutable path extensions to agree with Storage content metadata", () => {
    expect(hasExpectedProductImageContentType(storagePath, "image/webp")).toBe(
      true,
    );
    expect(hasExpectedProductImageContentType(storagePath, "text/html")).toBe(
      false,
    );
    expect(hasExpectedProductImageContentType(storagePath, "image/png")).toBe(
      false,
    );
  });
});
