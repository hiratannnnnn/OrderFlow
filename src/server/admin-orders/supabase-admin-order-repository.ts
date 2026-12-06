import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors/app-error";
import type { Database, Json } from "@/lib/supabase/database.types";
import { mapAdminOrderDetail, mapAdminOrderPage } from "./admin-order-mapper";
import type {
  AdminOrderDetail,
  AdminOrderPage,
  AdminOrderRepository,
} from "./admin-order-repository";

type RpcError = Readonly<{ message: string }>;

export class SupabaseAdminOrderRepository implements AdminOrderRepository {
  constructor(private readonly client: SupabaseClient<Database>) {}

  async list(
    input: Parameters<AdminOrderRepository["list"]>[0],
  ): Promise<AdminOrderPage> {
    const operation = "list_admin_orders";
    const { data, error } = await this.client.rpc(operation, {
      ...(input.before === null
        ? {}
        : {
            p_before_created_at: input.before.createdAt,
            p_before_id: input.before.id,
          }),
      p_limit: input.limit,
      ...(input.orderStatus === null
        ? {}
        : { p_order_status: input.orderStatus }),
      ...(input.preparationStatus === null
        ? {}
        : { p_preparation_status: input.preparationStatus }),
      p_store_id: input.storeId,
    });
    if (error !== null) throw mapAdminOrderReadError(error, operation);
    return mapAdminOrderPage(data as Json);
  }

  async find(
    input: Parameters<AdminOrderRepository["find"]>[0],
  ): Promise<AdminOrderDetail> {
    const operation = "get_admin_order";
    const { data, error } = await this.client.rpc(operation, {
      p_order_id: input.orderId,
      p_store_id: input.storeId,
    });
    if (error !== null) throw mapAdminOrderReadError(error, operation);
    return mapAdminOrderDetail(data as Json);
  }
}

function mapAdminOrderReadError(error: RpcError, operation: string): AppError {
  if (error.message === "STORE_ACCESS_DENIED") {
    return new AppError({
      cause: error,
      code: error.message,
      details: { operation },
      message: "この店舗を操作する権限がありません。",
      status: 403,
    });
  }
  if (error.message === "ORDER_NOT_FOUND") {
    return new AppError({
      cause: error,
      code: error.message,
      details: { operation },
      message: "注文が見つかりません。",
      status: 404,
    });
  }
  if (error.message === "ADMIN_ORDER_QUERY_INVALID") {
    return new AppError({
      cause: error,
      code: error.message,
      details: { operation },
      message: "注文一覧の検索条件が正しくありません。",
      status: 400,
    });
  }
  return new AppError({
    cause: error,
    code: "DATABASE_OPERATION_FAILED",
    details: { operation },
    message: "データベース操作に失敗しました。",
    status: 500,
  });
}
