import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors/app-error";
import type { Database, Json } from "@/lib/supabase/database.types";

export type SetProductImageInput = Readonly<{
  actorUserId: string;
  imagePath: string | null;
  productId: string;
  requestId: string;
  storeId: string;
}>;

export type ProductImageReference = Readonly<{
  imagePath: string | null;
  oldImagePath: string | null;
}>;

export interface ProductImageReferenceRepository {
  setImage(input: SetProductImageInput): Promise<ProductImageReference>;
}

const resultSchema = z.object({
  image_path: z.string().nullable(),
  old_image_path: z.string().nullable(),
  updated_at: z.string(),
});

export class SupabaseProductImageReferenceRepository
  implements ProductImageReferenceRepository
{
  constructor(private readonly client: SupabaseClient<Database>) {}

  async setImage(input: SetProductImageInput): Promise<ProductImageReference> {
    const { data, error } = await this.client.rpc("set_admin_product_image", {
      p_actor_user_id: input.actorUserId,
      // The RPC accepts null to remove an image, but generated function
      // argument types do not retain SQL parameter nullability.
      p_image_path: input.imagePath as string,
      p_product_id: input.productId,
      p_request_id: input.requestId,
      p_store_id: input.storeId,
    });
    if (error !== null) throw mapReferenceError(error);

    const parsed = resultSchema.safeParse(data as Json);
    if (!parsed.success) {
      throw new AppError({
        cause: parsed.error,
        code: "DATABASE_RESPONSE_INVALID",
        details: { operation: "set_admin_product_image" },
        message: "商品画像の保存結果が正しくありません。",
        status: 500,
      });
    }
    return {
      imagePath: parsed.data.image_path,
      oldImagePath: parsed.data.old_image_path,
    };
  }
}

function mapReferenceError(error: { message: string }): AppError {
  if (
    error.message === "STORE_ACCESS_DENIED" ||
    error.message === "ADMIN_ACTOR_FORBIDDEN"
  ) {
    return new AppError({
      cause: error,
      code: error.message,
      message: "この店舗を操作する権限がありません。",
      status: 403,
    });
  }
  if (error.message === "PRODUCT_NOT_FOUND") {
    return new AppError({
      cause: error,
      code: error.message,
      message: "商品が見つかりません。",
      status: 404,
    });
  }
  if (error.message === "ADMIN_PRODUCT_IMAGE_INPUT_INVALID") {
    return new AppError({
      cause: error,
      code: error.message,
      message: "商品画像の保存先が正しくありません。",
      status: 400,
    });
  }
  return new AppError({
    cause: error,
    code: "DATABASE_OPERATION_FAILED",
    details: { operation: "set_admin_product_image" },
    message: "商品画像の参照を保存できませんでした。",
    status: 500,
  });
}
