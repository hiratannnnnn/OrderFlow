import { type NextRequest, NextResponse } from "next/server";
import { AppError } from "@/lib/errors/app-error";
import type { CompletedFakePayment } from "@/server/fake-payment/fake-payment-repository";
import { jsonError } from "@/server/http/json-response";
import { resolveRequestId } from "@/server/http/request-id";
import { orderAccessCookieName } from "@/server/order-status/get-order-status";

const MAX_BODY_BYTES = 4 * 1_024;

type RouteContext = Readonly<{
  params: Promise<{ publicReference: string }>;
}>;

type FakePaymentRouteOptions = Readonly<{
  appOrigin: string;
  complete(input: {
    accessToken: string | null;
    providerCheckoutId: string;
    publicReference: string;
    requestId: string;
  }): Promise<CompletedFakePayment>;
  enabled: boolean;
}>;

export function createFakePaymentPostHandler(
  resolveOptions: () => FakePaymentRouteOptions,
): (request: NextRequest, context: RouteContext) => Promise<NextResponse> {
  return async (request, context) => {
    const requestId = resolveRequestId(request.headers);

    try {
      const options = resolveOptions();
      if (!options.enabled) throw fakePaymentRouteNotFound();
      if (request.headers.get("origin") !== options.appOrigin) {
        throw new AppError({
          code: "FAKE_PAYMENT_ORIGIN_INVALID",
          message: "テスト決済の送信元が正しくありません。",
          status: 403,
        });
      }

      const { publicReference } = await context.params;
      const cookieName = orderAccessCookieName(publicReference);
      const accessToken =
        cookieName === null
          ? null
          : (request.cookies.get(cookieName)?.value ?? null);
      const providerCheckoutId = await readSessionId(request);
      await options.complete({
        accessToken,
        providerCheckoutId,
        publicReference,
        requestId,
      });

      const response = NextResponse.redirect(
        new URL(
          `/orders/${encodeURIComponent(publicReference)}?payment=complete`,
          options.appOrigin,
        ),
        303,
      );
      response.headers.set("cache-control", "no-store");
      response.headers.set("x-request-id", requestId);
      return response;
    } catch (error) {
      return jsonError(error, requestId);
    }
  };
}

async function readSessionId(request: Request): Promise<string> {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAX_BODY_BYTES) throw requestInvalid();
  if (
    request.headers.get("content-type")?.split(";", 1)[0]?.trim() !==
    "application/x-www-form-urlencoded"
  ) {
    throw requestInvalid();
  }

  const rawBody = await request.text();
  if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
    throw requestInvalid();
  }
  const values = new URLSearchParams(rawBody).getAll("sessionId");
  const sessionId = values[0];
  if (values.length !== 1 || sessionId === undefined) {
    throw requestInvalid();
  }
  return sessionId;
}

function requestInvalid(cause?: unknown): AppError {
  return new AppError({
    cause,
    code: "FAKE_PAYMENT_REQUEST_INVALID",
    message: "テスト決済リクエストが正しくありません。",
    status: 400,
  });
}

function fakePaymentRouteNotFound(): AppError {
  return new AppError({
    code: "FAKE_PAYMENT_NOT_FOUND",
    message: "テスト決済が見つかりません。",
    status: 404,
  });
}
