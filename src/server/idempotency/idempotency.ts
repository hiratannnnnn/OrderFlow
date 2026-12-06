import { createHash, randomUUID } from "node:crypto";
import { AppError } from "@/lib/errors/app-error";

const IDEMPOTENCY_KEY = /^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/;

export function createIdempotencyKey(): string {
  return randomUUID();
}

export function validateIdempotencyKey(value: string | null): string {
  const key = value?.trim();
  if (key === undefined || !IDEMPOTENCY_KEY.test(key)) {
    throw new AppError({
      code: "INVALID_IDEMPOTENCY_KEY",
      message: "有効な冪等キーを指定してください。",
      status: 400,
    });
  }

  return key;
}

export function hashRequestBody(rawBody: string | Uint8Array): string {
  return createHash("sha256").update(rawBody).digest("base64url");
}

export type IdempotencyDecision =
  | Readonly<{ kind: "execute" }>
  | Readonly<{ kind: "replay"; responseBody: unknown; responseStatus: number }>
  | Readonly<{ kind: "in_progress" }>
  | Readonly<{ kind: "conflict" }>;

export function decideIdempotency(options: {
  existingRequestHash: string;
  incomingRequestHash: string;
  status: "processing" | "completed" | "failed";
  responseBody?: unknown;
  responseStatus?: number;
}): IdempotencyDecision {
  if (options.existingRequestHash !== options.incomingRequestHash) {
    return { kind: "conflict" };
  }
  if (options.status === "processing") return { kind: "in_progress" };
  if (options.status === "failed") return { kind: "execute" };

  if (options.responseStatus === undefined) {
    throw new TypeError("Completed records require a response status");
  }

  return {
    kind: "replay",
    responseBody: options.responseBody,
    responseStatus: options.responseStatus,
  };
}
