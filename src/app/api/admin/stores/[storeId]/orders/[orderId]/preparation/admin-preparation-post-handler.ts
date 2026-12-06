import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";
import {
  requireStoreMembership,
  type StoreMembershipRepository,
} from "@/server/auth/store-authorization";
import type { PreparationStatus } from "@/server/domain/order-state";
import { jsonError } from "@/server/http/json-response";
import {
  assertJsonContentType,
  assertSameOriginRequest,
} from "@/server/http/public-request-guard";
import { resolveRequestId } from "@/server/http/request-id";

const MAX_BODY_BYTES = 1024;
const idSchema = z.uuid();
const idempotencyKeySchema = z.string().regex(/^[A-Za-z0-9_-]{8,128}$/);
const requestSchema = z
  .object({ targetStatus: z.enum(["preparing", "ready"]) })
  .strict();

type RouteContext = Readonly<{
  params: Promise<{ orderId: string; storeId: string }>;
}>;

type AdminPreparationOptions = Readonly<{
  appOrigin: string;
  getVerifiedUserId(): Promise<string | null>;
  membershipRepository: StoreMembershipRepository;
  transition(input: {
    actorUserId: string;
    orderId: string;
    requestId: string;
    storeId: string;
    targetStatus: "preparing" | "ready";
  }): Promise<PreparationStatus>;
}>;

export function createAdminPreparationPostHandler(
  resolveOptions: () =>
    | AdminPreparationOptions
    | Promise<AdminPreparationOptions>,
): (request: Request, context: RouteContext) => Promise<NextResponse> {
  return async (request, context) => {
    const requestId = resolveRequestId(request.headers);
    try {
      const options = await resolveOptions();
      assertJsonContentType(request);
      assertSameOriginRequest(request, options.appOrigin);
      const { orderId, storeId } = await context.params;
      if (
        !idSchema.safeParse(orderId).success ||
        !idSchema.safeParse(storeId).success
      ) {
        throw resourceNotFound();
      }
      const idempotencyKey = idempotencyKeySchema.safeParse(
        request.headers.get("idempotency-key"),
      );
      if (!idempotencyKey.success) throw invalidRequest();
      const input = requestSchema.safeParse(await readJsonBody(request));
      if (!input.success) throw invalidRequest();

      const userId = await options.getVerifiedUserId();
      const membership = await requireStoreMembership({
        repository: options.membershipRepository,
        storeId,
        userId,
      });
      const preparationStatus = await options.transition({
        actorUserId: membership.userId,
        orderId,
        requestId: idempotencyKey.data,
        storeId: membership.storeId,
        targetStatus: input.data.targetStatus,
      });
      return NextResponse.json(
        { data: { preparationStatus } },
        {
          status: 200,
          headers: { "cache-control": "no-store", "x-request-id": requestId },
        },
      );
    } catch (error) {
      return jsonError(error, requestId);
    }
  };
}

async function readJsonBody(request: Request): Promise<unknown> {
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null && Number(contentLength) > MAX_BODY_BYTES) {
    throw bodyTooLarge();
  }
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > MAX_BODY_BYTES) {
    throw bodyTooLarge();
  }
  try {
    return JSON.parse(text);
  } catch (cause) {
    throw invalidRequest(cause);
  }
}

function bodyTooLarge(): AppError {
  return new AppError({
    code: "REQUEST_BODY_TOO_LARGE",
    message: "リクエスト本文が大きすぎます。",
    status: 413,
  });
}

function invalidRequest(cause?: unknown): AppError {
  return new AppError({
    cause,
    code: "ADMIN_PREPARATION_REQUEST_INVALID",
    message: "準備状態の更新要求が正しくありません。",
    status: 400,
  });
}

function resourceNotFound(): AppError {
  return new AppError({
    code: "ORDER_NOT_FOUND",
    message: "注文が見つかりません。",
    status: 404,
  });
}
