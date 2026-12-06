import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors/app-error";
import type { Database, Json } from "@/lib/supabase/database.types";
import { mapDeliveryQuoteContext } from "./delivery-quote-mapper";
import type {
  DeliveryQuoteRepository,
  DeliveryQuoteStoreContext,
  SaveDeliveryQuoteInput,
} from "./delivery-quote-repository";

export class SupabaseDeliveryQuoteRepository
  implements DeliveryQuoteRepository
{
  constructor(private readonly client: SupabaseClient<Database>) {}

  async findStoreContext(
    storeSlug: string,
  ): Promise<DeliveryQuoteStoreContext> {
    const operation = "get_delivery_quote_context";
    const { data, error } = await this.client.rpc(operation, {
      p_store_slug: storeSlug,
    });
    if (error?.message === "STORE_NOT_FOUND") {
      throw new AppError({
        cause: error,
        code: "STORE_NOT_FOUND",
        message: "店舗が見つかりません。",
        status: 404,
      });
    }
    if (error?.message === "STORE_DELIVERY_NOT_CONFIGURED") {
      throw new AppError({
        cause: error,
        code: "STORE_DELIVERY_NOT_CONFIGURED",
        message: "この店舗では現在配送を利用できません。",
        status: 503,
      });
    }
    if (error !== null) throw databaseError(error, operation);

    return mapDeliveryQuoteContext(data as Json);
  }

  async save(input: SaveDeliveryQuoteInput): Promise<string> {
    const operation = "save_delivery_quote";
    const { data, error } = await this.client.rpc(operation, {
      p_address_fingerprint: input.addressFingerprint,
      p_amount: input.amount,
      p_currency: input.currency,
      p_expires_at: input.expiresAt.toISOString(),
      p_provider: input.provider,
      p_provider_quote_id: input.providerQuoteId,
      p_quoted_at: input.quotedAt.toISOString(),
      p_requested_delivery_at: input.requestedDeliveryAt.toISOString(),
      p_store_id: input.storeId,
    });
    if (error?.message === "DELIVERY_QUOTE_ALREADY_SAVED") {
      throw new AppError({
        cause: error,
        code: "DELIVERY_QUOTE_ALREADY_SAVED",
        message: "同じ配送見積もりは既に保存されています。",
        status: 409,
      });
    }
    if (error !== null) throw databaseError(error, operation);
    if (typeof data !== "string") {
      throw new AppError({
        code: "DATABASE_RESPONSE_INVALID",
        details: { operation },
        message: "データベースから不正な応答を受け取りました。",
        status: 500,
      });
    }
    return data;
  }
}

function databaseError(error: unknown, operation: string): AppError {
  return new AppError({
    cause: error,
    code: "DATABASE_OPERATION_FAILED",
    details: { operation },
    message: "データベース処理に失敗しました。",
    status: 500,
  });
}
