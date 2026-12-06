import { type NextRequest, NextResponse } from "next/server";
import type { CustomerOrderStatus } from "@/server/order-status/order-status-repository";
import { jsonError } from "@/server/http/json-response";
import type { PublicRequestGuard } from "@/server/http/public-request-guard";
import { resolveRequestId } from "@/server/http/request-id";
import { orderAccessCookieName } from "@/server/order-status/get-order-status";

type RouteContext = Readonly<{
  params: Promise<{ publicReference: string }>;
}>;

type OrderStatusRouteOptions = Readonly<{
  guard: PublicRequestGuard;
  getStatus(input: {
    accessToken: string | null;
    publicReference: string;
  }): Promise<CustomerOrderStatus>;
}>;

export function createOrderStatusGetHandler(
  resolveOptions: () => OrderStatusRouteOptions,
): (request: NextRequest, context: RouteContext) => Promise<NextResponse> {
  return async (request, context) => {
    const requestId = resolveRequestId(request.headers);

    try {
      const { publicReference } = await context.params;
      const options = resolveOptions();
      await options.guard.enforce({
        request,
        scope: "order_status",
      });
      const cookieName = orderAccessCookieName(publicReference);
      const accessToken =
        cookieName === null
          ? null
          : (request.cookies.get(cookieName)?.value ?? null);
      const status = await options.getStatus({
        accessToken,
        publicReference,
      });

      return NextResponse.json(
        { data: status },
        {
          headers: { "cache-control": "no-store", "x-request-id": requestId },
        },
      );
    } catch (error) {
      return jsonError(error, requestId);
    }
  };
}
