import { SupabasePublicMenuRepository } from "@/server/menu/supabase-public-menu-repository";
import { createAdminSupabaseClient } from "@/server/supabase/admin-client";
import { createMenuGetHandler } from "./menu-get-handler";

export const GET = createMenuGetHandler(() => ({
  repository: new SupabasePublicMenuRepository(createAdminSupabaseClient()),
}));
