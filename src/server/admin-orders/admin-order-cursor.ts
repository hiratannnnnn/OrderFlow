import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";
import type { AdminOrderCursor } from "./admin-order-repository";

const cursorSchema = z
  .object({
    createdAt: z.iso.datetime({ offset: true }),
    id: z.uuid(),
    version: z.literal(1),
  })
  .strict();

export function encodeAdminOrderCursor(cursor: AdminOrderCursor): string {
  return Buffer.from(
    JSON.stringify({
      createdAt: cursor.createdAt,
      id: cursor.id,
      version: 1,
    }),
  ).toString("base64url");
}

export function decodeAdminOrderCursor(value: string): AdminOrderCursor {
  if (value.length === 0 || value.length > 512) throw invalidCursor();
  try {
    const parsed = cursorSchema.safeParse(
      JSON.parse(Buffer.from(value, "base64url").toString("utf8")),
    );
    if (!parsed.success) throw invalidCursor(parsed.error);
    return { createdAt: parsed.data.createdAt, id: parsed.data.id };
  } catch (cause) {
    if (cause instanceof AppError) throw cause;
    throw invalidCursor(cause);
  }
}

function invalidCursor(cause?: unknown): AppError {
  return new AppError({
    cause,
    code: "ADMIN_ORDER_QUERY_INVALID",
    message: "注文一覧の検索条件が正しくありません。",
    status: 400,
  });
}
