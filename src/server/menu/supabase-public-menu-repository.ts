import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors/app-error";
import type { Database } from "@/lib/supabase/database.types";
import type {
  PublicMenu,
  PublicMenuRepository,
} from "@/server/menu/menu-repository";
import { mapPublicMenuPayload } from "@/server/menu/public-menu-mapper";

export class SupabasePublicMenuRepository implements PublicMenuRepository {
  constructor(private readonly client: SupabaseClient<Database>) {}

  async findByStoreSlug(storeSlug: string): Promise<PublicMenu> {
    const { data, error } = await this.client.rpc("get_public_menu", {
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
    if (error !== null) {
      throw new AppError({
        cause: error,
        code: "DATABASE_OPERATION_FAILED",
        details: { operation: "get_public_menu" },
        message: "データベース操作に失敗しました。",
        status: 500,
      });
    }
    if (data === null) {
      throw new AppError({
        code: "DATABASE_RESPONSE_INVALID",
        details: { operation: "get_public_menu" },
        message: "データベースから不正な応答を受け取りました。",
        status: 500,
      });
    }

    return mapPublicMenuPayload(data);
  }
}
