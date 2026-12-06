import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors/app-error";
import type { Database, Json } from "@/lib/supabase/database.types";
import { orderNotFound } from "./get-order-status";
import { mapOrderStatus } from "./order-status-mapper";
import type {
  CustomerOrderStatus,
  OrderStatusRepository,
} from "./order-status-repository";

export class SupabaseOrderStatusRepository implements OrderStatusRepository {
  constructor(private readonly client: SupabaseClient<Database>) {}

  async findByAccess(input: {
    publicReference: string;
    tokenHash: string;
  }): Promise<CustomerOrderStatus> {
    const operation = "get_order_status";
    const { data, error } = await this.client.rpc(operation, {
      p_public_reference: input.publicReference,
      p_token_hash: input.tokenHash,
    });
    if (error?.message === "ORDER_ACCESS_DENIED") throw orderNotFound(error);
    if (error !== null) {
      throw new AppError({
        cause: error,
        code: "DATABASE_OPERATION_FAILED",
        details: { operation },
        message: "データベース操作に失敗しました。",
        status: 500,
      });
    }
    return mapOrderStatus(data as Json);
  }
}
