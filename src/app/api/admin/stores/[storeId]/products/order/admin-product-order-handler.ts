import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";
import type { AdminProductRepository } from "@/server/admin-products/admin-product-repository";
import {
  requireStoreMembership,
  type StoreMembershipRepository,
} from "@/server/auth/store-authorization";
import {
  assertJsonContentType,
  assertSameOriginRequest,
} from "@/server/http/public-request-guard";
import { jsonError } from "@/server/http/json-response";
import { resolveRequestId } from "@/server/http/request-id";
import {
  hashRequestBody,
  validateIdempotencyKey,
} from "@/server/idempotency/idempotency";

const MAX_BODY_BYTES = 40_000;
const inputSchema = z
  .object({
    productIds: z
      .array(z.uuid())
      .min(1)
      .max(1_000)
      .refine((ids) => new Set(ids).size === ids.length),
  })
  .strict();

type Options = Readonly<{
  appOrigin: string;
  getVerifiedUserId(): Promise<string | null>;
  membershipRepository: StoreMembershipRepository;
  reorder: AdminProductRepository["reorder"];
}>;

export function createAdminProductOrderHandler(
  resolveOptions: () => Options | Promise<Options>,
): (
  request: Request,
  context: { params: Promise<{ storeId: string }> },
) => Promise<NextResponse> {
  return async (request, context) => {
    const requestId = resolveRequestId(request.headers);
    try {
      const options = await resolveOptions();
      assertJsonContentType(request);
      assertSameOriginRequest(request, options.appOrigin);
      const { storeId } = await context.params;
      if (!z.uuid().safeParse(storeId).success) throw storeNotFound();

      const idempotencyKey = validateIdempotencyKey(
        request.headers.get("idempotency-key"),
      );
      const rawBody = await readBody(request);
      const input = inputSchema.safeParse(parseJson(rawBody));
      if (!input.success) throw invalidInput(input.error);

      const membership = await requireStoreMembership({
        repository: options.membershipRepository,
        storeId,
        userId: await options.getVerifiedUserId(),
      });
      const order = await options.reorder({
        actorUserId: membership.userId,
        productIds: input.data.productIds,
        requestHash: hashRequestBody(rawBody),
        requestId: idempotencyKey,
        storeId: membership.storeId,
      });
      return NextResponse.json(
        { data: order },
        { headers: { "cache-control": "no-store", "x-request-id": requestId } },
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
    code: "ADMIN_PRODUCT_ORDER_INPUT_INVALID",
    message: "商品の並び順が正しくありません。",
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

function storeNotFound(): AppError {
  return new AppError({
    code: "STORE_NOT_FOUND",
    message: "店舗が見つかりません。",
    status: 404,
  });
}
