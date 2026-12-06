import { randomUUID, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { AppError } from "@/lib/errors/app-error";
import { jsonError } from "@/server/http/json-response";
import { resolveRequestId } from "@/server/http/request-id";
import type { OrderConfirmationBatchResult } from "@/server/order-confirmation/process-order-confirmation-outbox";

type WorkerRouteOptions = Readonly<{
  resolveCronSecret(): string;
  run(input: { workerId: string }): Promise<OrderConfirmationBatchResult>;
}>;

export function createOrderConfirmationWorkerGetHandler(
  options: WorkerRouteOptions,
): (request: Request) => Promise<NextResponse> {
  return async (request) => {
    const requestId = resolveRequestId(request.headers);

    try {
      const cronSecret = options.resolveCronSecret();
      if (
        !hasValidBearerToken(request.headers.get("authorization"), cronSecret)
      ) {
        throw new AppError({
          code: "CRON_UNAUTHORIZED",
          message: "Cronリクエストを認証できません。",
          status: 401,
        });
      }
      const result = await options.run({ workerId: `cron:${randomUUID()}` });
      return NextResponse.json(
        { data: result },
        {
          headers: {
            "cache-control": "no-store",
            "x-request-id": requestId,
          },
        },
      );
    } catch (error) {
      return jsonError(error, requestId);
    }
  };
}

export function rejectOrderConfirmationWorkerHead(): NextResponse {
  return new NextResponse(null, {
    status: 405,
    headers: { allow: "GET", "cache-control": "no-store" },
  });
}

function hasValidBearerToken(
  authorization: string | null,
  cronSecret: string,
): boolean {
  const actual = Buffer.from(authorization ?? "", "utf8");
  const expected = Buffer.from(`Bearer ${cronSecret}`, "utf8");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
