import { describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors/app-error";
import {
  createOrderConfirmationWorkerGetHandler,
  rejectOrderConfirmationWorkerHead,
} from "./order-confirmation-worker-get-handler";

const cronSecret = "c".repeat(32);
const result = {
  claimed: 1,
  completed: 1,
  failed: 0,
  retryScheduled: 0,
  terminalFailures: 0,
};

function request(authorization?: string): Request {
  return new Request(
    "https://orders.example.test/api/cron/order-confirmations",
    {
      headers: {
        ...(authorization === undefined ? {} : { authorization }),
        "x-request-id": "cron-request-001",
      },
    },
  );
}

describe("order confirmation worker route", () => {
  it("runs an authenticated Vercel Cron request with a unique worker ID", async () => {
    const run = vi.fn().mockResolvedValue(result);
    const handler = createOrderConfirmationWorkerGetHandler({
      resolveCronSecret: () => cronSecret,
      run,
    });

    const response = await handler(request(`Bearer ${cronSecret}`));

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-request-id")).toBe("cron-request-001");
    await expect(response.json()).resolves.toEqual({ data: result });
    expect(run).toHaveBeenCalledWith({
      workerId: expect.stringMatching(
        /^cron:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      ),
    });
  });

  it.each([
    ["a missing bearer token", undefined],
    ["a wrong bearer token", `Bearer ${"x".repeat(32)}`],
    ["an unexpected authorization scheme", `Basic ${cronSecret}`],
  ])("rejects %s before resolving worker dependencies", async (_, token) => {
    const run = vi.fn();
    const handler = createOrderConfirmationWorkerGetHandler({
      resolveCronSecret: () => cronSecret,
      run,
    });

    const response = await handler(request(token));

    expect(response.status).toBe(401);
    const payload = await response.json();
    expect(payload).toMatchObject({
      error: { code: "CRON_UNAUTHORIZED", request_id: "cron-request-001" },
    });
    expect(JSON.stringify(payload)).not.toContain(cronSecret);
    expect(run).not.toHaveBeenCalled();
  });

  it("uses the standard error response when the worker fails", async () => {
    const run = vi.fn().mockRejectedValue(
      new AppError({
        code: "EMAIL_PROVIDER_UNAVAILABLE",
        message: "メール配信サービスを一時的に利用できません。",
        status: 503,
      }),
    );
    const handler = createOrderConfirmationWorkerGetHandler({
      resolveCronSecret: () => cronSecret,
      run,
    });

    const response = await handler(request(`Bearer ${cronSecret}`));

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({
      error: {
        code: "EMAIL_PROVIDER_UNAVAILABLE",
        request_id: "cron-request-001",
      },
    });
  });

  it("rejects HEAD without starting the worker", () => {
    const response = rejectOrderConfirmationWorkerHead();

    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("GET");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
