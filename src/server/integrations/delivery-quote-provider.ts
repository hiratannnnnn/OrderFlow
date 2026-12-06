import { AppError } from "@/lib/errors/app-error";
import type { DeliveryQuoteProvider } from "@/server/delivery-quotes/delivery-quote-provider";
import {
  FAKE_DELIVERY_QUOTE_SCENARIOS,
  FakeDeliveryQuoteProvider,
  type FakeDeliveryQuoteScenario,
} from "./fake-delivery/fake-delivery-quote-provider";
import { UberDirectClient } from "./uber-direct/uber-direct-client";
import { parseUberDirectEnv } from "./uber-direct/uber-direct-env";

type RuntimeEnvironment = Readonly<Record<string, string | undefined>>;

let provider: DeliveryQuoteProvider | undefined;

export function getDeliveryQuoteProvider(): DeliveryQuoteProvider {
  provider ??= createDeliveryQuoteProvider(process.env);
  return provider;
}

export function createDeliveryQuoteProvider(
  environment: RuntimeEnvironment,
): DeliveryQuoteProvider {
  const nodeEnv = environment.NODE_ENV ?? "development";
  const mode =
    environment.DELIVERY_QUOTE_PROVIDER ??
    (nodeEnv === "production" ? "uber_direct" : "fake");

  if (mode === "fake") {
    if (nodeEnv === "production") {
      throw providerConfigurationError(
        "FAKE_DELIVERY_PROVIDER_FORBIDDEN",
        "production環境ではFake配送サービスを利用できません。",
      );
    }

    const scenario = environment.FAKE_DELIVERY_QUOTE_SCENARIO ?? "success";
    if (!isFakeScenario(scenario)) {
      throw providerConfigurationError(
        "FAKE_DELIVERY_SCENARIO_INVALID",
        "Fake配送サービスのシナリオ設定が正しくありません。",
      );
    }
    return new FakeDeliveryQuoteProvider({ scenario });
  }

  if (mode === "uber_direct") {
    return new UberDirectClient(parseUberDirectEnv(environment));
  }

  throw providerConfigurationError(
    "DELIVERY_PROVIDER_MODE_INVALID",
    "配送サービスの選択が正しくありません。",
  );
}

function isFakeScenario(value: string): value is FakeDeliveryQuoteScenario {
  return (FAKE_DELIVERY_QUOTE_SCENARIOS as readonly string[]).includes(value);
}

function providerConfigurationError(code: string, message: string): AppError {
  return new AppError({ code, message, status: 503 });
}
