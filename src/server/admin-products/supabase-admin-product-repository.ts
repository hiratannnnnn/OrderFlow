import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors/app-error";
import type { Database, Json } from "@/lib/supabase/database.types";
import {
  mapAdminProduct,
  mapAdminProductCatalog,
} from "./admin-product-mapper";
import { mapAdminProductOrder } from "./admin-product-order-mapper";
import type {
  AdminProduct,
  AdminProductCatalog,
  AdminProductOrder,
  AdminProductRepository,
} from "./admin-product-repository";

type RpcError = Readonly<{ message: string }>;

export class SupabaseAdminProductRepository implements AdminProductRepository {
  constructor(private readonly client: SupabaseClient<Database>) {}

  async list(storeId: string): Promise<AdminProductCatalog> {
    const operation = "list_admin_products";
    const { data, error } = await this.client.rpc(operation, {
      p_store_id: storeId,
    });
    if (error !== null) throw mapAdminProductError(error, operation);
    return mapAdminProductCatalog(data as Json);
  }

  async save(
    input: Parameters<AdminProductRepository["save"]>[0],
  ): Promise<AdminProduct> {
    const operation = "save_admin_product";
    const { data, error } = await this.client.rpc(operation, {
      p_actor_user_id: input.actorUserId,
      p_amount: input.amount,
      p_availability_status: input.availabilityStatus,
      p_content_quantity: input.contentQuantity,
      p_description: input.description,
      p_display_order: input.displayOrder,
      p_name: input.name,
      // Supabase's generated function argument type does not retain SQL
      // parameter nullability; null selects the create branch in the RPC.
      p_product_id: input.productId as string,
      p_publication_status: input.publicationStatus,
      p_request_hash: input.requestHash,
      p_request_id: input.requestId,
      p_store_id: input.storeId,
      p_tax_rule_id: input.taxRuleId,
    });
    if (error !== null) throw mapAdminProductError(error, operation);
    return mapAdminProduct(data as Json);
  }

  async reorder(
    input: Parameters<AdminProductRepository["reorder"]>[0],
  ): Promise<AdminProductOrder> {
    const operation = "reorder_admin_products";
    const { data, error } = await this.client.rpc(operation, {
      p_actor_user_id: input.actorUserId,
      p_product_ids: [...input.productIds],
      p_request_hash: input.requestHash,
      p_request_id: input.requestId,
      p_store_id: input.storeId,
    });
    if (error !== null) throw mapAdminProductError(error, operation);
    return mapAdminProductOrder(data as Json);
  }
}

function mapAdminProductError(error: RpcError, operation: string): AppError {
  if (
    error.message === "STORE_ACCESS_DENIED" ||
    error.message === "ADMIN_ACTOR_FORBIDDEN"
  ) {
    return new AppError({
      cause: error,
      code: error.message,
      details: { operation },
      message: "この店舗を操作する権限がありません。",
      status: 403,
    });
  }
  if (error.message === "PRODUCT_NOT_FOUND") {
    return new AppError({
      cause: error,
      code: error.message,
      details: { operation },
      message: "商品が見つかりません。",
      status: 404,
    });
  }
  if (error.message === "IDEMPOTENCY_KEY_REUSED") {
    return new AppError({
      cause: error,
      code: error.message,
      details: { operation },
      message: "同じ操作キーが異なる内容に使用されています。",
      status: 409,
    });
  }
  if (error.message === "IDEMPOTENCY_REQUEST_IN_PROGRESS") {
    return new AppError({
      cause: error,
      code: error.message,
      details: { operation },
      message: "同じ商品操作を処理中です。",
      status: 409,
    });
  }
  if (
    error.message === "ADMIN_PRODUCT_INPUT_INVALID" ||
    error.message === "ADMIN_PRODUCT_ORDER_INPUT_INVALID" ||
    error.message === "TAX_RULE_NOT_AVAILABLE"
  ) {
    return new AppError({
      cause: error,
      code: error.message,
      details: { operation },
      message: "商品情報を現在の条件で保存できません。",
      status: 422,
    });
  }
  if (error.message === "PRODUCT_ORDER_STALE") {
    return new AppError({
      cause: error,
      code: error.message,
      details: { operation },
      message: "商品一覧が更新されています。再読み込みしてやり直してください。",
      status: 409,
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
