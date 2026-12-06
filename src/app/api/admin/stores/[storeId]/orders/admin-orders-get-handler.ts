import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";
import {
  decodeAdminOrderCursor,
  encodeAdminOrderCursor,
} from "@/server/admin-orders/admin-order-cursor";
import type {
  AdminOrderPage,
  AdminOrderRepository,
} from "@/server/admin-orders/admin-order-repository";
import {
  requireStoreMembership,
  type StoreMembershipRepository,
} from "@/server/auth/store-authorization";
import {
  ORDER_STATUSES,
  PREPARATION_STATUSES,
} from "@/server/domain/order-state";
import { jsonError } from "@/server/http/json-response";
import { resolveRequestId } from "@/server/http/request-id";

const idSchema = z.uuid();
const querySchema = z
  .object({
    cursor: z.string().min(1).max(512).optional(),
    limit: z
      .string()
      .regex(/^\d{1,2}$/)
      .transform(Number)
      .pipe(z.number().int().min(1).max(50))
      .optional(),
    orderStatus: z.enum(ORDER_STATUSES).optional(),
    preparationStatus: z.enum(PREPARATION_STATUSES).optional(),
  })
  .strict();
const ALLOWED_QUERY_KEYS = new Set([
  "cursor",
  "limit",
  "orderStatus",
  "preparationStatus",
]);

type RouteContext = Readonly<{
  params: Promise<{ storeId: string }>;
}>;

type AdminOrdersOptions = Readonly<{
  getVerifiedUserId(): Promise<string | null>;
  list: AdminOrderRepository["list"];
  membershipRepository: StoreMembershipRepository;
}>;

type ParsedAdminOrderQuery = Readonly<{
  before: ReturnType<typeof decodeAdminOrderCursor> | null;
  limit: number;
  orderStatus: (typeof ORDER_STATUSES)[number] | null;
  preparationStatus: (typeof PREPARATION_STATUSES)[number] | null;
}>;

export function createAdminOrdersGetHandler(
  resolveOptions: () => AdminOrdersOptions | Promise<AdminOrdersOptions>,
): (request: Request, context: RouteContext) => Promise<NextResponse> {
  return async (request, context) => {
    const requestId = resolveRequestId(request.headers);
    try {
      const { storeId } = await context.params;
      if (!idSchema.safeParse(storeId).success) throw resourceNotFound();
      const query = parseQuery(new URL(request.url).searchParams);
      const options = await resolveOptions();
      const userId = await options.getVerifiedUserId();
      const membership = await requireStoreMembership({
        repository: options.membershipRepository,
        storeId,
        userId,
      });
      const page = await options.list({
        before: query.before,
        limit: query.limit,
        orderStatus: query.orderStatus,
        preparationStatus: query.preparationStatus,
        storeId: membership.storeId,
      });
      return NextResponse.json(
        { data: toResponse(page) },
        {
          headers: { "cache-control": "no-store", "x-request-id": requestId },
        },
      );
    } catch (error) {
      return jsonError(error, requestId);
    }
  };
}

function parseQuery(searchParams: URLSearchParams): ParsedAdminOrderQuery {
  const raw: Record<string, string> = {};
  for (const key of searchParams.keys()) {
    if (!ALLOWED_QUERY_KEYS.has(key) || searchParams.getAll(key).length !== 1) {
      throw invalidQuery();
    }
    const value = searchParams.get(key);
    if (value === null) throw invalidQuery();
    raw[key] = value;
  }
  const parsed = querySchema.safeParse(raw);
  if (!parsed.success) throw invalidQuery(parsed.error);
  return {
    before:
      parsed.data.cursor === undefined
        ? null
        : decodeAdminOrderCursor(parsed.data.cursor),
    limit: parsed.data.limit ?? 20,
    orderStatus: parsed.data.orderStatus ?? null,
    preparationStatus: parsed.data.preparationStatus ?? null,
  };
}

function toResponse(page: AdminOrderPage) {
  return {
    nextCursor:
      page.nextCursor === null ? null : encodeAdminOrderCursor(page.nextCursor),
    orders: page.orders,
  };
}

function invalidQuery(cause?: unknown): AppError {
  return new AppError({
    cause,
    code: "ADMIN_ORDER_QUERY_INVALID",
    message: "注文一覧の検索条件が正しくありません。",
    status: 400,
  });
}

function resourceNotFound(): AppError {
  return new AppError({
    code: "STORE_NOT_FOUND",
    message: "店舗が見つかりません。",
    status: 404,
  });
}
