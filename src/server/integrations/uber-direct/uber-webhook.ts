import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";
import { hashWebhookPayload } from "@/server/webhooks/webhook-event";

const deliveryStatusSchema = z.enum([
  "SCHEDULED",
  "EN_ROUTE_TO_PICKUP",
  "ARRIVED_AT_PICKUP",
  "EN_ROUTE_TO_DROPOFF",
  "ARRIVED_AT_DROPOFF",
  "COMPLETED",
  "FAILED",
]);

const baseEventSchema = z
  .object({
    event_id: z.uuid(),
    event_time: z.number().int().nonnegative(),
    event_type: z.string().min(1).max(150),
    meta: z.unknown(),
  })
  .passthrough();

const deliveryStatusEventSchema = baseEventSchema.extend({
  event_type: z.literal("dapi.status_changed"),
  meta: z
    .object({
      external_order_id: z.uuid(),
      is_returning: z.boolean(),
      order_id: z.string().min(1).max(255),
      status: deliveryStatusSchema,
    })
    .passthrough(),
});

export type VerifiedUberWebhookEvent =
  | Readonly<{
      eventId: string;
      eventType: string;
      kind: "ignored";
      occurredAt: Date;
      payloadHash: string;
    }>
  | Readonly<{
      eventId: string;
      eventType: "dapi.status_changed";
      externalId: string;
      isReturning: boolean;
      kind: "delivery_status";
      occurredAt: Date;
      payloadHash: string;
      providerDeliveryId: string;
      providerStatus: z.infer<typeof deliveryStatusSchema>;
    }>;

export class UberWebhookVerifier {
  constructor(private readonly signingKey: string) {}

  verify(rawBody: Uint8Array, headers: Headers): VerifiedUberWebhookEvent {
    const signature =
      headers.get("x-uber-signature") ?? headers.get("x-postmates-signature");
    if (signature === null || !/^[0-9a-f]{64}$/i.test(signature)) {
      throw signatureInvalid();
    }

    const expected = createHmac("sha256", this.signingKey)
      .update(rawBody)
      .digest();
    const supplied = Buffer.from(signature, "hex");
    if (supplied.byteLength !== expected.byteLength) throw signatureInvalid();
    if (!timingSafeEqual(expected, supplied)) throw signatureInvalid();

    let candidate: unknown;
    try {
      candidate = JSON.parse(
        new TextDecoder("utf-8", { fatal: true }).decode(rawBody),
      );
    } catch (cause) {
      throw eventInvalid(cause);
    }
    const event = baseEventSchema.safeParse(candidate);
    if (!event.success) throw eventInvalid(event.error);

    const occurredAt = new Date(event.data.event_time);
    if (!Number.isFinite(occurredAt.getTime())) throw eventInvalid();
    const payloadHash = hashWebhookPayload(rawBody);
    if (event.data.event_type !== "dapi.status_changed") {
      return {
        eventId: event.data.event_id,
        eventType: event.data.event_type,
        kind: "ignored",
        occurredAt,
        payloadHash,
      };
    }

    const deliveryEvent = deliveryStatusEventSchema.safeParse(candidate);
    if (!deliveryEvent.success) throw eventInvalid(deliveryEvent.error);
    return {
      eventId: deliveryEvent.data.event_id,
      eventType: deliveryEvent.data.event_type,
      externalId: deliveryEvent.data.meta.external_order_id,
      isReturning: deliveryEvent.data.meta.is_returning,
      kind: "delivery_status",
      occurredAt,
      payloadHash,
      providerDeliveryId: deliveryEvent.data.meta.order_id,
      providerStatus: deliveryEvent.data.meta.status,
    };
  }
}

function signatureInvalid(cause?: unknown): AppError {
  return new AppError({
    cause,
    code: "UBER_WEBHOOK_SIGNATURE_INVALID",
    message: "Webhook署名が正しくありません。",
    status: 400,
  });
}

function eventInvalid(cause?: unknown): AppError {
  return new AppError({
    cause,
    code: "UBER_WEBHOOK_EVENT_INVALID",
    message: "Webhookイベントが正しくありません。",
    status: 400,
  });
}
