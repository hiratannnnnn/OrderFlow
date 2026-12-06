import { describe, expect, it } from "vitest";
import { deliveryAddressInputSchema } from "@/server/delivery-quotes/delivery-address";
import { UberDirectClient } from "@/server/integrations/uber-direct/uber-direct-client";
import { parseUberDirectEnv } from "@/server/integrations/uber-direct/uber-direct-env";

const env = parseUberDirectEnv({
  UBER_DIRECT_CLIENT_ID: requireTestValue("UBER_DIRECT_CLIENT_ID"),
  UBER_DIRECT_CLIENT_SECRET: requireTestValue("UBER_DIRECT_CLIENT_SECRET"),
  UBER_DIRECT_CUSTOMER_ID: requireTestValue("UBER_DIRECT_CUSTOMER_ID"),
});
const pickupAddress = parseAddress("UBER_DIRECT_SMOKE_PICKUP_ADDRESS_JSON");
const dropoffAddress = parseAddress("UBER_DIRECT_SMOKE_DROPOFF_ADDRESS_JSON");

describe("Uber Direct official test-mode contract", () => {
  it("authenticates and creates one non-delivery quote", async () => {
    const client = new UberDirectClient(env);

    const result = await client.createQuote({
      dropoffAddress,
      pickupAddress,
      providerStoreId: null,
      requestedDeliveryAt: new Date(Date.now() + 2 * 60 * 60 * 1_000),
    });

    expect(result.providerQuoteId.length).toBeGreaterThan(0);
    expect(result.amount).toBeGreaterThanOrEqual(0);
    expect(result.currency).toMatch(/^[A-Z]{3}$/);
    expect(result.expiresAt.getTime()).toBeGreaterThan(
      result.quotedAt.getTime(),
    );
  });
});

function parseAddress(name: string) {
  const raw = requireTestValue(name);
  let candidate: unknown;
  try {
    candidate = JSON.parse(raw);
  } catch (cause) {
    throw new Error(`${name} must be valid JSON`, { cause });
  }
  const result = deliveryAddressInputSchema.safeParse(candidate);
  if (!result.success) {
    throw new Error(`${name} must match the delivery address contract`, {
      cause: result.error,
    });
  }
  return result.data;
}

function requireTestValue(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === "") {
    throw new Error(
      `${name} is required; official provider smoke was not executed`,
    );
  }
  return value;
}
