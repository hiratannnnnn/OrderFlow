import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";
import {
  requireStoreMembership,
  type StoreMembershipRepository,
} from "@/server/auth/store-authorization";
import { assertSameOriginRequest } from "@/server/http/public-request-guard";
import { jsonError } from "@/server/http/json-response";
import { resolveRequestId } from "@/server/http/request-id";
import {
  PRODUCT_IMAGE_MAX_BYTES,
  productImagePublicPath,
  validateProductImage,
} from "@/server/product-images/product-image";
import type {
  ProductImageReference,
  ProductImageReferenceRepository,
} from "@/server/product-images/product-image-reference-repository";
import type { ProductImageStorage } from "@/server/product-images/product-image-storage";

const idSchema = z.uuid();
const MAX_MULTIPART_BYTES = PRODUCT_IMAGE_MAX_BYTES + 64 * 1024;

type RouteContext = Readonly<{
  params: Promise<{ productId: string; storeId: string }>;
}>;

type ProductImageOptions = Readonly<{
  appOrigin: string;
  getVerifiedUserId(): Promise<string | null>;
  membershipRepository: StoreMembershipRepository;
  referenceRepository: ProductImageReferenceRepository;
  storage: ProductImageStorage;
}>;

export function createAdminProductImageHandler(
  resolveOptions: () => ProductImageOptions | Promise<ProductImageOptions>,
): {
  DELETE(request: Request, context: RouteContext): Promise<NextResponse>;
  POST(request: Request, context: RouteContext): Promise<NextResponse>;
} {
  return {
    DELETE: (request, context) =>
      mutateImage("remove", request, context, resolveOptions),
    POST: (request, context) =>
      mutateImage("upload", request, context, resolveOptions),
  };
}

async function mutateImage(
  mode: "remove" | "upload",
  request: Request,
  context: RouteContext,
  resolveOptions: () => ProductImageOptions | Promise<ProductImageOptions>,
): Promise<NextResponse> {
  const requestId = resolveRequestId(request.headers);
  try {
    const options = await resolveOptions();
    assertSameOriginRequest(request, options.appOrigin);
    const { productId, storeId } = await context.params;
    if (
      !idSchema.safeParse(storeId).success ||
      !idSchema.safeParse(productId).success
    ) {
      throw productNotFound();
    }
    if (mode === "upload") assertMultipartRequest(request);

    const userId = await options.getVerifiedUserId();
    const membership = await requireStoreMembership({
      repository: options.membershipRepository,
      storeId,
      userId,
    });

    if (mode === "remove") {
      const reference = await options.referenceRepository.setImage({
        actorUserId: membership.userId,
        imagePath: null,
        productId,
        requestId,
        storeId: membership.storeId,
      });
      await removeOldImage(options.storage, reference.oldImagePath, requestId);
      return imageResponse(null, requestId);
    }

    const image = await readImage(request);
    const storagePath = `${membership.storeId}/${productId}/${randomUUID()}.${image.extension}`;
    await options.storage.upload({
      body: image.body,
      contentType: image.contentType,
      path: storagePath,
    });

    let reference: ProductImageReference;
    try {
      reference = await options.referenceRepository.setImage({
        actorUserId: membership.userId,
        imagePath: storagePath,
        productId,
        requestId,
        storeId: membership.storeId,
      });
    } catch (cause) {
      await removeFailedUpload(options.storage, storagePath, requestId);
      throw cause;
    }
    await removeOldImage(options.storage, reference.oldImagePath, requestId);
    return imageResponse(productImagePublicPath(storagePath), requestId);
  } catch (error) {
    return jsonError(error, requestId);
  }
}

function assertMultipartRequest(request: Request): void {
  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.startsWith("multipart/form-data;")) {
    throw new AppError({
      code: "UNSUPPORTED_MEDIA_TYPE",
      message: "商品画像はフォームデータとして送信してください。",
      status: 415,
    });
  }
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null && Number(contentLength) > MAX_MULTIPART_BYTES) {
    throw new AppError({
      code: "PRODUCT_IMAGE_TOO_LARGE",
      message: "商品画像は5MB以下にしてください。",
      status: 413,
    });
  }
}

async function readImage(request: Request) {
  let data: FormData;
  try {
    data = await request.formData();
  } catch (cause) {
    throw new AppError({
      cause,
      code: "PRODUCT_IMAGE_INVALID",
      message: "商品画像を読み取れませんでした。",
      status: 400,
    });
  }
  const fields = [...data.keys()];
  const value = data.get("image");
  if (
    fields.length !== 1 ||
    fields[0] !== "image" ||
    !(value instanceof File)
  ) {
    throw new AppError({
      code: "PRODUCT_IMAGE_INVALID",
      message: "商品画像を1件選択してください。",
      status: 400,
    });
  }
  return validateProductImage(value);
}

function imageResponse(
  imagePath: string | null,
  requestId: string,
): NextResponse {
  return NextResponse.json(
    { data: { imagePath } },
    { headers: { "cache-control": "no-store", "x-request-id": requestId } },
  );
}

async function removeFailedUpload(
  storage: ProductImageStorage,
  path: string,
  requestId: string,
): Promise<void> {
  try {
    await storage.remove(path);
  } catch (error) {
    console.error("Failed to clean up a product image upload", {
      error,
      requestId,
    });
  }
}

async function removeOldImage(
  storage: ProductImageStorage,
  path: string | null,
  requestId: string,
): Promise<void> {
  if (path === null) return;
  try {
    await storage.remove(path);
  } catch (error) {
    console.error("Failed to remove a replaced product image", {
      error,
      requestId,
    });
  }
}

function productNotFound(): AppError {
  return new AppError({
    code: "PRODUCT_NOT_FOUND",
    message: "商品が見つかりません。",
    status: 404,
  });
}
