import { describe, expect, it, vi } from "vitest";
import { createProductImageGetHandler } from "./product-image-get-handler";

const imagePath = [
  "c3000000-0000-4000-8000-000000000001",
  "c5000000-0000-4000-8000-000000000001",
  "c7000000-0000-4000-8000-000000000001.webp",
];

function request() {
  return new Request(
    `https://orders.example.test/api/product-images/${imagePath.join("/")}`,
    {
      headers: { "x-request-id": "image-request-001" },
    },
  );
}

describe("public product image route", () => {
  it("serves only a matching inert image type with immutable headers", async () => {
    const body = new Uint8Array([0x52, 0x49, 0x46, 0x46]).buffer;
    const download = vi.fn().mockResolvedValue({
      body,
      contentType: "image/webp",
    });
    const response = await createProductImageGetHandler(() => ({ download }))(
      request(),
      { params: Promise.resolve({ imagePath }) },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/webp");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("cache-control")).toBe(
      "public, max-age=31536000, immutable",
    );
    expect(response.headers.get("x-request-id")).toBe("image-request-001");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(
      new Uint8Array(body),
    );
  });

  it("rejects malformed UUID-shaped paths before touching private Storage", async () => {
    const download = vi.fn();
    const malformed = [
      "-".repeat(36),
      "-".repeat(36),
      `${"-".repeat(36)}.webp`,
    ];
    const response = await createProductImageGetHandler(() => ({ download }))(
      request(),
      { params: Promise.resolve({ imagePath: malformed }) },
    );

    expect(response.status).toBe(404);
    expect(download).not.toHaveBeenCalled();
  });

  it("does not serve active content when Storage metadata contradicts the path", async () => {
    const download = vi.fn().mockResolvedValue({
      body: new TextEncoder().encode("<script>alert(1)</script>").buffer,
      contentType: "text/html",
    });
    const response = await createProductImageGetHandler(() => ({ download }))(
      request(),
      { params: Promise.resolve({ imagePath }) },
    );

    expect(response.status).toBe(404);
    expect(response.headers.get("content-type")).not.toContain("text/html");
  });
});
