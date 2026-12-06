import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";

const schema = z.object({
  UBER_DIRECT_WEBHOOK_SIGNING_KEY: z
    .string()
    .refine((value) => Buffer.byteLength(value, "utf8") >= 16),
});

export type UberWebhookEnv = Readonly<z.infer<typeof schema>>;

export function getUberWebhookEnv(): UberWebhookEnv {
  return parseUberWebhookEnv({
    UBER_DIRECT_WEBHOOK_SIGNING_KEY:
      process.env.UBER_DIRECT_WEBHOOK_SIGNING_KEY,
  });
}

export function parseUberWebhookEnv(
  input: Readonly<Record<string, string | undefined>>,
): UberWebhookEnv {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  throw new AppError({
    code: "DELIVERY_WEBHOOK_NOT_CONFIGURED",
    details: { keys: ["UBER_DIRECT_WEBHOOK_SIGNING_KEY"] },
    message: "配送Webhookが設定されていません。",
    status: 503,
  });
}
