import { NextResponse } from "next/server";
import { AppError } from "@/lib/errors/app-error";
import type { PublicDeliveryQuote } from "@/server/delivery-quotes/create-delivery-quote";
import { jsonError } from "@/server/http/json-response";
import type { PublicRequestGuard } from "@/server/http/public-request-guard";
import { resolveRequestId } from "@/server/http/request-id";

const MAX_BODY_BYTES = 16 * 1_024;

type RouteContext = Readonly<{
  params: Promise<{ storeSlug: string }>;
}>;

type DeliveryQuoteRouteOptions = Readonly<{
  guard: PublicRequestGuard;
  create(input: {
    body: unknown;
    storeSlug: string;
  }): Promise<PublicDeliveryQuote>;
}>;

export function createDeliveryQuotePostHandler(
  resolveOptions: () => DeliveryQuoteRouteOptions,
): (request: Request, context: RouteContext) => Promise<NextResponse> {
  return async (request, context) => {
    const requestId = resolveRequestId(request.headers);

    try {
      const { storeSlug } = await context.params;
      const options = resolveOptions();
      await options.guard.enforce({
        request,
        scope: "delivery_quote",
      });
      const body = await readJsonBody(request);
      const quote = await options.create({ body, storeSlug });

      return NextResponse.json(
        { data: quote },
        {
          status: 201,
          headers: { "cache-control": "no-store", "x-request-id": requestId },
        },
      );
    } catch (error) {
      return jsonError(error, requestId);
    }
  };
}

async function readJsonBody(request: Request): Promise<unknown> {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAX_BODY_BYTES) throw bodyTooLarge();

  const body = await request.text();
  if (new TextEncoder().encode(body).byteLength > MAX_BODY_BYTES) {
    throw bodyTooLarge();
  }

  try {
    return JSON.parse(body);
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
