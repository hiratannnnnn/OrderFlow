import { AppError } from "@/lib/errors/app-error";

export const PRODUCT_IMAGE_BUCKET = "product-images";
export const PRODUCT_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const PRODUCT_IMAGE_ACCEPT = "image/jpeg,image/png,image/webp";

type ProductImageFormat = Readonly<{
  contentType: "image/jpeg" | "image/png" | "image/webp";
  extensions: readonly string[];
  storageExtension: "jpg" | "png" | "webp";
}>;

export type ValidatedProductImage = Readonly<{
  body: Uint8Array;
  contentType: ProductImageFormat["contentType"];
  extension: ProductImageFormat["storageExtension"];
}>;

const formats: readonly ProductImageFormat[] = [
  {
    contentType: "image/jpeg",
    extensions: ["jpg", "jpeg"],
    storageExtension: "jpg",
  },
  { contentType: "image/png", extensions: ["png"], storageExtension: "png" },
  {
    contentType: "image/webp",
    extensions: ["webp"],
    storageExtension: "webp",
  },
];

export async function validateProductImage(
  file: File,
): Promise<ValidatedProductImage> {
  if (file.size === 0) throw invalidImage("空の画像ファイルは使用できません。");
  if (file.size > PRODUCT_IMAGE_MAX_BYTES) {
    throw new AppError({
      code: "PRODUCT_IMAGE_TOO_LARGE",
      message: "商品画像は5MB以下にしてください。",
      status: 413,
    });
  }

  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const format = formats.find(
    (candidate) =>
      candidate.contentType === file.type &&
      candidate.extensions.includes(extension),
  );
  if (!format) {
    throw invalidImage("JPEG、PNG、WebP形式の画像を選択してください。");
  }

  const body = new Uint8Array(await file.arrayBuffer());
  if (!hasExpectedSignature(body, format.contentType)) {
    throw invalidImage("ファイルの内容と画像形式が一致しません。");
  }

  return {
    body,
    contentType: format.contentType,
    extension: format.storageExtension,
  };
}

export function productImagePublicPath(storagePath: string): string {
  return `/api/product-images/${storagePath
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/")}`;
}

export function isProductImageStoragePath(path: string): boolean {
  const uuid = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
  return new RegExp(`^${uuid}/${uuid}/${uuid}\\.(?:jpg|png|webp)$`, "i").test(
    path,
  );
}

export function hasExpectedProductImageContentType(
  path: string,
  contentType: string,
): boolean {
  const expectedByExtension: Readonly<Record<string, string>> = {
    jpg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
  };
  const extension = path.split(".").pop()?.toLowerCase();
  return (
    extension !== undefined && expectedByExtension[extension] === contentType
  );
}

function hasExpectedSignature(
  bytes: Uint8Array,
  contentType: ProductImageFormat["contentType"],
): boolean {
  if (contentType === "image/jpeg") {
    return (
      bytes.length >= 3 &&
      bytes[0] === 0xff &&
      bytes[1] === 0xd8 &&
      bytes[2] === 0xff
    );
  }
  if (contentType === "image/png") {
    return matches(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  }
  return (
    bytes.length >= 12 &&
    matches(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    matches(bytes.subarray(8), [0x57, 0x45, 0x42, 0x50])
  );
}

function matches(bytes: Uint8Array, signature: readonly number[]): boolean {
  return (
    bytes.length >= signature.length &&
    signature.every((value, index) => bytes[index] === value)
  );
}

function invalidImage(message: string): AppError {
  return new AppError({
    code: "PRODUCT_IMAGE_INVALID",
    message,
    status: 400,
  });
}
