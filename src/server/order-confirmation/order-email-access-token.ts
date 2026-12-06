import { createHmac } from "node:crypto";
import { z } from "zod";

const uuidSchema = z.uuid();
const MINIMUM_SECRET_BYTES = 32;

export function deriveOrderEmailAccessToken(input: {
  accessGrantId: string;
  secret: string;
}): string {
  if (!uuidSchema.safeParse(input.accessGrantId).success) {
    throw new TypeError("accessGrantId must be a UUID");
  }
  if (
    new TextEncoder().encode(input.secret).byteLength < MINIMUM_SECRET_BYTES
  ) {
    throw new TypeError("secret must contain at least 32 bytes");
  }

  return createHmac("sha256", input.secret)
    .update(`order-email-access:v1:${input.accessGrantId}`, "utf8")
    .digest("base64url");
}
