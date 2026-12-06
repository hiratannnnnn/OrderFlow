import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { AppError } from "@/lib/errors/app-error";
import type {
  PublicRateLimitRepository,
  PublicRateLimitScope,
} from "./public-rate-limit-repository";

export type TrustedProxy = "development" | "vercel";

const POLICIES: Readonly<
  Record<
    PublicRateLimitScope,
    Readonly<{ limit: number; windowSeconds: number; write: boolean }>
  >
> = {
  admin_auth: { limit: 5, windowSeconds: 60, write: true },
  checkout: { limit: 10, windowSeconds: 60, write: true },
  delivery_quote: { limit: 20, windowSeconds: 60, write: true },
  order_access: { limit: 30, windowSeconds: 60, write: false },
  order_status: { limit: 120, windowSeconds: 60, write: false },
};

export type PublicRequestGuard = Readonly<{
  enforce(input: {
    request: Request;
    scope: PublicRateLimitScope;
  }): Promise<void>;
}>;

export function createPublicRequestGuard(options: {
  appOrigin: string;
  rateLimitRepository: PublicRateLimitRepository;
  rateLimitSecret: string;
  trustedProxy: TrustedProxy;
}): PublicRequestGuard {
  return {
    async enforce(input): Promise<void> {
      const policy = POLICIES[input.scope];
      if (policy.write) {
        assertJsonContentType(input.request);
        assertSameOriginRequest(input.request, options.appOrigin);
      }

      const clientIdentifier = resolveClientIdentifier(
        input.request.headers,
        options.trustedProxy,
      );
      const keyHash = createHmac("sha256", options.rateLimitSecret)
        .update(JSON.stringify([input.scope, clientIdentifier]))
        .digest("base64url");
      const result = await options.rateLimitRepository.consume({
        keyHash,
        limit: policy.limit,
        scope: input.scope,
        windowSeconds: policy.windowSeconds,
      });
      if (!result.allowed) {
        throw new AppError({
          code: "RATE_LIMIT_EXCEEDED",
          details: { retry_after_seconds: result.retryAfterSeconds },
          message: "リクエストが多すぎます。時間をおいて再度お試しください。",
          status: 429,
        });
      }
    },
  };
}

export function assertJsonContentType(request: Request): void {
  const contentType = request.headers
    .get("content-type")
    ?.split(";", 1)[0]
    ?.trim()
    .toLowerCase();
  if (contentType !== "application/json") {
    throw new AppError({
      code: "REQUEST_CONTENT_TYPE_INVALID",
      message: "Content-Typeにはapplication/jsonを指定してください。",
      status: 415,
    });
  }
}

export function assertSameOriginRequest(
  request: Request,
  appOrigin: string,
): void {
  if (request.headers.get("origin") !== appOrigin) {
    throw new AppError({
      code: "REQUEST_ORIGIN_INVALID",
      message: "リクエストの送信元が正しくありません。",
      status: 403,
    });
  }
}

function resolveClientIdentifier(
  headers: Headers,
  trustedProxy: TrustedProxy,
): string {
  if (trustedProxy === "development") return "development-client";

  const value = headers.get("x-vercel-forwarded-for")?.trim();
  if (value === undefined || isIP(value) === 0) {
    throw new AppError({
      code: "REQUEST_CLIENT_IDENTITY_INVALID",
      message: "リクエスト元を確認できません。",
      status: 400,
    });
  }
  return value;
}
