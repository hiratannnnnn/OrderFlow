import { randomUUID } from "node:crypto";
import { AppError } from "@/lib/errors/app-error";
import type {
  DeliveryQuoteProvider,
  DeliveryQuoteProviderInput,
  DeliveryQuoteProviderResult,
} from "@/server/delivery-quotes/delivery-quote-provider";

export const FAKE_DELIVERY_QUOTE_SCENARIOS = [
  "success",
  "unserviceable",
  "provider_unavailable",
  "expired",
] as const;

export type FakeDeliveryQuoteScenario =
  (typeof FAKE_DELIVERY_QUOTE_SCENARIOS)[number];

type FakeDeliveryQuoteProviderOptions = Readonly<{
  createId?: () => string;
  now?: () => Date;
  scenario?: FakeDeliveryQuoteScenario;
}>;

const DEVELOPMENT_DELIVERY_FEES = new Map([
  ["まぼろし町1-1", 450],
  ["まぼろし町2-2", 850],
  ["おとぎ町3-3", 1_350],
]);

/**
 * Local-only fixture based on the Uber Direct quote contract confirmed on
 * 2026-08-26. It does not reproduce Uber authentication, geocoding, or real
 * pricing. Three explicit fictional-address markers return deterministic fees
 * so developers can exercise changing totals without implying distance math.
 */
export class FakeDeliveryQuoteProvider implements DeliveryQuoteProvider {
  readonly providerName = "fake_delivery";
  private readonly createId: () => string;
  private readonly now: () => Date;
  private readonly scenario: FakeDeliveryQuoteScenario;

  constructor(options: FakeDeliveryQuoteProviderOptions = {}) {
    this.createId = options.createId ?? randomUUID;
    this.now = options.now ?? (() => new Date());
    this.scenario = options.scenario ?? "success";
  }

  async createQuote(
    input: DeliveryQuoteProviderInput,
  ): Promise<DeliveryQuoteProviderResult> {
    if (this.scenario === "unserviceable") {
      throw new AppError({
        code: "DELIVERY_QUOTE_UNAVAILABLE",
        message: "指定された配送先の見積もりを取得できませんでした。",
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
    const quotedAt =
      this.scenario === "expired" ? new Date(now.getTime() - 16 * 60_000) : now;
    const expiresAt =
      this.scenario === "expired"
        ? new Date(now.getTime() - 60_000)
        : new Date(now.getTime() + 15 * 60_000);

    return {
      amount:
        DEVELOPMENT_DELIVERY_FEES.get(
          input.dropoffAddress.streetAddress[0] ?? "",
        ) ?? 850,
      currency: "JPY",
      expiresAt,
      providerQuoteId: `dqt_fake_${this.createId().replaceAll("-", "")}`,
      quotedAt,
    };
  }
}
