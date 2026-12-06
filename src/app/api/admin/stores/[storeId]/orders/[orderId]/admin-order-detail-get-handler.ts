import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";
import type { AdminOrderRepository } from "@/server/admin-orders/admin-order-repository";
import {
  requireStoreMembership,
  type StoreMembershipRepository,
} from "@/server/auth/store-authorization";
import { jsonError } from "@/server/http/json-response";
import { resolveRequestId } from "@/server/http/request-id";

const idSchema = z.uuid();

type RouteContext = Readonly<{
  params: Promise<{ orderId: string; storeId: string }>;
}>;

type AdminOrderDetailOptions = Readonly<{
  find: AdminOrderRepository["find"];
  getVerifiedUserId(): Promise<string | null>;
  membershipRepository: StoreMembershipRepository;
}>;

export function createAdminOrderDetailGetHandler(
  resolveOptions: () =>
    | AdminOrderDetailOptions
    | Promise<AdminOrderDetailOptions>,
): (request: Request, context: RouteContext) => Promise<NextResponse> {
  return async (request, context) => {
    const requestId = resolveRequestId(request.headers);
    try {
      const { orderId, storeId } = await context.params;
      if (
        !idSchema.safeParse(orderId).success ||
        !idSchema.safeParse(storeId).success
      ) {
        throw resourceNotFound();
      }
      if (new URL(request.url).search.length > 0) throw invalidQuery();
      const options = await resolveOptions();
      const userId = await options.getVerifiedUserId();
      const membership = await requireStoreMembership({
        repository: options.membershipRepository,
        storeId,
        userId,
      });
      const order = await options.find({
        orderId,
        storeId: membership.storeId,
      });
      return NextResponse.json(
        { data: order },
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
    code: "ADMIN_ORDER_QUERY_INVALID",
    message: "注文詳細の検索条件が正しくありません。",
    status: 400,
  });
}

function resourceNotFound(): AppError {
  return new AppError({
    code: "ORDER_NOT_FOUND",
    message: "注文が見つかりません。",
    status: 404,
  });
}
