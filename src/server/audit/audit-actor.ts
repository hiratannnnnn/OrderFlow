const SYSTEM_AUDIT_ACTOR_PATTERN =
  /^(cron|system|webhook):[a-z][a-z0-9_]{1,49}$/;

export type SystemAuditActor = `${"cron" | "system" | "webhook"}:${string}`;

export function assertSystemAuditActor(
  value: string,
): asserts value is SystemAuditActor {
  if (!SYSTEM_AUDIT_ACTOR_PATTERN.test(value)) {
    throw new TypeError("systemActor must be a namespaced audit identity");
  }
}
