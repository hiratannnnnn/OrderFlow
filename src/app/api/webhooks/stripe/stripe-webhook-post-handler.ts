import { NextResponse } from "next/server";
import { AppError } from "@/lib/errors/app-error";
import { jsonError } from "@/server/http/json-response";
import { resolveRequestId } from "@/server/http/request-id";
import type { VerifiedStripeWebhookEvent } from "@/server/integrations/stripe/stripe-webhook";
import type { ProcessedStripeWebhook } from "@/server/integrations/stripe/stripe-webhook-repository";

const MAX_BODY_BYTES = 256 * 1_024;

type StripeWebhookRouteOptions = Readonly<{
  process(
    event: Extract<VerifiedStripeWebhookEvent, { kind: "checkout" }>,
    requestId: string,
  ): Promise<ProcessedStripeWebhook>;
  verify(rawBody: Uint8Array, headers: Headers): VerifiedStripeWebhookEvent;
}>;

export function createStripeWebhookPostHandler(
  resolveOptions: () => StripeWebhookRouteOptions,
): (request: Request) => Promise<NextResponse> {
  return async (request) => {
    const requestId = resolveRequestId(request.headers);
    try {
      assertJsonContentType(request.headers);
      const rawBody = await readRawBody(request);
      const options = resolveOptions();
      const event = options.verify(rawBody, request.headers);
      const decision =
        event.kind === "ignored"
          ? "ignored"
          : (await options.process(event, requestId)).decision;

      return NextResponse.json(
        { decision, received: true },
        {
          headers: { "cache-control": "no-store", "x-request-id": requestId },
        },
      );
    } catch (error) {
      return jsonError(error, requestId);
    }
  };
}

function assertJsonContentType(headers: Headers): void {
  if (
    headers.get("content-type")?.split(";", 1)[0]?.trim() !== "application/json"
  ) {
    throw requestInvalid();
  }
}

async function readRawBody(request: Request): Promise<Uint8Array> {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAX_BODY_BYTES) throw bodyTooLarge();
  const body = new Uint8Array(await request.arrayBuffer());
  if (body.byteLength > MAX_BODY_BYTES) throw bodyTooLarge();
  return body;
}

function requestInvalid(): AppError {
  return new AppError({
    code: "STRIPE_WEBHOOK_REQUEST_INVALID",
    message: "Webhookリクエストが正しくありません。",
    status: 400,
  });
}

function bodyTooLarge(): AppError {
  return new AppError({
    code: "STRIPE_WEBHOOK_BODY_TOO_LARGE",
    message: "Webhookのデータ量が大きすぎます。",
    status: 413,
  });
}
