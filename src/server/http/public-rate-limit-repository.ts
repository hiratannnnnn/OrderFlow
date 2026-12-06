export const PUBLIC_RATE_LIMIT_SCOPES = [
  "admin_auth",
  "delivery_quote",
  "checkout",
  "order_status",
  "order_access",
] as const;

export type PublicRateLimitScope = (typeof PUBLIC_RATE_LIMIT_SCOPES)[number];

export type PublicRateLimitResult = Readonly<{
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}>;

export interface PublicRateLimitRepository {
  consume(input: {
    keyHash: string;
    limit: number;
    scope: PublicRateLimitScope;
    windowSeconds: number;
  }): Promise<PublicRateLimitResult>;
}
