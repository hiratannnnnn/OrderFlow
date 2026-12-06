import { describe, expect, it } from "vitest";
import {
  applyPaymentOutcome,
  completeOrder,
  confirmOrder,
  DELIVERY_STATUSES,
  ORDER_STATUSES,
  PAYMENT_STATUSES,
  PREPARATION_STATUSES,
  StateTransitionError,
  transitionPreparation,
} from "./order-state";

describe("state vocabulary", () => {
  it("pins the vocabulary mirrored by the database constraints", () => {
    expect(ORDER_STATUSES).toEqual([
      "pending_payment",
      "confirmed",
      "completed",
      "cancelled",
      "problem",
    ]);
    expect(PREPARATION_STATUSES).toEqual(["not_started", "preparing", "ready"]);
    expect(PAYMENT_STATUSES).toEqual([
      "pending",
      "paid",
      "failed",
      "refunded",
      "partially_refunded",
    ]);
    expect(DELIVERY_STATUSES).toEqual([
      "not_requested",
      "delivery_requested",
      "courier_assigned",
      "pickup_in_progress",
      "picked_up",
      "delivering",
      "delivered",
      "failed",
      "cancelled",
    ]);
  });
});

describe("preparation transitions", () => {
  const eligibleOrder = {
    currentPreparationStatus: "not_started",
    orderStatus: "confirmed",
    paymentStatus: "paid",
    targetPreparationStatus: "preparing",
  } as const;

  it("moves through preparing and ready in order", () => {
    expect(transitionPreparation(eligibleOrder)).toBe("preparing");
    expect(
      transitionPreparation({
        ...eligibleOrder,
        currentPreparationStatus: "preparing",
        targetPreparationStatus: "ready",
      }),
    ).toBe("ready");
  });

  it("treats the same target state as an idempotent replay", () => {
    expect(
      transitionPreparation({
        currentPreparationStatus: "ready",
        orderStatus: "completed",
        paymentStatus: "paid",
        targetPreparationStatus: "ready",
      }),
    ).toBe("ready");
  });

  it("rejects skipped and backward transitions", () => {
    expect(() =>
      transitionPreparation({
        ...eligibleOrder,
        targetPreparationStatus: "ready",
      }),
    ).toThrow(StateTransitionError);
    expect(() =>
      transitionPreparation({
        ...eligibleOrder,
        currentPreparationStatus: "ready",
      }),
    ).toThrow(StateTransitionError);
  });

  it.each(["pending_payment", "cancelled", "problem", "completed"] as const)(
    "rejects preparation while the order is %s",
    (orderStatus) => {
      expect.assertions(2);
      try {
        transitionPreparation({ ...eligibleOrder, orderStatus });
      } catch (error) {
        expect(error).toBeInstanceOf(StateTransitionError);
        expect(error).toMatchObject({
          currentState: "not_started",
          entity: "preparation",
          missingPrerequisites: ["order:confirmed"],
          reason: "prerequisite_not_met",
          targetState: "preparing",
        });
      }
    },
  );

  it.each(["pending", "failed", "refunded", "partially_refunded"] as const)(
    "rejects preparation while payment is %s",
    (paymentStatus) => {
      expect.assertions(2);
      try {
        transitionPreparation({ ...eligibleOrder, paymentStatus });
      } catch (error) {
        expect(error).toBeInstanceOf(StateTransitionError);
        expect(error).toMatchObject({
          currentState: "not_started",
          entity: "preparation",
          missingPrerequisites: ["payment:paid"],
          reason: "prerequisite_not_met",
          targetState: "preparing",
        });
      }
    },
  );

  it("reports both missing cross-state prerequisites", () => {
    expect.assertions(2);
    try {
      transitionPreparation({
        ...eligibleOrder,
        orderStatus: "pending_payment",
        paymentStatus: "pending",
      });
    } catch (error) {
      expect(error).toBeInstanceOf(StateTransitionError);
      expect(error).toMatchObject({
        missingPrerequisites: ["order:confirmed", "payment:paid"],
        reason: "prerequisite_not_met",
      });
    }
  });
});

