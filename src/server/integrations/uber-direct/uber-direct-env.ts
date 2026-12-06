import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";

const uberDirectEnvSchema = z.object({
  UBER_DIRECT_CLIENT_ID: z.string().min(1),
  UBER_DIRECT_CLIENT_SECRET: z.string().min(1),
  UBER_DIRECT_CUSTOMER_ID: z
    .string()
    .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i),
});

export type UberDirectEnv = Readonly<z.infer<typeof uberDirectEnvSchema>>;

export function getUberDirectEnv(): UberDirectEnv {
  return parseUberDirectEnv({
    UBER_DIRECT_CLIENT_ID: process.env.UBER_DIRECT_CLIENT_ID,
    UBER_DIRECT_CLIENT_SECRET: process.env.UBER_DIRECT_CLIENT_SECRET,
    UBER_DIRECT_CUSTOMER_ID: process.env.UBER_DIRECT_CUSTOMER_ID,
  });
}

export function parseUberDirectEnv(
  input: Readonly<Record<string, string | undefined>>,
): UberDirectEnv {
  const result = uberDirectEnvSchema.safeParse(input);
  if (result.success) return result.data;

  throw new AppError({
    code: "DELIVERY_PROVIDER_NOT_CONFIGURED",
    details: {
      keys: [
        ...new Set(result.error.issues.map((issue) => String(issue.path[0]))),
      ].sort(),
    },
    message: "配送サービスが設定されていません。",
    status: 503,
  });
}
