import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";

const stripeCheckoutEnvSchema = z.object({
  STRIPE_SECRET_KEY: z
    .string()
    .min(1)
    .regex(/^sk_(?:test|live)_[A-Za-z0-9_]+$/),
});

const stripeWebhookEnvSchema = z.object({
  STRIPE_WEBHOOK_SECRET: z
    .string()
    .min(9)
    .max(255)
    .regex(/^whsec_[A-Za-z0-9_]+$/),
});

export type StripeCheckoutEnv = Readonly<
  z.infer<typeof stripeCheckoutEnvSchema>
>;

export type StripeWebhookEnv = Readonly<z.infer<typeof stripeWebhookEnvSchema>>;

export function parseStripeCheckoutEnv(
  input: Readonly<Record<string, string | undefined>>,
): StripeCheckoutEnv {
  const result = stripeCheckoutEnvSchema.safeParse(input);
  if (result.success) return result.data;

  throw paymentProviderNotConfigured(result.error);
}

export function parseStripeWebhookEnv(
  input: Readonly<Record<string, string | undefined>>,
): StripeWebhookEnv {
  const result = stripeWebhookEnvSchema.safeParse(input);
  if (result.success) return result.data;

  throw paymentProviderNotConfigured(result.error);
}

function paymentProviderNotConfigured(error: z.ZodError): AppError {
  return new AppError({
    code: "PAYMENT_PROVIDER_NOT_CONFIGURED",
    details: {
      keys: [
        ...new Set(error.issues.map((issue) => String(issue.path[0]))),
      ].sort(),
    },
    message: "決済サービスが設定されていません。",
    status: 503,
  });
}
