const MILLISECONDS_PER_MINUTE = 60_000;

export type OrderAcceptanceRule = Readonly<{
  id: string;
  leadTimeMinMinutes: number;
  leadTimeMaxMinutes: number | null;
  maxTotalQuantity: number | null;
}>;

export type OrderAcceptanceResult =
  | Readonly<{
      kind: "accepted";
      ruleSnapshot: OrderAcceptanceRule;
    }>
  | Readonly<{
      kind: "rejected";
      reason: "lead_time_not_accepted";
    }>
  | Readonly<{
      kind: "rejected";
      reason: "quantity_limit_exceeded";
      maxTotalQuantity: number;
    }>;

export function evaluateOrderAcceptance(input: {
  now: Date;
  requestedDeliveryAt: Date;
  rules: readonly OrderAcceptanceRule[];
  totalQuantity: number;
}): OrderAcceptanceResult {
  assertValidDate(input.now, "now");
  assertValidDate(input.requestedDeliveryAt, "requestedDeliveryAt");
  assertPositiveInteger(input.totalQuantity, "totalQuantity");

  const leadTimeMinutes =
    (input.requestedDeliveryAt.getTime() - input.now.getTime()) /
    MILLISECONDS_PER_MINUTE;
  const rule = input.rules.find((candidate) => {
    assertValidRule(candidate);
    return (
      leadTimeMinutes >= candidate.leadTimeMinMinutes &&
      (candidate.leadTimeMaxMinutes === null ||
        leadTimeMinutes < candidate.leadTimeMaxMinutes)
    );
  });

  if (rule === undefined) {
    return { kind: "rejected", reason: "lead_time_not_accepted" };
  }
  if (
    rule.maxTotalQuantity !== null &&
    input.totalQuantity > rule.maxTotalQuantity
  ) {
    return {
      kind: "rejected",
      maxTotalQuantity: rule.maxTotalQuantity,
      reason: "quantity_limit_exceeded",
    };
  }

  return {
    kind: "accepted",
    ruleSnapshot: { ...rule },
  };
}

function assertValidRule(rule: OrderAcceptanceRule): void {
  if (rule.id.length === 0) throw new TypeError("rule id must not be empty");
  assertNonNegativeInteger(rule.leadTimeMinMinutes, "leadTimeMinMinutes");
  if (rule.leadTimeMaxMinutes !== null) {
    assertPositiveInteger(rule.leadTimeMaxMinutes, "leadTimeMaxMinutes");
    if (rule.leadTimeMaxMinutes <= rule.leadTimeMinMinutes) {
      throw new TypeError(
        "leadTimeMaxMinutes must be greater than the minimum",
      );
    }
  }
  if (rule.maxTotalQuantity !== null) {
    assertPositiveInteger(rule.maxTotalQuantity, "maxTotalQuantity");
  }
}

function assertValidDate(value: Date, name: string): void {
  if (!Number.isFinite(value.getTime())) {
    throw new TypeError(`${name} must be a valid date`);
  }
}

function assertPositiveInteger(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new TypeError(`${name} must be a positive safe integer`);
  }
}

function assertNonNegativeInteger(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new TypeError(`${name} must be a non-negative safe integer`);
  }
}
