import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";
import {
  requireStoreMembership,
  type StoreMembershipRepository,
} from "@/server/auth/store-authorization";
import { jsonError } from "@/server/http/json-response";
import {
  assertJsonContentType,
  assertSameOriginRequest,
} from "@/server/http/public-request-guard";
import { resolveRequestId } from "@/server/http/request-id";

const idSchema = z.uuid();
const idempotencyKeySchema = z.string().regex(/^[A-Za-z0-9_-]{8,128}$/);
const MAX_BODY_BYTES = 1024;

type RouteContext = Readonly<{
  params: Promise<{ orderId: string; storeId: string }>;
}>;

type AdminConfirmationResendOptions = Readonly<{
  appOrigin: string;
  getVerifiedUserId(): Promise<string | null>;
  membershipRepository: StoreMembershipRepository;
  resend(input: {
    actorUserId: string;
    orderId: string;
    requestId: string;
    storeId: string;
  }): Promise<{ created: boolean }>;
}>;

export function createAdminConfirmationResendPostHandler(
  resolveOptions: () =>
    | AdminConfirmationResendOptions
    | Promise<AdminConfirmationResendOptions>,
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
      await assertEmptyJsonObject(request);

      const userId = await options.getVerifiedUserId();
      const membership = await requireStoreMembership({
        repository: options.membershipRepository,
        storeId,
        userId,
      });
      const result = await options.resend({
        actorUserId: membership.userId,
        orderId,
        requestId: idempotencyKey.data,
        storeId: membership.storeId,
      });
      return NextResponse.json(
        { data: { created: result.created } },
        {
          status: 202,
          headers: { "cache-control": "no-store", "x-request-id": requestId },
        },
      );
    } catch (error) {
      return jsonError(error, requestId);
    }
  };
}

async function assertEmptyJsonObject(request: Request): Promise<void> {
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null && Number(contentLength) > MAX_BODY_BYTES) {
    throw bodyTooLarge();
  }

  try {
    const text = await request.text();
    if (new TextEncoder().encode(text).byteLength > MAX_BODY_BYTES) {
      throw bodyTooLarge();
    }
    const value: unknown = JSON.parse(text);
    if (
      typeof value !== "object" ||
      value === null ||
      Array.isArray(value) ||
      Object.keys(value).length !== 0
    ) {
      throw invalidRequest();
    }
  } catch (cause) {
    if (cause instanceof AppError) throw cause;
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
    code: "ADMIN_RESEND_REQUEST_INVALID",
    message: "再送要求が正しくありません。",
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
