import { AppError } from "@/lib/errors/app-error";
import type { PaymentCheckoutProvider } from "@/server/checkouts/payment-checkout-provider";
import { FakePaymentCheckoutProvider } from "./fake-payment/fake-payment-checkout-provider";
import { createStripePaymentCheckoutProvider } from "./stripe/stripe-checkout-provider";
import { parseStripeCheckoutEnv } from "./stripe/stripe-env";

let provider: PaymentCheckoutProvider | undefined;

export function getPaymentCheckoutProvider(options: {
  appOrigin: string;
}): PaymentCheckoutProvider {
  provider ??= createPaymentCheckoutProvider(process.env, options);
  return provider;
}

export function createPaymentCheckoutProvider(
  environment: Readonly<Record<string, string | undefined>>,
  options: { appOrigin: string },
): PaymentCheckoutProvider {
  const nodeEnv = environment.NODE_ENV ?? "development";
  const mode = resolvePaymentProviderMode(environment);

  if (mode === "fake") {
    if (nodeEnv === "production") {
      throw new AppError({
        code: "FAKE_PAYMENT_PROVIDER_FORBIDDEN",
        message: "production環境ではFake決済サービスを利用できません。",
        status: 503,
      });
    }
    return new FakePaymentCheckoutProvider(options.appOrigin);
  }

  if (mode === "stripe") {
    return createStripePaymentCheckoutProvider(
      parseStripeCheckoutEnv(environment),
      options.appOrigin,
    );
  }

  throw new AppError({
    code: "PAYMENT_PROVIDER_MODE_INVALID",
    message: "決済サービスの選択が正しくありません。",
    status: 503,
  });
}

export function isFakePaymentEnabled(
  environment: Readonly<Record<string, string | undefined>>,
): boolean {
  return (
    (environment.NODE_ENV ?? "development") !== "production" &&
    resolvePaymentProviderMode(environment) === "fake"
  );
}

function resolvePaymentProviderMode(
  environment: Readonly<Record<string, string | undefined>>,
): string {
  return (
    environment.PAYMENT_CHECKOUT_PROVIDER ??
    ((environment.NODE_ENV ?? "development") === "production"
      ? "stripe"
      : "fake")
  );
}
