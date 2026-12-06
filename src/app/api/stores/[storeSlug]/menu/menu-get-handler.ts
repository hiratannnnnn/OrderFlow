import { NextResponse } from "next/server";
import { jsonError } from "@/server/http/json-response";
import { resolveRequestId } from "@/server/http/request-id";
import { getPublicMenu } from "@/server/menu/get-public-menu";
import type { PublicMenuRepository } from "@/server/menu/menu-repository";
import { toPublicMenuResponse } from "@/server/menu/public-menu-response";

type RouteContext = Readonly<{
  params: Promise<{ storeSlug: string }>;
}>;

type MenuRouteOptions = Readonly<{
  repository: PublicMenuRepository;
}>;

export function createMenuGetHandler(
  resolveOptions: () => MenuRouteOptions,
): (request: Request, context: RouteContext) => Promise<NextResponse> {
  return async (request, context) => {
    const requestId = resolveRequestId(request.headers);

    try {
      const { storeSlug } = await context.params;
      const menu = await getPublicMenu({
        repository: resolveOptions().repository,
        storeSlug,
      });

      return NextResponse.json(
        { data: toPublicMenuResponse(menu) },
        {
          headers: {
            "cache-control":
              "public, max-age=0, s-maxage=60, stale-while-revalidate=300",
            "x-request-id": requestId,
          },
        },
      );
    } catch (error) {
      return jsonError(error, requestId);
    }
  };
}
