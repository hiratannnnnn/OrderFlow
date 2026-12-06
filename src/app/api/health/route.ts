import { NextResponse } from "next/server";
import { resolveRequestId } from "@/server/http/request-id";

export function GET(request: Request): NextResponse {
  const requestId = resolveRequestId(request.headers);

  return NextResponse.json(
    { status: "ok" },
    { headers: { "cache-control": "no-store", "x-request-id": requestId } },
  );
}
