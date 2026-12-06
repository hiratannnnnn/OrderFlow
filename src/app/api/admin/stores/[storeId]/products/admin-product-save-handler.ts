import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";
import {
  PRODUCT_AVAILABILITY_STATUSES,
  PRODUCT_PUBLICATION_STATUSES,
  type AdminProductRepository,
} from "@/server/admin-products/admin-product-repository";
import {
  requireStoreMembership,
  type StoreMembershipRepository,
} from "@/server/auth/store-authorization";
import {
  assertJsonContentType,
  assertSameOriginRequest,
} from "@/server/http/public-request-guard";
import { resolveRequestId } from "@/server/http/request-id";
import {
  hashRequestBody,
  validateIdempotencyKey,
} from "@/server/idempotency/idempotency";
import { jsonError } from "@/server/http/json-response";

const MAX_BODY_BYTES = 8192;
const idSchema = z.uuid();
const inputSchema = z
  .object({
    amount: z.number().int().min(0).max(100_000_000),
    availabilityStatus: z.enum(PRODUCT_AVAILABILITY_STATUSES),
    contentQuantity: z.number().int().min(1).max(10_000),
    description: z.string().max(5000),
    displayOrder: z.number().int().min(0).max(1_000_000),
    name: z.string().trim().min(1).max(200),
    publicationStatus: z.enum(PRODUCT_PUBLICATION_STATUSES),
    taxRuleId: z.uuid(),
  })
  .strict();

type RouteContext = Readonly<{
  params: Promise<{ productId?: string; storeId: string }>;
}>;

type AdminProductSaveOptions = Readonly<{
  appOrigin: string;
  getVerifiedUserId(): Promise<string | null>;
  membershipRepository: StoreMembershipRepository;
  save: AdminProductRepository["save"];
}>;

export function createAdminProductSaveHandler(
  mode: "create" | "update",
  resolveOptions: () =>
    | AdminProductSaveOptions
    | Promise<AdminProductSaveOptions>,
): (request: Request, context: RouteContext) => Promise<NextResponse> {
  return async (request, context) => {
    const requestId = resolveRequestId(request.headers);
    try {
      const options = await resolveOptions();
      assertJsonContentType(request);
      assertSameOriginRequest(request, options.appOrigin);
      const params = await context.params;
      if (
        !idSchema.safeParse(params.storeId).success ||
        (mode === "update" && !idSchema.safeParse(params.productId).success)
      ) {
        throw resourceNotFound(mode);
      }

      const idempotencyKey = validateIdempotencyKey(
        request.headers.get("idempotency-key"),
      );
      const rawBody = await readBody(request);
      const input = inputSchema.safeParse(parseJson(rawBody));
      if (!input.success) throw invalidInput(input.error);

      const userId = await options.getVerifiedUserId();
      const membership = await requireStoreMembership({
        repository: options.membershipRepository,
        storeId: params.storeId,
        userId,
      });
      const product = await options.save({
        actorUserId: membership.userId,
        ...input.data,
        productId: mode === "create" ? null : (params.productId ?? null),
        requestHash: hashRequestBody(rawBody),
        requestId: idempotencyKey,
        storeId: membership.storeId,
      });
      return NextResponse.json(
        { data: product },
        {
          status: mode === "create" ? 201 : 200,
          headers: { "cache-control": "no-store", "x-request-id": requestId },
        },
      );
    } catch (error) {
      return jsonError(error, requestId);
    }
  };
}

async function readBody(request: Request): Promise<string> {
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null && Number(contentLength) > MAX_BODY_BYTES) {
    throw bodyTooLarge();
  }
  const body = await request.text();
  if (new TextEncoder().encode(body).byteLength > MAX_BODY_BYTES) {
    throw bodyTooLarge();
  }
  return body;
}

function parseJson(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch (cause) {
    throw invalidInput(cause);
  }
}

function invalidInput(cause?: unknown): AppError {
  return new AppError({
    cause,
    code: "ADMIN_PRODUCT_INPUT_INVALID",
    message: "商品情報が正しくありません。",
    status: 400,
  });
}

function bodyTooLarge(): AppError {
  return new AppError({
    code: "REQUEST_BODY_TOO_LARGE",
    message: "リクエスト本文が大きすぎます。",
    status: 413,
  });
}

function resourceNotFound(mode: "create" | "update"): AppError {
  return new AppError({
    code: mode === "create" ? "STORE_NOT_FOUND" : "PRODUCT_NOT_FOUND",
    message:
      mode === "create" ? "店舗が見つかりません。" : "商品が見つかりません。",
    status: 404,
  });
}
