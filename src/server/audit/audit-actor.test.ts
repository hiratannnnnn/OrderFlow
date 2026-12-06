import { describe, expect, it } from "vitest";
import { assertSystemAuditActor } from "./audit-actor";

describe("system audit actor", () => {
  it.each([
    "webhook:payment_provider",
    "webhook:delivery_provider",
    "cron:order_confirmation_worker",
    "system:fake_payment",
  ])("accepts a namespaced internal identity", (value) => {
    expect(() => assertSystemAuditActor(value)).not.toThrow();
  });

  it.each(["worker", "user:admin", "system:", "system:UPPERCASE"])(
    "rejects an ambiguous or unsupported identity",
    (value) => {
      expect(() => assertSystemAuditActor(value)).toThrow(TypeError);
    },
  );
});
