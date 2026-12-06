import { AppError } from "@/lib/errors/app-error";
import type { DeliveryProvider } from "@/server/deliveries/delivery-provider";
import {
  FAKE_DELIVERY_SCENARIOS,
  FakeDeliveryProvider,
  type FakeDeliveryScenario,
} from "./fake-delivery/fake-delivery-provider";
import { UberDirectClient } from "./uber-direct/uber-direct-client";
import { parseUberDirectEnv } from "./uber-direct/uber-direct-env";

type RuntimeEnvironment = Readonly<Record<string, string | undefined>>;

let provider: DeliveryProvider | undefined;

export function getDeliveryProvider(): DeliveryProvider {
  provider ??= createDeliveryProvider(process.env);
  return provider;
}

export function createDeliveryProvider(
  environment: RuntimeEnvironment,
): DeliveryProvider {
  const nodeEnv = environment.NODE_ENV ?? "development";
  const mode =
    environment.DELIVERY_PROVIDER ??
    environment.DELIVERY_QUOTE_PROVIDER ??
    (nodeEnv === "production" ? "uber_direct" : "fake");

  if (mode === "fake") {
    if (nodeEnv === "production") {
      throw configurationError(
        "FAKE_DELIVERY_PROVIDER_FORBIDDEN",
        "production環境ではFake配送サービスを利用できません。",
      );
    }
    const scenario = environment.FAKE_DELIVERY_SCENARIO ?? "success";
    if (!isFakeScenario(scenario)) {
      throw configurationError(
        "FAKE_DELIVERY_SCENARIO_INVALID",
        "Fake配送サービスのシナリオ設定が正しくありません。",
      );
    }
    return new FakeDeliveryProvider({ scenario });
  }

  if (mode === "uber_direct") {
    return new UberDirectClient(parseUberDirectEnv(environment));
  }

  throw configurationError(
    "DELIVERY_PROVIDER_MODE_INVALID",
    "配送サービスの選択が正しくありません。",
  );
}

function isFakeScenario(value: string): value is FakeDeliveryScenario {
  return (FAKE_DELIVERY_SCENARIOS as readonly string[]).includes(value);
}

function configurationError(code: string, message: string): AppError {
  return new AppError({ code, message, status: 503 });
}
