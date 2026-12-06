import { NextResponse } from "next/server";
import { jsonError } from "@/server/http/json-response";
import { assertSameOriginRequest } from "@/server/http/public-request-guard";
import { resolveRequestId } from "@/server/http/request-id";

type AdminLogoutOptions = Readonly<{
  appOrigin: string;
  signOut(): Promise<void>;
}>;

export function createAdminLogoutPostHandler(
  resolveOptions: () => AdminLogoutOptions,
): (request: Request) => Promise<NextResponse> {
  return async (request) => {
    const requestId = resolveRequestId(request.headers);
    try {
      const options = resolveOptions();
      assertSameOriginRequest(request, options.appOrigin);
      await options.signOut();
      return new NextResponse(null, {
        status: 204,
        headers: { "cache-control": "no-store", "x-request-id": requestId },
      });
    } catch (error) {
      return jsonError(error, requestId);
    }
  };
}
