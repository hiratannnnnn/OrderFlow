import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";
import type { AdminProductRepository } from "@/server/admin-products/admin-product-repository";
import {
  requireStoreMembership,
  type StoreMembershipRepository,
} from "@/server/auth/store-authorization";
import { jsonError } from "@/server/http/json-response";
import { resolveRequestId } from "@/server/http/request-id";

const idSchema = z.uuid();

type RouteContext = Readonly<{
  params: Promise<{ storeId: string }>;
}>;

type AdminProductsOptions = Readonly<{
  getVerifiedUserId(): Promise<string | null>;
  list: AdminProductRepository["list"];
  membershipRepository: StoreMembershipRepository;
}>;

export function createAdminProductsGetHandler(
  resolveOptions: () => AdminProductsOptions | Promise<AdminProductsOptions>,
): (request: Request, context: RouteContext) => Promise<NextResponse> {
  return async (request, context) => {
    const requestId = resolveRequestId(request.headers);
    try {
      const { storeId } = await context.params;
      if (!idSchema.safeParse(storeId).success) throw storeNotFound();
      if (new URL(request.url).search.length > 0) throw invalidQuery();

      const options = await resolveOptions();
      const userId = await options.getVerifiedUserId();
      const membership = await requireStoreMembership({
        repository: options.membershipRepository,
        storeId,
        userId,
      });
      const catalog = await options.list(membership.storeId);
      return NextResponse.json(
        { data: catalog },
        {
          headers: { "cache-control": "no-store", "x-request-id": requestId },
        },
      );
    } catch (error) {
      return jsonError(error, requestId);
    }
  };
}

function invalidQuery(): AppError {
  return new AppError({
    code: "ADMIN_PRODUCT_QUERY_INVALID",
    message: "商品一覧の検索条件が正しくありません。",
    status: 400,
  });
}

function storeNotFound(): AppError {
  return new AppError({
    code: "STORE_NOT_FOUND",
    message: "店舗が見つかりません。",
    status: 404,
  });
}
