import Stripe from "stripe";
import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";
import type {
  CreatedPaymentCheckout,
  CreatePaymentCheckoutInput,
  PaymentCheckoutProvider,
} from "@/server/checkouts/payment-checkout-provider";
import type { StripeCheckoutEnv } from "./stripe-env";

const checkoutSessionSchema = z
  .object({
    id: z
      .string()
      .regex(/^cs_(?:test|live)_[A-Za-z0-9_]+$/)
      .max(255),
    url: z.url().nullable(),
  })
  .passthrough();

export interface StripeCheckoutGateway {
  create(
    params: Stripe.Checkout.SessionCreateParams,
    options: Stripe.RequestOptions,
  ): Promise<unknown>;
}

export class StripePaymentCheckoutProvider implements PaymentCheckoutProvider {
  readonly providerName = "stripe";

  constructor(
    private readonly appOrigin: string,
    private readonly sessions: StripeCheckoutGateway,
  ) {}

  async createCheckout(
    input: CreatePaymentCheckoutInput,
  ): Promise<CreatedPaymentCheckout> {
    let response: unknown;
    try {
      response = await this.sessions.create(
        {
          cancel_url: orderPageUrl(
            this.appOrigin,
            input.publicReference,
            "cancelled",
          ),
          client_reference_id: input.orderId,
          customer_email: input.customerEmail,
          line_items: [
            {
              price_data: {
                currency: input.currency.toLowerCase(),
                product_data: { name: "OrderFlow order" },
                unit_amount: input.amount,
              },
              quantity: 1,
            },
          ],
          metadata: paymentMetadata(input),
          mode: "payment",
          payment_intent_data: { metadata: paymentMetadata(input) },
          success_url: successUrl(this.appOrigin, input.publicReference),
        },
        { idempotencyKey: input.idempotencyKey },
      );
    } catch (cause) {
      throw new AppError({
        cause,
        code: "PAYMENT_PROVIDER_UNAVAILABLE",
        details: { operation: "create_checkout_session" },
        message: "決済サービスへ一時的に接続できません。",
        status: 503,
      });
    }

    const session = checkoutSessionSchema.safeParse(response);
    if (!session.success || !isAllowedCheckoutUrl(session.data.url)) {
      throw new AppError({
        code: "PAYMENT_PROVIDER_RESPONSE_INVALID",
        details: { operation: "create_checkout_session" },
        message: "決済サービスから無効な応答を受け取りました。",
        status: 503,
      });
    }

    return {
      providerCheckoutId: session.data.id,
      redirectUrl: session.data.url,
    };
  }
}

export function createStripePaymentCheckoutProvider(
  env: StripeCheckoutEnv,
  appOrigin: string,
): StripePaymentCheckoutProvider {
  const stripe = new Stripe(env.STRIPE_SECRET_KEY, {
    maxNetworkRetries: 2,
    timeout: 10_000,
  });
  return new StripePaymentCheckoutProvider(appOrigin, stripe.checkout.sessions);
}

function paymentMetadata(
  input: CreatePaymentCheckoutInput,
): Record<string, string> {
  return {
    order_id: input.orderId,
    payment_id: input.paymentId,
  };
}

function orderPageUrl(
  appOrigin: string,
  publicReference: string,
  payment: "cancelled" | "complete",
): string {
  const url = new URL(
    `/orders/${encodeURIComponent(publicReference)}`,
    appOrigin,
  );
  url.searchParams.set("payment", payment);
  return url.toString();
}

function successUrl(appOrigin: string, publicReference: string): string {
  return `${orderPageUrl(appOrigin, publicReference, "complete")}&session_id={CHECKOUT_SESSION_ID}`;
}

function isAllowedCheckoutUrl(value: string | null): value is string {
  if (value === null) return false;
  const url = new URL(value);
  return (
    url.protocol === "https:" &&
    url.username === "" &&
    url.password === "" &&
    url.hostname === "checkout.stripe.com"
  );
}
