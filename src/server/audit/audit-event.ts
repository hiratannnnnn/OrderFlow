import type { SystemAuditActor } from "./audit-actor";

const SENSITIVE_KEY =
  /(address|authorization|card|cvc|cvv|email|password|phone|secret|token)/i;

type AuditEventBase = Readonly<{
  action: string;
  metadata: Readonly<Record<string, unknown>>;
  requestId: string;
  resourceId: string | null;
  resourceType: string;
  storeId: string | null;
  tenantId: string | null;
}>;

export type AuditEvent = AuditEventBase &
  (
    | Readonly<{
        actorKind: "user";
        actorUserId: string;
        systemActor: null;
      }>
    | Readonly<{
        actorKind: "cron" | "system" | "webhook";
        actorUserId: null;
        systemActor: SystemAuditActor;
      }>
  );

export function assertSafeAuditMetadata(
  value: Readonly<Record<string, unknown>>,
): void {
  inspectObject(value);
}

function inspectObject(value: Readonly<Record<string, unknown>>): void {
  for (const [key, nestedValue] of Object.entries(value)) {
    if (SENSITIVE_KEY.test(key)) {
      throw new TypeError(
        `Sensitive audit metadata key is not allowed: ${key}`,
      );
    }
    if (isPlainObject(nestedValue)) inspectObject(nestedValue);
  }
}

function isPlainObject(
  value: unknown,
): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
