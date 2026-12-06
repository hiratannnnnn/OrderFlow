import { z } from "zod";

const publicSupabaseEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z
    .string()
    .min(1)
    .refine(
      (value) => value.startsWith("sb_publishable_") || value.startsWith("eyJ"),
      "must be a Supabase publishable or legacy anon key",
    ),
  NEXT_PUBLIC_SUPABASE_URL: z
    .string()
    .min(1)
    .refine(isSupabaseProjectUrl, "must be a valid Supabase project URL"),
});

export type PublicSupabaseEnv = Readonly<
  z.infer<typeof publicSupabaseEnvSchema>
>;

export class EnvironmentValidationError extends Error {
  readonly keys: readonly string[];

  constructor(keys: readonly string[]) {
    super(`Invalid environment variables: ${keys.join(", ")}`);
    this.name = "EnvironmentValidationError";
    this.keys = keys;
  }
}

export function parsePublicSupabaseEnv(
  input: Readonly<Record<string, string | undefined>>,
): PublicSupabaseEnv {
  const result = publicSupabaseEnvSchema.safeParse(input);
  if (result.success) return result.data;

  throw new EnvironmentValidationError(getInvalidKeys(result.error));
}

export function getPublicSupabaseEnv(): PublicSupabaseEnv {
  return parsePublicSupabaseEnv({
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  });
}

export function getInvalidKeys(error: z.ZodError): readonly string[] {
  return [
    ...new Set(
      error.issues.map((issue) =>
        issue.path.length === 0 ? "environment" : String(issue.path[0]),
      ),
    ),
  ].sort();
}

function isSupabaseProjectUrl(value: string): boolean {
  const url = parseUrl(value);
  if (url === null || !hasOriginOnly(url)) return false;
  if (url.protocol === "https:") return true;

  return (
    url.protocol === "http:" &&
    (url.hostname === "127.0.0.1" ||
      url.hostname === "localhost" ||
      url.hostname === "::1")
  );
}

export function hasOriginOnly(url: URL): boolean {
  return (
    url.username === "" &&
    url.password === "" &&
    (url.pathname === "" || url.pathname === "/") &&
    url.search === "" &&
    url.hash === ""
  );
}

function parseUrl(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}
