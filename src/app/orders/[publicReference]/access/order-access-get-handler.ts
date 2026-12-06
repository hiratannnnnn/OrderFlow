import { type NextRequest, NextResponse } from "next/server";
import { AppError } from "@/lib/errors/app-error";
import { jsonError } from "@/server/http/json-response";
import type { PublicRequestGuard } from "@/server/http/public-request-guard";
import { resolveRequestId } from "@/server/http/request-id";
import { orderAccessCookieName } from "@/server/order-status/get-order-status";

type RouteContext = Readonly<{
  params: Promise<{ publicReference: string }>;
}>;

type EstablishedOrderAccess = Readonly<{
  accessToken: string;
  expiresAt: Date;
}>;

type OrderAccessRouteOptions = Readonly<{
  appOrigin: string;
  guard: PublicRequestGuard;
  establish(input: {
    accessToken: string | null;
    publicReference: string;
  }): Promise<EstablishedOrderAccess>;
}>;

export function createOrderAccessGetHandler(
  resolveOptions: () => OrderAccessRouteOptions,
): (request: NextRequest, context: RouteContext) => Promise<NextResponse> {
  return async (request, context) => {
    const requestId = resolveRequestId(request.headers);
    const { publicReference } = await context.params;
    let redirectOrigin = request.nextUrl.origin;

    try {
      const options = resolveOptions();
      redirectOrigin = options.appOrigin;
      await options.guard.enforce({
        request,
        scope: "order_access",
      });
      const established = await options.establish({
        accessToken: request.nextUrl.searchParams.get("token"),
        publicReference,
      });
      const cookieName = orderAccessCookieName(publicReference);
      if (cookieName === null) throw orderAccessDenied();

      const response = NextResponse.redirect(
        new URL(
          `/orders/${encodeURIComponent(publicReference)}`,
          options.appOrigin,
        ),
        303,
      );
      setPrivateRedirectHeaders(response, requestId);
      response.cookies.set({
        expires: established.expiresAt,
        httpOnly: true,
        name: cookieName,
        path: `/api/orders/${publicReference}`,
        sameSite: "lax",
        secure: new URL(options.appOrigin).protocol === "https:",
        value: established.accessToken,
      });
      return response;
    } catch (error) {
      if (error instanceof AppError && error.code === "ORDER_NOT_FOUND") {
        const cleanPath = orderAccessCookieName(publicReference)
          ? `/orders/${encodeURIComponent(publicReference)}?access=invalid`
          : "/orders?access=invalid";
        const response = NextResponse.redirect(
          new URL(cleanPath, redirectOrigin),
          303,
        );
        setPrivateRedirectHeaders(response, requestId);
        return response;
      }

      const response = jsonError(error, requestId);
      response.headers.set("cache-control", "no-store");
      response.headers.set("referrer-policy", "no-referrer");
      return response;
    }
  };
}

function setPrivateRedirectHeaders(
  response: NextResponse,
  requestId: string,
): void {
  response.headers.set("cache-control", "no-store");
  response.headers.set("referrer-policy", "no-referrer");
  response.headers.set("x-request-id", requestId);
}

function orderAccessDenied(): AppError {
  return new AppError({
    code: "ORDER_NOT_FOUND",
    message: "注文が見つかりません。",
    status: 404,
  });
}
