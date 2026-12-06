import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

const TOKEN_BYTES = 32;
const HASH_BYTES = 32;

export type IssuedOrderAccessToken = Readonly<{
  expiresAt: Date;
  hash: string;
  token: string;
}>;

export function hashOrderAccessToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("base64url");
}

export function issueOrderAccessToken(options: {
  now?: Date;
  ttlSeconds: number;
}): IssuedOrderAccessToken {
  if (!Number.isSafeInteger(options.ttlSeconds) || options.ttlSeconds <= 0) {
    throw new TypeError("ttlSeconds must be a positive safe integer");
  }

  const now = options.now ?? new Date();
  const token = randomBytes(TOKEN_BYTES).toString("base64url");

  return {
    expiresAt: new Date(now.getTime() + options.ttlSeconds * 1_000),
    hash: hashOrderAccessToken(token),
    token,
  };
}

export function verifyOrderAccessToken(options: {
  expectedHash: string;
  expiresAt: Date;
  now?: Date;
  token: string;
}): boolean {
  const now = options.now ?? new Date();
  if (options.expiresAt.getTime() <= now.getTime()) return false;

  const actual = Buffer.from(hashOrderAccessToken(options.token), "base64url");
  const expected = Buffer.from(options.expectedHash, "base64url");

  return (
    actual.byteLength === HASH_BYTES &&
    expected.byteLength === HASH_BYTES &&
    timingSafeEqual(actual, expected)
  );
}
