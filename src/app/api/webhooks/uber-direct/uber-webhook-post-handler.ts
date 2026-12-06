import { NextResponse } from "next/server";
import { AppError } from "@/lib/errors/app-error";
import { jsonError } from "@/server/http/json-response";
import { resolveRequestId } from "@/server/http/request-id";
import type { VerifiedUberWebhookEvent } from "@/server/integrations/uber-direct/uber-webhook";
import type { ReceivedUberWebhook } from "@/server/integrations/uber-direct/uber-webhook-repository";

const MAX_BODY_BYTES = 256 * 1_024;

type UberWebhookRouteOptions = Readonly<{
  receive(
    event: Extract<VerifiedUberWebhookEvent, { kind: "delivery_status" }>,
    requestId: string,
  ): Promise<ReceivedUberWebhook>;
  verify(rawBody: Uint8Array, headers: Headers): VerifiedUberWebhookEvent;
}>;

export function createUberWebhookPostHandler(
  resolveOptions: () => UberWebhookRouteOptions,
): (request: Request) => Promise<NextResponse> {
  return async (request) => {
    const requestId = resolveRequestId(request.headers);
    try {
      assertJsonContentType(request.headers);
      const rawBody = await readRawBody(request);
      const options = resolveOptions();
      const event = options.verify(rawBody, request.headers);
      if (event.kind === "delivery_status") {
        await options.receive(event, requestId);
      }

      return new NextResponse(null, {
        status: 200,
        headers: { "cache-control": "no-store", "x-request-id": requestId },
      });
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
    code: "UBER_WEBHOOK_REQUEST_INVALID",
    message: "配送Webhookリクエストが正しくありません。",
    status: 400,
  });
}

function bodyTooLarge(): AppError {
  return new AppError({
    code: "UBER_WEBHOOK_BODY_TOO_LARGE",
    message: "配送Webhookのデータ量が大きすぎます。",
    status: 413,
  });
}
