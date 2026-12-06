import { describe, expect, it } from "vitest";
import nextConfig, {
  PRODUCTION_SECURITY_HEADERS,
  SECURITY_HEADERS,
} from "./next.config";

describe("Next security headers", () => {
  it("applies framing, MIME and referrer protections globally", async () => {
    const rules = await nextConfig.headers?.();

    expect(rules).toEqual([
      { headers: [...SECURITY_HEADERS], source: "/(.*)" },
    ]);
    expect(
      Object.fromEntries(
        SECURITY_HEADERS.map(({ key, value }) => [key, value]),
      ),
    ).toMatchObject({
      "Content-Security-Policy": expect.stringContaining(
        "frame-ancestors 'none'",
      ),
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
    });
  });

  it("adds HSTS only to a production build", () => {
    expect(PRODUCTION_SECURITY_HEADERS).toContainEqual({
      key: "Strict-Transport-Security",
      value: "max-age=31536000",
    });
    expect(SECURITY_HEADERS).not.toContainEqual(
      expect.objectContaining({ key: "Strict-Transport-Security" }),
    );
  });
});
