import { createHash } from "node:crypto";
import type {
  CreatedPaymentCheckout,
  CreatePaymentCheckoutInput,
  PaymentCheckoutProvider,
} from "@/server/checkouts/payment-checkout-provider";

export class FakePaymentCheckoutProvider implements PaymentCheckoutProvider {
  readonly providerName = "fake_payment";

  constructor(private readonly appOrigin: string) {}

  async createCheckout(
    input: CreatePaymentCheckoutInput,
  ): Promise<CreatedPaymentCheckout> {
    const providerCheckoutId = `cs_fake_${createHash("sha256")
      .update(input.idempotencyKey)
      .digest("hex")
      .slice(0, 32)}`;
    const redirectUrl = new URL(
      `/orders/${encodeURIComponent(input.publicReference)}/fake-payment`,
      this.appOrigin,
    );
    redirectUrl.searchParams.set("session_id", providerCheckoutId);

    return { providerCheckoutId, redirectUrl: redirectUrl.toString() };
  }
}
