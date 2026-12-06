import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";
import type { Database } from "@/lib/supabase/database.types";
import type {
  PublicRateLimitRepository,
  PublicRateLimitResult,
} from "./public-rate-limit-repository";

const resultSchema = z.object({
  allowed: z.boolean(),
  remaining: z.number().int().nonnegative(),
  retry_after_seconds: z.number().int().positive(),
});

export class SupabasePublicRateLimitRepository
  implements PublicRateLimitRepository
{
  constructor(private readonly client: SupabaseClient<Database>) {}

  async consume(
    input: Parameters<PublicRateLimitRepository["consume"]>[0],
  ): Promise<PublicRateLimitResult> {
    const operation = "consume_public_rate_limit";
    const { data, error } = await this.client.rpc(operation, {
      p_key_hash: input.keyHash,
      p_limit: input.limit,
      p_scope: input.scope,
      p_window_seconds: input.windowSeconds,
    });
    if (error !== null) throw rateLimitUnavailable(error, operation);

    const result = resultSchema.safeParse(data);
    if (!result.success) throw rateLimitUnavailable(result.error, operation);
    return {
      allowed: result.data.allowed,
      remaining: result.data.remaining,
      retryAfterSeconds: result.data.retry_after_seconds,
    };
  }
}

function rateLimitUnavailable(cause: unknown, operation: string): AppError {
  return new AppError({
    cause,
    code: "RATE_LIMIT_UNAVAILABLE",
    details: { operation },
    message: "リクエストを受け付けられません。時間をおいて再度お試しください。",
    status: 503,
  });
}
