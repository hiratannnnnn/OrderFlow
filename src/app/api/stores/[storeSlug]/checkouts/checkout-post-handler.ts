import { NextResponse } from "next/server";
import { AppError } from "@/lib/errors/app-error";
import type { StartedCheckout } from "@/server/checkouts/start-checkout";
import { jsonError } from "@/server/http/json-response";
import type { PublicRequestGuard } from "@/server/http/public-request-guard";
import { resolveRequestId } from "@/server/http/request-id";

const MAX_BODY_BYTES = 32 * 1_024;

type RouteContext = Readonly<{
  params: Promise<{ storeSlug: string }>;
}>;

type CheckoutRouteOptions = Readonly<{
  appOrigin: string;
  guard: PublicRequestGuard;
  start(input: {
    body: unknown;
    idempotencyKey: string | null;
    rawBody: string;
    storeSlug: string;
  }): Promise<StartedCheckout>;
}>;

export function createCheckoutPostHandler(
  resolveOptions: () => CheckoutRouteOptions,
): (request: Request, context: RouteContext) => Promise<NextResponse> {
  return async (request, context) => {
    const requestId = resolveRequestId(request.headers);

    try {
      const { storeSlug } = await context.params;
      const options = resolveOptions();
      await options.guard.enforce({
        request,
        scope: "checkout",
      });
      const rawBody = await readBody(request);
      const body = parseJson(rawBody);
      const checkout = await options.start({
        body,
        idempotencyKey: request.headers.get("idempotency-key"),
        rawBody,
        storeSlug,
      });

      const response = NextResponse.json(
        {
          data: {
            orderReference: checkout.orderReference,
            redirectUrl: checkout.redirectUrl,
          },
        },
        {
          status: 201,
          headers: { "cache-control": "no-store", "x-request-id": requestId },
        },
      );
      response.cookies.set({
        expires: checkout.accessToken.expiresAt,
        httpOnly: true,
        name: `orderflow_order_${checkout.orderReference}`,
        path: `/api/orders/${checkout.orderReference}`,
        sameSite: "lax",
        secure: new URL(options.appOrigin).protocol === "https:",
        value: checkout.accessToken.token,
      });
      return response;
    } catch (error) {
      return jsonError(error, requestId);
    }
  };
}

async function readBody(request: Request): Promise<string> {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAX_BODY_BYTES) throw bodyTooLarge();
  const body = await request.text();
  if (new TextEncoder().encode(body).byteLength > MAX_BODY_BYTES) {
    throw bodyTooLarge();
  }
  return body;
}

function parseJson(rawBody: string): unknown {
  try {
    return JSON.parse(rawBody);
  } catch (cause) {
    throw new AppError({
      cause,
      code: "REQUEST_BODY_INVALID",
      message: "JSONリクエストが正しくありません。",
      status: 400,
    });
  }
}

function bodyTooLarge(): AppError {
  return new AppError({
    code: "REQUEST_BODY_TOO_LARGE",
    message: "リクエストのデータ量が大きすぎます。",
    status: 413,
  });
}
