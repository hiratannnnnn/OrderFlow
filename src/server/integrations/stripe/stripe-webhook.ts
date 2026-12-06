import Stripe from "stripe";
import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";
import { hashWebhookPayload } from "@/server/webhooks/webhook-event";
import type { StripeWebhookEnv } from "./stripe-env";

const supportedEventTypeSchema = z.enum([
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "checkout.session.expired",
]);

const baseEventSchema = z
  .object({
    created: z.number().int().nonnegative(),
    data: z.object({ object: z.unknown() }).passthrough(),
    id: z
      .string()
      .regex(/^evt_[A-Za-z0-9_]+$/)
      .max(255),
    type: z.string().min(1).max(150),
  })
  .passthrough();

const checkoutSessionSchema = z
  .object({
    amount_total: z.number().int().nonnegative(),
    client_reference_id: z.string().uuid(),
    currency: z
      .string()
      .length(3)
      .regex(/^[a-zA-Z]{3}$/),
    id: z
      .string()
      .regex(/^cs_(?:test|live)_[A-Za-z0-9_]+$/)
      .max(255),
    metadata: z
      .object({
        order_id: z.string().uuid(),
        payment_id: z.string().uuid(),
      })
      .passthrough(),
    object: z.literal("checkout.session"),
    payment_intent: z.union([
      z
        .string()
        .regex(/^pi_[A-Za-z0-9_]+$/)
        .max(255),
      z.object({
        id: z
          .string()
          .regex(/^pi_[A-Za-z0-9_]+$/)
          .max(255),
      }),
      z.null(),
    ]),
    payment_status: z.enum(["paid", "unpaid", "no_payment_required"]),
  })
  .passthrough();

export type StripeCheckoutEventType = z.infer<typeof supportedEventTypeSchema>;

export type VerifiedStripeWebhookEvent =
  | Readonly<{
      eventId: string;
      eventType: string;
      kind: "ignored";
      occurredAt: Date;
      payloadHash: string;
    }>
  | Readonly<{
      amount: number;
      currency: string;
      eventId: string;
      eventType: StripeCheckoutEventType;
      kind: "checkout";
      occurredAt: Date;
      orderId: string;
      outcome: "failed" | "ignored" | "paid";
      payloadHash: string;
      paymentId: string;
      paymentStatus: "no_payment_required" | "paid" | "unpaid";
      providerCheckoutId: string;
      providerPaymentId: string | null;
    }>;

export interface StripeWebhookGateway {
  constructEvent(
    payload: Uint8Array,
    signature: string,
    secret: string,
  ): unknown;
}

export class StripeWebhookVerifier {
  constructor(
    private readonly secret: string,
    private readonly gateway: StripeWebhookGateway = Stripe.webhooks,
  ) {}

  verify(rawBody: Uint8Array, headers: Headers): VerifiedStripeWebhookEvent {
    const signature = headers.get("stripe-signature");
    if (signature === null) throw signatureInvalid();

    let candidate: unknown;
    try {
      candidate = this.gateway.constructEvent(rawBody, signature, this.secret);
    } catch (cause) {
      throw signatureInvalid(cause);
    }

    const event = baseEventSchema.safeParse(candidate);
    if (!event.success) throw eventInvalid(event.error);

    const occurredAt = new Date(event.data.created * 1_000);
    const payloadHash = hashWebhookPayload(rawBody);
    const eventType = supportedEventTypeSchema.safeParse(event.data.type);
    if (!eventType.success) {
      return {
        eventId: event.data.id,
        eventType: event.data.type,
        kind: "ignored",
        occurredAt,
        payloadHash,
      };
    }

    const session = checkoutSessionSchema.safeParse(event.data.data.object);
    if (
      !session.success ||
      session.data.client_reference_id !== session.data.metadata.order_id
    ) {
      throw eventInvalid(session.success ? undefined : session.error);
    }

    const providerPaymentId =
      typeof session.data.payment_intent === "string"
        ? session.data.payment_intent
        : (session.data.payment_intent?.id ?? null);

    return {
      amount: session.data.amount_total,
      currency: session.data.currency.toUpperCase(),
      eventId: event.data.id,
      eventType: eventType.data,
      kind: "checkout",
      occurredAt,
      orderId: session.data.metadata.order_id,
      outcome: outcomeFor(eventType.data, session.data.payment_status),
      payloadHash,
      paymentId: session.data.metadata.payment_id,
      paymentStatus: session.data.payment_status,
      providerCheckoutId: session.data.id,
      providerPaymentId,
    };
  }
}

export function createStripeWebhookVerifier(
  env: StripeWebhookEnv,
): StripeWebhookVerifier {
  return new StripeWebhookVerifier(env.STRIPE_WEBHOOK_SECRET);
}

function outcomeFor(
  eventType: StripeCheckoutEventType,
  paymentStatus: "no_payment_required" | "paid" | "unpaid",
): "failed" | "ignored" | "paid" {
  if (eventType === "checkout.session.completed") {
    return paymentStatus === "unpaid" ? "ignored" : "paid";
  }
  if (eventType === "checkout.session.async_payment_succeeded") {
    if (paymentStatus !== "paid") throw eventInvalid();
    return "paid";
  }
  return "failed";
}

function signatureInvalid(cause?: unknown): AppError {
  return new AppError({
    cause,
    code: "STRIPE_WEBHOOK_SIGNATURE_INVALID",
    message: "Webhook署名が正しくありません。",
    status: 400,
  });
}

function eventInvalid(cause?: unknown): AppError {
  return new AppError({
    cause,
    code: "STRIPE_WEBHOOK_EVENT_INVALID",
    message: "Webhookイベントが正しくありません。",
    status: 400,
  });
}
