import { randomUUID } from "node:crypto";

const SAFE_REQUEST_ID = /^[A-Za-z0-9_-]{8,128}$/;

export function resolveRequestId(headers: Pick<Headers, "get">): string {
  const supplied = headers.get("x-request-id")?.trim();

  return supplied !== undefined && SAFE_REQUEST_ID.test(supplied)
    ? supplied
    : randomUUID();
}
