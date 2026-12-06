import { NextResponse } from "next/server";
import { AppError, toPublicError } from "@/lib/errors/app-error";

export function jsonError(error: unknown, requestId: string): NextResponse {
  const { payload, status } = toPublicError(error, requestId);

  const response = NextResponse.json(payload, {
    status,
    headers: { "cache-control": "no-store", "x-request-id": requestId },
  });
  if (error instanceof AppError && error.code === "RATE_LIMIT_EXCEEDED") {
    const retryAfter = error.details?.retry_after_seconds;
    if (Number.isInteger(retryAfter) && Number(retryAfter) > 0) {
      response.headers.set("retry-after", String(retryAfter));
    }
  }
  return response;
}
