import { describe, expect, it } from "vitest";
import { decideWebhookApplication, hashWebhookPayload } from "./webhook-event";

describe("webhook event handling", () => {
  it("detects duplicate and stale events", () => {
    const current = new Date("2026-08-20T01:00:00.000Z");

    expect(
      decideWebhookApplication({
        alreadyProcessed: true,
        incomingOccurredAt: current,
      }),
    ).toBe("duplicate");
    expect(
      decideWebhookApplication({
        alreadyProcessed: false,
        currentOccurredAt: current,
        incomingOccurredAt: new Date("2026-08-20T00:59:59.000Z"),
      }),
    ).toBe("stale");
  });

  it("hashes the exact verified payload without retaining it", () => {
    expect(hashWebhookPayload("first")).not.toBe(hashWebhookPayload("second"));
  });
});
