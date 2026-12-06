import { SupabaseProductImageStorage } from "@/server/product-images/product-image-storage";
import { createAdminSupabaseClient } from "@/server/supabase/admin-client";
import { createProductImageGetHandler } from "./product-image-get-handler";

export const GET = createProductImageGetHandler(
  () => new SupabaseProductImageStorage(createAdminSupabaseClient()),
);
