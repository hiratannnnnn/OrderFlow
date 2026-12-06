import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";
import { jsonError } from "@/server/http/json-response";
import type { PublicRequestGuard } from "@/server/http/public-request-guard";
import { resolveRequestId } from "@/server/http/request-id";

const MAX_BODY_BYTES = 2 * 1_024;
const requestSchema = z.object({ email: z.email().max(320) }).strict();

type AdminOtpRouteOptions = Readonly<{
  guard: PublicRequestGuard;
  send(email: string): Promise<void>;
}>;

export function createAdminOtpPostHandler(
  resolveOptions: () => AdminOtpRouteOptions,
): (request: Request) => Promise<NextResponse> {
  return async (request) => {
    const requestId = resolveRequestId(request.headers);
    try {
      const options = resolveOptions();
      await options.guard.enforce({ request, scope: "admin_auth" });
      const body = requestSchema.safeParse(await readJsonBody(request));
      if (!body.success) throw invalidRequest();
      await options.send(body.data.email);
      return NextResponse.json(
        { data: { accepted: true } },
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

async function readJsonBody(request: Request): Promise<unknown> {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAX_BODY_BYTES) throw bodyTooLarge();
  const rawBody = await request.text();
  if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
    throw bodyTooLarge();
  }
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

function invalidRequest(): AppError {
  return new AppError({
    code: "ADMIN_AUTH_REQUEST_INVALID",
    message: "ログイン要求が正しくありません。",
    status: 400,
  });
}

function bodyTooLarge(): AppError {
  return new AppError({
    code: "REQUEST_BODY_TOO_LARGE",
    message: "リクエストのデータ量が大きすぎます。",
    status: 413,
  });
}
