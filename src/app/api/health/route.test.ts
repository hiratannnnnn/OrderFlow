import { describe, expect, it } from "vitest";
import { GET } from "./route";

describe("health route", () => {
  it("returns a non-cacheable status with the request ID", async () => {
    const response = GET(
      new Request("https://orders.example.test/api/health", {
        headers: { "x-request-id": "request-health-001" },
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-request-id")).toBe("request-health-001");
    expect(response.headers.get("set-cookie")).toBeNull();
    await expect(response.json()).resolves.toEqual({ status: "ok" });
  });
});
