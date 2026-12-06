import { z } from "zod";
import {
  EnvironmentValidationError,
  getInvalidKeys,
  hasOriginOnly,
  parsePublicSupabaseEnv,
  type PublicSupabaseEnv,
} from "@/lib/config/public-env";

const serverOnlyEnvSchema = z.object({
  APP_ORIGIN: z
    .string()
    .min(1)
    .refine(isApplicationOrigin, "must be an HTTP(S) origin without a path"),
  SUPABASE_SECRET_KEY: z
    .string()
    .min(1)
    .refine(
      (value) => value.startsWith("sb_secret_") || value.startsWith("eyJ"),
      "must be a Supabase secret or legacy service-role key",
    ),
});

type ServerOnlyEnv = Readonly<z.infer<typeof serverOnlyEnvSchema>>;

const orderConfirmationWorkerEnvSchema = z.object({
  ORDER_EMAIL_ACCESS_TOKEN_SECRET: z
    .string()
    .refine(
      (value) => Buffer.byteLength(value, "utf8") >= 32,
      "must contain at least 32 bytes",
    ),
});

const cronEnvSchema = z.object({
  CRON_SECRET: z
    .string()
    .refine(
      (value) => Buffer.byteLength(value, "utf8") >= 16,
      "must contain at least 16 bytes",
    ),
});

const publicApiSecurityEnvSchema = z.object({
  PUBLIC_API_RATE_LIMIT_SECRET: z
    .string()
    .refine(
      (value) => Buffer.byteLength(value, "utf8") >= 32,
      "must contain at least 32 bytes",
    ),
  PUBLIC_API_TRUSTED_PROXY: z.enum(["development", "vercel"]),
});

export type CronEnv = Readonly<z.infer<typeof cronEnvSchema>>;

export type OrderConfirmationWorkerEnv = Readonly<
  z.infer<typeof orderConfirmationWorkerEnvSchema>
>;

export type PublicApiSecurityEnv = Readonly<
  z.infer<typeof publicApiSecurityEnvSchema>
>;

export type ServerEnv = PublicSupabaseEnv & ServerOnlyEnv;

export function getServerEnv(): ServerEnv {
  return parseServerEnv({
    APP_ORIGIN: process.env.APP_ORIGIN,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NODE_ENV: process.env.NODE_ENV,
    SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
  });
}

export function parseServerEnv(
  input: Readonly<Record<string, string | undefined>>,
): ServerEnv {
  const publicEnv = parsePublicSupabaseEnv(input);
  const serverResult = serverOnlyEnvSchema.safeParse(input);
  if (!serverResult.success) {
    throw new EnvironmentValidationError(getInvalidKeys(serverResult.error));
  }
  const appOrigin = new URL(serverResult.data.APP_ORIGIN).origin;
  if (
    input.NODE_ENV === "production" &&
    new URL(appOrigin).protocol !== "https:"
  ) {
    throw new EnvironmentValidationError(["APP_ORIGIN"]);
  }

  return { ...publicEnv, ...serverResult.data, APP_ORIGIN: appOrigin };
}

export function getOrderConfirmationWorkerEnv(): OrderConfirmationWorkerEnv {
  return parseOrderConfirmationWorkerEnv({
    ORDER_EMAIL_ACCESS_TOKEN_SECRET:
      process.env.ORDER_EMAIL_ACCESS_TOKEN_SECRET,
  });
}

export function getCronEnv(): CronEnv {
  return parseCronEnv({ CRON_SECRET: process.env.CRON_SECRET });
}

export function getPublicApiSecurityEnv(): PublicApiSecurityEnv {
  return parsePublicApiSecurityEnv({
    NODE_ENV: process.env.NODE_ENV,
    PUBLIC_API_RATE_LIMIT_SECRET: process.env.PUBLIC_API_RATE_LIMIT_SECRET,
    PUBLIC_API_TRUSTED_PROXY: process.env.PUBLIC_API_TRUSTED_PROXY,
    VERCEL: process.env.VERCEL,
  });
}

export function parsePublicApiSecurityEnv(
  input: Readonly<Record<string, string | undefined>>,
): PublicApiSecurityEnv {
  const result = publicApiSecurityEnvSchema.safeParse(input);
  if (!result.success) {
    throw new EnvironmentValidationError(getInvalidKeys(result.error));
  }
  if (
    input.NODE_ENV === "production" &&
    (result.data.PUBLIC_API_TRUSTED_PROXY !== "vercel" || input.VERCEL !== "1")
  ) {
    throw new EnvironmentValidationError(["PUBLIC_API_TRUSTED_PROXY"]);
  }
  return result.data;
}

export function parseCronEnv(
  input: Readonly<Record<string, string | undefined>>,
): CronEnv {
  const result = cronEnvSchema.safeParse(input);
  if (!result.success) {
    throw new EnvironmentValidationError(getInvalidKeys(result.error));
  }
  return result.data;
}

export function parseOrderConfirmationWorkerEnv(
  input: Readonly<Record<string, string | undefined>>,
): OrderConfirmationWorkerEnv {
  const result = orderConfirmationWorkerEnvSchema.safeParse(input);
  if (!result.success) {
    throw new EnvironmentValidationError(getInvalidKeys(result.error));
  }
  return result.data;
}

function isApplicationOrigin(value: string): boolean {
  const url = parseUrl(value);
  return (
    url !== null &&
    (url.protocol === "http:" || url.protocol === "https:") &&
    hasOriginOnly(url)
  );
}

function parseUrl(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}
