import { createHash } from "node:crypto";

export function hashWebhookPayload(rawBody: string | Uint8Array): string {
  return createHash("sha256").update(rawBody).digest("base64url");
}

export type WebhookApplyDecision = "duplicate" | "stale" | "apply";

export function decideWebhookApplication(options: {
  alreadyProcessed: boolean;
  currentOccurredAt?: Date;
  incomingOccurredAt: Date;
}): WebhookApplyDecision {
  if (options.alreadyProcessed) return "duplicate";
  if (
    options.currentOccurredAt !== undefined &&
    options.incomingOccurredAt.getTime() < options.currentOccurredAt.getTime()
  ) {
    return "stale";
  }

  return "apply";
}

export type VerifiedWebhookEvent = Readonly<{
  eventId: string;
  eventType: string;
  occurredAt: Date;
  payloadHash: string;
  provider: string;
}>;

export interface WebhookVerifier {
  verify(rawBody: Uint8Array, headers: Headers): Promise<VerifiedWebhookEvent>;
}
