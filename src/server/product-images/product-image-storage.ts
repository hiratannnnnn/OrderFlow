import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors/app-error";
import { PRODUCT_IMAGE_BUCKET } from "./product-image";

export type StoredProductImage = Readonly<{
  body: ArrayBuffer;
  contentType: string;
}>;

export interface ProductImageStorage {
  download(path: string): Promise<StoredProductImage>;
  remove(path: string): Promise<void>;
  upload(input: {
    body: Uint8Array;
    contentType: string;
    path: string;
  }): Promise<void>;
}

export class SupabaseProductImageStorage implements ProductImageStorage {
  constructor(private readonly client: SupabaseClient) {}

  async download(path: string): Promise<StoredProductImage> {
    const { data, error } = await this.client.storage
      .from(PRODUCT_IMAGE_BUCKET)
      .download(path);
    if (error !== null || data === null) {
      throw storageError(error, "download", 404);
    }
    return { body: await data.arrayBuffer(), contentType: data.type };
  }

  async remove(path: string): Promise<void> {
    const { error } = await this.client.storage
      .from(PRODUCT_IMAGE_BUCKET)
      .remove([path]);
    if (error !== null) throw storageError(error, "remove", 500);
  }

  async upload(input: {
    body: Uint8Array;
    contentType: string;
    path: string;
  }): Promise<void> {
    const { error } = await this.client.storage
      .from(PRODUCT_IMAGE_BUCKET)
      .upload(input.path, input.body, {
        cacheControl: "31536000",
        contentType: input.contentType,
        upsert: false,
      });
    if (error !== null) throw storageError(error, "upload", 500);
  }
}

function storageError(
  cause: unknown,
  operation: "download" | "remove" | "upload",
  status: number,
): AppError {
  return new AppError({
    cause,
    code:
      operation === "download"
        ? "PRODUCT_IMAGE_NOT_FOUND"
        : "PRODUCT_IMAGE_STORAGE_FAILED",
    details: { operation },
    message:
      operation === "download"
        ? "商品画像が見つかりません。"
        : "商品画像を保存できませんでした。",
    status,
  });
}
