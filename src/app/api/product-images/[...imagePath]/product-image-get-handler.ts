import { AppError } from "@/lib/errors/app-error";
import { jsonError } from "@/server/http/json-response";
import { resolveRequestId } from "@/server/http/request-id";
import {
  hasExpectedProductImageContentType,
  isProductImageStoragePath,
} from "@/server/product-images/product-image";
import type { ProductImageStorage } from "@/server/product-images/product-image-storage";

type RouteContext = Readonly<{
  params: Promise<{ imagePath: string[] }>;
}>;

export function createProductImageGetHandler(
  resolveStorage: () => Pick<ProductImageStorage, "download">,
): (request: Request, context: RouteContext) => Promise<Response> {
  return async (request, context) => {
    const requestId = resolveRequestId(request.headers);
    try {
      const path = (await context.params).imagePath.join("/");
      if (!isProductImageStoragePath(path)) throw imageNotFound();
      const image = await resolveStorage().download(path);
      if (!hasExpectedProductImageContentType(path, image.contentType)) {
        throw imageNotFound();
      }
      return new Response(image.body, {
        headers: {
          "cache-control": "public, max-age=31536000, immutable",
          "content-type": image.contentType,
          "x-content-type-options": "nosniff",
          "x-request-id": requestId,
        },
      });
    } catch (error) {
      return jsonError(error, requestId);
    }
  };
}

function imageNotFound(): AppError {
  return new AppError({
    code: "PRODUCT_IMAGE_NOT_FOUND",
    message: "商品画像が見つかりません。",
    status: 404,
  });
}
