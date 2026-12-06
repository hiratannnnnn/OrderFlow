import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { AppError } from "@/lib/errors/app-error";
import { parseUberWebhookEnv } from "./uber-webhook-env";
import { UberWebhookVerifier } from "./uber-webhook";

const signingKey = "uber-webhook-test-key-32-bytes";
const eventId = "d1122602-45c4-4851-a91e-b35354a233b7";
const externalId = "75000000-0000-4000-8000-000000000001";

function payload(changes: Record<string, unknown> = {}): string {
  return JSON.stringify({
    event_id: eventId,
    event_time: 1_596_640_612_953,
    event_type: "dapi.status_changed",
    meta: {
      external_order_id: externalId,
      is_returning: false,
      order_id: "del_external_1",
      status: "SCHEDULED",
    },
    resource_href:
      "https://api.uber.com/v1/customers/example/deliveries/del_external_1",
    ...changes,
  });
}

function signedHeaders(rawBody: string, header = "x-uber-signature"): Headers {
  return new Headers({
    [header]: createHmac("sha256", signingKey).update(rawBody).digest("hex"),
  });
}

describe("UberWebhookVerifier", () => {
  it("verifies the exact raw bytes and maps a delivery status event", () => {
    const rawBody = payload();
    const verifier = new UberWebhookVerifier(signingKey);

    expect(
      verifier.verify(
        new TextEncoder().encode(rawBody),
        signedHeaders(rawBody),
      ),
    ).toMatchObject({
      eventId,
      eventType: "dapi.status_changed",
      externalId,
      isReturning: false,
      kind: "delivery_status",
      occurredAt: new Date(1_596_640_612_953),
      providerDeliveryId: "del_external_1",
      providerStatus: "SCHEDULED",
    });
  });

  it("preserves escaped JSON bytes until after signature verification", () => {
    const rawBody = payload().replace("del_external_1", "del_\\u0026_external");
    const verifier = new UberWebhookVerifier(signingKey);

    expect(
      verifier.verify(
        new TextEncoder().encode(rawBody),
        signedHeaders(rawBody),
      ),
    ).toMatchObject({ providerDeliveryId: "del_&_external" });
    expect(() =>
      verifier.verify(
        new TextEncoder().encode(rawBody.replace("\\u0026", "&")),
        signedHeaders(rawBody),
      ),
    ).toThrowError(
      expect.objectContaining({ code: "UBER_WEBHOOK_SIGNATURE_INVALID" }),
    );
  });

  it("accepts the documented Postmates signature header fallback", () => {
    const rawBody = payload();
    const verifier = new UberWebhookVerifier(signingKey);

    expect(
      verifier.verify(
        new TextEncoder().encode(rawBody),
        signedHeaders(rawBody, "x-postmates-signature"),
      ),
    ).toMatchObject({ eventId });
  });

  it.each([null, "", "abc", "0".repeat(64)])(
    "rejects a missing, malformed, or incorrect signature",
    (signature) => {
      const rawBody = payload();
      const headers = new Headers();
      if (signature !== null) headers.set("x-uber-signature", signature);
      const verifier = new UberWebhookVerifier(signingKey);

      expect(() =>
        verifier.verify(new TextEncoder().encode(rawBody), headers),
      ).toThrowError(
        expect.objectContaining({
          code: "UBER_WEBHOOK_SIGNATURE_INVALID",
          message: expect.not.stringContaining(signingKey),
          status: 400,
        }) as AppError,
      );
    },
  );

  it("acknowledges a validly signed unknown event without treating it as delivery state", () => {
    const rawBody = payload({ event_type: "event.courier_update" });
    const verifier = new UberWebhookVerifier(signingKey);

    expect(
      verifier.verify(
        new TextEncoder().encode(rawBody),
        signedHeaders(rawBody),
      ),
    ).toMatchObject({
      eventId,
      eventType: "event.courier_update",
      kind: "ignored",
    });
  });

  it.each([
    { event_id: "not-a-uuid" },
    { event_time: -1 },
    {
      meta: {
        external_order_id: "attacker",
        is_returning: false,
        order_id: "del_1",
        status: "SCHEDULED",
      },
    },
    {
      meta: {
        external_order_id: externalId,
        is_returning: false,
        order_id: "del_1",
        status: "CANCELLED",
      },
    },
  ])("rejects malformed signed delivery events", (changes) => {
    const rawBody = payload(changes);
    const verifier = new UberWebhookVerifier(signingKey);

    expect(() =>
      verifier.verify(
        new TextEncoder().encode(rawBody),
        signedHeaders(rawBody),
      ),
    ).toThrowError(
      expect.objectContaining({
        code: "UBER_WEBHOOK_EVENT_INVALID",
        status: 400,
      }) as AppError,
    );
  });

  it("rejects signed invalid JSON", () => {
    const rawBody = "{not-json";
    const verifier = new UberWebhookVerifier(signingKey);
    expect(() =>
      verifier.verify(
        new TextEncoder().encode(rawBody),
        signedHeaders(rawBody),
      ),
    ).toThrowError(
      expect.objectContaining({ code: "UBER_WEBHOOK_EVENT_INVALID" }),
    );
  });

  it("rejects signed bytes that are not valid UTF-8", () => {
    const rawBody = new Uint8Array([0x7b, 0xff, 0x7d]);
    const signature = createHmac("sha256", signingKey)
      .update(rawBody)
      .digest("hex");
    const verifier = new UberWebhookVerifier(signingKey);

    expect(() =>
      verifier.verify(rawBody, new Headers({ "x-uber-signature": signature })),
    ).toThrowError(
      expect.objectContaining({ code: "UBER_WEBHOOK_EVENT_INVALID" }),
    );
  });
});

describe("Uber webhook environment", () => {
  it("requires a separate signing key without exposing its value", () => {
    const secret = "short";
    expect(() =>
      parseUberWebhookEnv({ UBER_DIRECT_WEBHOOK_SIGNING_KEY: secret }),
    ).toThrowError(
      expect.objectContaining({
        code: "DELIVERY_WEBHOOK_NOT_CONFIGURED",
        message: expect.not.stringContaining(secret),
      }),
    );
  });
});
