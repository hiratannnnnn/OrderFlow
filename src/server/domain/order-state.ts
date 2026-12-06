export const ORDER_STATUSES = [
  "pending_payment",
  "confirmed",
  "completed",
  "cancelled",
  "problem",
] as const;

export const PREPARATION_STATUSES = [
  "not_started",
  "preparing",
  "ready",
] as const;

export const PAYMENT_STATUSES = [
  "pending",
  "paid",
  "failed",
  "refunded",
  "partially_refunded",
] as const;

export const DELIVERY_STATUSES = [
  "not_requested",
  "delivery_requested",
  "courier_assigned",
  "pickup_in_progress",
  "picked_up",
  "delivering",
  "delivered",
  "failed",
  "cancelled",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];
export type PreparationStatus = (typeof PREPARATION_STATUSES)[number];
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

type StateEntity = "order" | "payment" | "preparation";
type TransitionReason = "invalid_transition" | "prerequisite_not_met";

export class StateTransitionError extends Error {
  readonly code = "INVALID_STATE_TRANSITION";
  readonly entity: StateEntity;
  readonly currentState: string;
  readonly targetState: string;
  readonly reason: TransitionReason;
  readonly missingPrerequisites: readonly string[];

  constructor(options: {
    entity: StateEntity;
    currentState: string;
    targetState: string;
    reason: TransitionReason;
    missingPrerequisites?: readonly string[];
  }) {
    const missingPrerequisites = options.missingPrerequisites ?? [];
    const suffix =
      missingPrerequisites.length === 0
        ? ""
        : `; missing ${missingPrerequisites.join(", ")}`;
    super(
      `Cannot transition ${options.entity} from ${options.currentState} to ${options.targetState}${suffix}`,
    );
    this.name = "StateTransitionError";
    this.entity = options.entity;
    this.currentState = options.currentState;
    this.targetState = options.targetState;
    this.reason = options.reason;
    this.missingPrerequisites = [...missingPrerequisites];
  }
}

export function transitionPreparation(input: {
  currentPreparationStatus: PreparationStatus;
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  targetPreparationStatus: PreparationStatus;
}): PreparationStatus {
  const current = input.currentPreparationStatus;
  const target = input.targetPreparationStatus;
  if (current === target) return current;
  if (
    !(
      (current === "not_started" && target === "preparing") ||
      (current === "preparing" && target === "ready")
    )
  ) {
    throw invalidTransition("preparation", current, target);
  }

  const missingPrerequisites: string[] = [];
  if (input.orderStatus !== "confirmed") {
    missingPrerequisites.push("order:confirmed");
  }
  if (input.paymentStatus !== "paid") {
    missingPrerequisites.push("payment:paid");
  }
  if (missingPrerequisites.length > 0) {
    throw unmetPrerequisites(
      "preparation",
      current,
      target,
      missingPrerequisites,
    );
  }

  return target;
}

export type PaymentOutcome = Extract<PaymentStatus, "paid" | "failed">;

export function applyPaymentOutcome(
  current: PaymentStatus,
  outcome: PaymentOutcome,
): PaymentStatus {
  if (current === outcome) return current;
  if (current === "pending") return outcome;

  throw invalidTransition("payment", current, outcome);
}

export function confirmOrder(input: {
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
}): OrderStatus {
  if (
    input.orderStatus !== "pending_payment" &&
    input.orderStatus !== "confirmed" &&
    input.orderStatus !== "completed"
  ) {
    throw invalidTransition("order", input.orderStatus, "confirmed");
  }
  if (input.paymentStatus !== "paid") {
    throw unmetPrerequisites("order", input.orderStatus, "confirmed", [
      "payment:paid",
    ]);
  }
  if (input.orderStatus === "pending_payment") return "confirmed";

  return input.orderStatus;
}

export function completeOrder(input: {
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  preparationStatus: PreparationStatus;
  deliveryStatus: DeliveryStatus;
}): OrderStatus {
  if (input.orderStatus === "completed") return "completed";
  if (input.orderStatus !== "confirmed") {
    throw invalidTransition("order", input.orderStatus, "completed");
  }

  const missingPrerequisites: string[] = [];
  if (input.paymentStatus !== "paid") {
    missingPrerequisites.push("payment:paid");
  }
  if (input.preparationStatus !== "ready") {
    missingPrerequisites.push("preparation:ready");
  }
  if (input.deliveryStatus !== "delivered") {
    missingPrerequisites.push("delivery:delivered");
  }
  if (missingPrerequisites.length > 0) {
    throw unmetPrerequisites(
      "order",
      input.orderStatus,
      "completed",
      missingPrerequisites,
    );
  }

  return "completed";
}

function invalidTransition(
  entity: StateEntity,
  currentState: string,
  targetState: string,
): StateTransitionError {
  return new StateTransitionError({
    currentState,
    entity,
    reason: "invalid_transition",
    targetState,
  });
}

function unmetPrerequisites(
  entity: StateEntity,
  currentState: string,
  targetState: string,
  missingPrerequisites: readonly string[],
): StateTransitionError {
  return new StateTransitionError({
    currentState,
    entity,
    missingPrerequisites,
    reason: "prerequisite_not_met",
    targetState,
  });
}
