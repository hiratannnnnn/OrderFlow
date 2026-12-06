import { describe, expect, it } from "vitest";
import type { AppError } from "@/lib/errors/app-error";
import { createOrderConfirmationEmailProvider } from "./order-confirmation-email-provider";

const message = {
  accessUrl:
    "https://orders.example.test/orders/ord_123456789012345678/access?token=secret-token",
  expiresAt: new Date("2026-09-02T00:00:00.000Z"),
  idempotencyKey: "27000000-0000-4000-8000-000000000001",
  publicReference: "ord_123456789012345678",
  recipient: "customer@example.invalid",
};

describe("order confirmation email provider", () => {
  it("returns a deterministic message ID for the same idempotency key", async () => {
    const provider = createOrderConfirmationEmailProvider({ NODE_ENV: "test" });

    const first = await provider.send(message);
    const retry = await provider.send(message);

    expect(provider.providerName).toBe("fake_email");
    expect(first).toEqual(retry);
    expect(first.providerMessageId).toMatch(/^msg_fake_[0-9a-f]{32}$/);
    expect(first.providerMessageId).not.toContain(message.recipient);
    expect(first.providerMessageId).not.toContain("secret-token");
  });

  it("reproduces a temporary provider failure without exposing the message", async () => {
    const provider = createOrderConfirmationEmailProvider({
      FAKE_ORDER_CONFIRMATION_EMAIL_SCENARIO: "provider_unavailable",
      NODE_ENV: "test",
      ORDER_CONFIRMATION_EMAIL_PROVIDER: "fake",
    });

    await expect(provider.send(message)).rejects.toMatchObject({
      code: "EMAIL_PROVIDER_UNAVAILABLE",
      message: expect.not.stringContaining(message.recipient),
      status: 503,
    } satisfies Partial<AppError>);
  });

  it("refuses Fake email delivery in production", () => {
    expect(() =>
      createOrderConfirmationEmailProvider({
        NODE_ENV: "production",
        ORDER_CONFIRMATION_EMAIL_PROVIDER: "fake",
      }),
    ).toThrowError(
      expect.objectContaining({
        code: "FAKE_EMAIL_PROVIDER_FORBIDDEN",
        status: 503,
      }) as AppError,
    );
  });

  it("fails closed when production has no real provider", () => {
    expect(() =>
      createOrderConfirmationEmailProvider({ NODE_ENV: "production" }),
    ).toThrowError(
      expect.objectContaining({
        code: "ORDER_CONFIRMATION_EMAIL_PROVIDER_NOT_CONFIGURED",
        status: 503,
      }) as AppError,
    );
  });

  it("rejects unknown modes and Fake scenarios", () => {
    expect(() =>
      createOrderConfirmationEmailProvider({
        NODE_ENV: "test",
        ORDER_CONFIRMATION_EMAIL_PROVIDER: "unknown",
      }),
    ).toThrowError(
      expect.objectContaining({
        code: "ORDER_CONFIRMATION_EMAIL_PROVIDER_MODE_INVALID",
      }) as AppError,
    );
    expect(() =>
      createOrderConfirmationEmailProvider({
        FAKE_ORDER_CONFIRMATION_EMAIL_SCENARIO: "unknown",
        NODE_ENV: "test",
      }),
    ).toThrowError(
      expect.objectContaining({
        code: "FAKE_EMAIL_SCENARIO_INVALID",
      }) as AppError,
    );
  });
});
