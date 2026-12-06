import { describe, expect, it } from "vitest";
import { evaluateOrderAcceptance } from "./order-acceptance";

const now = new Date("2026-08-24T00:00:00.000Z");
const rules = [
  {
    id: "one-hour",
    leadTimeMinMinutes: 60,
    leadTimeMaxMinutes: 24 * 60,
    maxTotalQuantity: 30,
  },
  {
    id: "one-day",
    leadTimeMinMinutes: 24 * 60,
    leadTimeMaxMinutes: 48 * 60,
    maxTotalQuantity: 80,
  },
  {
    id: "two-days",
    leadTimeMinMinutes: 48 * 60,
    leadTimeMaxMinutes: null,
    maxTotalQuantity: null,
  },
] as const;

function requestedIn(minutes: number): Date {
  return new Date(now.getTime() + minutes * 60_000);
}

describe("evaluateOrderAcceptance", () => {
  it("rejects delivery requested less than 60 minutes ahead", () => {
    expect(
      evaluateOrderAcceptance({
        now,
        requestedDeliveryAt: requestedIn(59),
        rules,
        totalQuantity: 1,
      }),
    ).toEqual({ kind: "rejected", reason: "lead_time_not_accepted" });
  });

  it("accepts the exact 60 minute and 30 item boundary", () => {
    expect(
      evaluateOrderAcceptance({
        now,
        requestedDeliveryAt: requestedIn(60),
        rules,
        totalQuantity: 30,
      }),
    ).toEqual({
      kind: "accepted",
      ruleSnapshot: {
        id: "one-hour",
        leadTimeMaxMinutes: 1440,
        leadTimeMinMinutes: 60,
        maxTotalQuantity: 30,
      },
    });
  });

  it("routes 31 items inside 24 hours to consultation", () => {
    expect(
      evaluateOrderAcceptance({
        now,
        requestedDeliveryAt: requestedIn(60),
        rules,
        totalQuantity: 31,
      }),
    ).toEqual({
      kind: "rejected",
      maxTotalQuantity: 30,
      reason: "quantity_limit_exceeded",
    });
  });

  it("uses the next rule at exactly 24 hours", () => {
    expect(
      evaluateOrderAcceptance({
        now,
        requestedDeliveryAt: requestedIn(24 * 60),
        rules,
        totalQuantity: 80,
      }).kind,
    ).toBe("accepted");
  });

  it("rejects 81 items before 48 hours", () => {
    expect(
      evaluateOrderAcceptance({
        now,
        requestedDeliveryAt: requestedIn(47 * 60),
        rules,
        totalQuantity: 81,
      }),
    ).toMatchObject({
      kind: "rejected",
      maxTotalQuantity: 80,
      reason: "quantity_limit_exceeded",
    });
  });

  it("has no system quantity limit from exactly 48 hours", () => {
    expect(
      evaluateOrderAcceptance({
        now,
        requestedDeliveryAt: requestedIn(48 * 60),
        rules,
        totalQuantity: 10_000,
      }).kind,
    ).toBe("accepted");
  });

  it("rejects invalid quantities and dates before evaluating rules", () => {
    expect(() =>
      evaluateOrderAcceptance({
        now,
        requestedDeliveryAt: requestedIn(60),
        rules,
        totalQuantity: 0,
      }),
    ).toThrow(TypeError);
    expect(() =>
      evaluateOrderAcceptance({
        now,
        requestedDeliveryAt: new Date("invalid"),
        rules,
        totalQuantity: 1,
      }),
    ).toThrow(TypeError);
  });
});