describe("payment outcomes", () => {
  it("records a verified success or failure from pending", () => {
    expect(applyPaymentOutcome("pending", "paid")).toBe("paid");
    expect(applyPaymentOutcome("pending", "failed")).toBe("failed");
  });

  it("is idempotent for a duplicate provider outcome", () => {
    expect(applyPaymentOutcome("paid", "paid")).toBe("paid");
    expect(applyPaymentOutcome("failed", "failed")).toBe("failed");
  });

  it("does not rewrite a completed payment attempt", () => {
    expect(() => applyPaymentOutcome("failed", "paid")).toThrow(
      StateTransitionError,
    );
    expect(() => applyPaymentOutcome("paid", "failed")).toThrow(
      StateTransitionError,
    );
    expect(() => applyPaymentOutcome("refunded", "paid")).toThrow(
      StateTransitionError,
    );
  });
});

describe("order confirmation", () => {
  it("confirms a pending order only after verified payment", () => {
    expect(
      confirmOrder({ orderStatus: "pending_payment", paymentStatus: "paid" }),
    ).toBe("confirmed");
  });

  it("is idempotent after the order has already advanced", () => {
    expect(
      confirmOrder({ orderStatus: "confirmed", paymentStatus: "paid" }),
    ).toBe("confirmed");
    expect(
      confirmOrder({ orderStatus: "completed", paymentStatus: "paid" }),
    ).toBe("completed");
  });

  it("reports the missing paid prerequisite without changing the order", () => {
    expect.assertions(2);
    try {
      confirmOrder({
        orderStatus: "pending_payment",
        paymentStatus: "pending",
      });
    } catch (error) {
      expect(error).toBeInstanceOf(StateTransitionError);
      expect(error).toMatchObject({
        currentState: "pending_payment",
        entity: "order",
        missingPrerequisites: ["payment:paid"],
        reason: "prerequisite_not_met",
        targetState: "confirmed",
      });
    }
  });

  it("does not invent recovery from cancelled or problem", () => {
    expect(() =>
      confirmOrder({ orderStatus: "cancelled", paymentStatus: "paid" }),
    ).toThrow(StateTransitionError);
    expect(() =>
      confirmOrder({ orderStatus: "problem", paymentStatus: "paid" }),
    ).toThrow(StateTransitionError);
  });
});

describe("order completion", () => {
  const readyToComplete = {
    deliveryStatus: "delivered",
    orderStatus: "confirmed",
    paymentStatus: "paid",
    preparationStatus: "ready",
  } as const;

  it("completes only a paid, ready, delivered confirmed order", () => {
    expect(completeOrder(readyToComplete)).toBe("completed");
  });

  it("is idempotent when completion is replayed", () => {
    expect(
      completeOrder({ ...readyToComplete, orderStatus: "completed" }),
    ).toBe("completed");
  });

  it("reports every unmet completion prerequisite", () => {
    expect.assertions(2);
    try {
      completeOrder({
        deliveryStatus: "delivering",
        orderStatus: "confirmed",
        paymentStatus: "pending",
        preparationStatus: "preparing",
      });
    } catch (error) {
      expect(error).toBeInstanceOf(StateTransitionError);
      expect(error).toMatchObject({
        currentState: "confirmed",
        entity: "order",
        missingPrerequisites: [
          "payment:paid",
          "preparation:ready",
          "delivery:delivered",
        ],
        reason: "prerequisite_not_met",
        targetState: "completed",
      });
    }
  });

  it("rejects completion from a state other than confirmed", () => {
    expect(() =>
      completeOrder({ ...readyToComplete, orderStatus: "pending_payment" }),
    ).toThrow(StateTransitionError);
    expect(() =>
      completeOrder({ ...readyToComplete, orderStatus: "problem" }),
    ).toThrow(StateTransitionError);
  });
});
