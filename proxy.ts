import type { NextRequest } from "next/server";
import { updateSupabaseSession } from "@/server/supabase/session-proxy";

export async function proxy(request: NextRequest) {
  return updateSupabaseSession(request);
}

export const config = {
  matcher: ["/admin/:path*", "/api/admin/:path*", "/auth/callback"],
};
