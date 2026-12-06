import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

export async function getVerifiedUserId(
  client: SupabaseClient<Database>,
): Promise<string | null> {
  const { data, error } = await client.auth.getUser();
  if (error !== null || data.user === null) return null;
  return data.user.id;
}
