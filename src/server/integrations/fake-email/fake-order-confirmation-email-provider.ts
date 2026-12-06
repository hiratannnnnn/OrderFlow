import { createHash } from "node:crypto";
import { AppError } from "@/lib/errors/app-error";
import type {
  OrderConfirmationEmailProvider,
  SendOrderConfirmationEmailInput,
  SentOrderConfirmationEmail,
} from "@/server/order-confirmation/order-confirmation-email-provider";

export type FakeOrderConfirmationEmailScenario =
  | "success"
  | "provider_unavailable";

export class FakeOrderConfirmationEmailProvider
  implements OrderConfirmationEmailProvider
{
  readonly providerName = "fake_email";

  constructor(
    private readonly scenario: FakeOrderConfirmationEmailScenario = "success",
  ) {}

  async send(
    input: SendOrderConfirmationEmailInput,
  ): Promise<SentOrderConfirmationEmail> {
    if (this.scenario === "provider_unavailable") {
      throw new AppError({
        code: "EMAIL_PROVIDER_UNAVAILABLE",
        message: "メール配信サービスを一時的に利用できません。",
        status: 503,
      });
    }

    return {
      providerMessageId: `msg_fake_${createHash("sha256")
        .update(input.idempotencyKey)
        .digest("hex")
        .slice(0, 32)}`,
    };
  }
}
