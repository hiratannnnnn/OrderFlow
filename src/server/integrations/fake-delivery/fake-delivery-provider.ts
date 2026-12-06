import { AppError } from "@/lib/errors/app-error";
import type {
  DeliveryProvider,
  DeliveryProviderInput,
  DeliveryProviderResult,
} from "@/server/deliveries/delivery-provider";

export const FAKE_DELIVERY_SCENARIOS = [
  "success",
  "rejected",
  "provider_unavailable",
] as const;

export type FakeDeliveryScenario = (typeof FAKE_DELIVERY_SCENARIOS)[number];

type Options = Readonly<{
  now?: () => Date;
  scenario?: FakeDeliveryScenario;
}>;

/**
 * Development-only delivery creation fixture. The stable external ID models
 * provider deduplication without pretending to dispatch a real courier.
 */
export class FakeDeliveryProvider implements DeliveryProvider {
  readonly providerName = "fake_delivery";
  private readonly now: () => Date;
  private readonly scenario: FakeDeliveryScenario;

  constructor(options: Options = {}) {
    this.now = options.now ?? (() => new Date());
    this.scenario = options.scenario ?? "success";
  }

  async createDelivery(
    input: DeliveryProviderInput,
  ): Promise<DeliveryProviderResult> {
    if (this.scenario === "rejected") {
      throw new AppError({
        code: "DELIVERY_REQUEST_REJECTED",
        message: "配送サービスに依頼を受け付けてもらえませんでした。",
        status: 422,
      });
    }
    if (this.scenario === "provider_unavailable") {
      throw new AppError({
        code: "DELIVERY_PROVIDER_UNAVAILABLE",
        message: "配送サービスへ一時的に接続できません。",
        status: 503,
      });
    }

    const now = this.now();
    return {
      currency: "JPY",
      deliveryFee: 850,
      estimatedDropoffAt: new Date(now.getTime() + 45 * 60_000),
      estimatedPickupAt: new Date(now.getTime() + 20 * 60_000),
      providerDeliveryId: `del_fake_${input.externalId.replaceAll("-", "")}`,
      providerQuoteId: input.providerQuoteId,
    };
  }
}
