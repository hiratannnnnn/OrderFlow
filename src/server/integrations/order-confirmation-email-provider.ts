import { AppError } from "@/lib/errors/app-error";
import type { OrderConfirmationEmailProvider } from "@/server/order-confirmation/order-confirmation-email-provider";
import {
  FakeOrderConfirmationEmailProvider,
  type FakeOrderConfirmationEmailScenario,
} from "./fake-email/fake-order-confirmation-email-provider";

let provider: OrderConfirmationEmailProvider | undefined;

export function getOrderConfirmationEmailProvider(): OrderConfirmationEmailProvider {
  provider ??= createOrderConfirmationEmailProvider(process.env);
  return provider;
}

export function createOrderConfirmationEmailProvider(
  environment: Readonly<Record<string, string | undefined>>,
): OrderConfirmationEmailProvider {
  const nodeEnv = environment.NODE_ENV ?? "development";
  const mode =
    environment.ORDER_CONFIRMATION_EMAIL_PROVIDER ??
    (nodeEnv === "production" ? "unconfigured" : "fake");

  if (mode === "fake") {
    if (nodeEnv === "production") {
      throw new AppError({
        code: "FAKE_EMAIL_PROVIDER_FORBIDDEN",
        message: "production環境ではFakeメール配信を利用できません。",
        status: 503,
      });
    }
    return new FakeOrderConfirmationEmailProvider(
      parseFakeScenario(environment.FAKE_ORDER_CONFIRMATION_EMAIL_SCENARIO),
    );
  }

  if (mode === "unconfigured") {
    throw new AppError({
      code: "ORDER_CONFIRMATION_EMAIL_PROVIDER_NOT_CONFIGURED",
      message: "注文受付メールの配信サービスが設定されていません。",
      status: 503,
    });
  }

  throw new AppError({
    code: "ORDER_CONFIRMATION_EMAIL_PROVIDER_MODE_INVALID",
    message: "注文受付メール配信サービスの選択が正しくありません。",
    status: 503,
  });
}

function parseFakeScenario(
  value: string | undefined,
): FakeOrderConfirmationEmailScenario {
  const scenario = value ?? "success";
  if (scenario === "success" || scenario === "provider_unavailable") {
    return scenario;
  }
  throw new AppError({
    code: "FAKE_EMAIL_SCENARIO_INVALID",
    message: "Fakeメール配信のシナリオが正しくありません。",
    status: 503,
  });
}
