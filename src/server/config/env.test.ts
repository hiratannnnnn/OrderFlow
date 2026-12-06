import { describe, expect, it } from "vitest";
import { parsePublicSupabaseEnv } from "@/lib/config/public-env";
import {
  parseCronEnv,
  parseOrderConfirmationWorkerEnv,
  parsePublicApiSecurityEnv,
  parseServerEnv,
} from "./env";

const validPublicEnv = {
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
};

describe("parsePublicSupabaseEnv", () => {
  it("accepts a hosted Supabase URL and publishable key", () => {
    expect(parsePublicSupabaseEnv(validPublicEnv)).toEqual(validPublicEnv);
  });

  it("accepts local Supabase and its legacy anon key", () => {
    expect(
      parsePublicSupabaseEnv({
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "eyJlocal-anon-key",
        NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
      }),
    ).toEqual({
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "eyJlocal-anon-key",
      NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
    });
  });

  it("rejects a secret key in the browser key slot without exposing it", () => {
    const secret = "sb_secret_must_not_appear";

    expect(() =>
      parsePublicSupabaseEnv({
        ...validPublicEnv,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: secret,
      }),
    ).toThrowError(
      expect.objectContaining({
        message: expect.not.stringContaining(secret),
      }),
    );
  });
});

describe("parsePublicApiSecurityEnv", () => {
  const secret = "r".repeat(32);

  it("accepts the explicit local development trust mode", () => {
    expect(
      parsePublicApiSecurityEnv({
        PUBLIC_API_RATE_LIMIT_SECRET: secret,
        PUBLIC_API_TRUSTED_PROXY: "development",
      }),
    ).toEqual({
      PUBLIC_API_RATE_LIMIT_SECRET: secret,
      PUBLIC_API_TRUSTED_PROXY: "development",
    });
  });

  it("requires Vercel's trusted header mode in production", () => {
    expect(() =>
      parsePublicApiSecurityEnv({
        NODE_ENV: "production",
        PUBLIC_API_RATE_LIMIT_SECRET: secret,
        PUBLIC_API_TRUSTED_PROXY: "development",
        VERCEL: "1",
      }),
    ).toThrow(/PUBLIC_API_TRUSTED_PROXY/);
    expect(() =>
      parsePublicApiSecurityEnv({
        NODE_ENV: "production",
        PUBLIC_API_RATE_LIMIT_SECRET: secret,
        PUBLIC_API_TRUSTED_PROXY: "vercel",
      }),
    ).toThrow(/PUBLIC_API_TRUSTED_PROXY/);
    expect(
      parsePublicApiSecurityEnv({
        NODE_ENV: "production",
        PUBLIC_API_RATE_LIMIT_SECRET: secret,
        PUBLIC_API_TRUSTED_PROXY: "vercel",
        VERCEL: "1",
      }).PUBLIC_API_TRUSTED_PROXY,
    ).toBe("vercel");
  });

  it("rejects a short secret without exposing it", () => {
    const shortSecret = "must-not-appear";
    expect(() =>
      parsePublicApiSecurityEnv({
        PUBLIC_API_RATE_LIMIT_SECRET: shortSecret,
        PUBLIC_API_TRUSTED_PROXY: "development",
      }),
    ).toThrowError(
      expect.objectContaining({
        message: expect.not.stringContaining(shortSecret),
      }),
    );
  });
});

describe("parseServerEnv", () => {
  it("accepts the complete server environment", () => {
    const input = {
      ...validPublicEnv,
      APP_ORIGIN: "http://localhost:3000",
      SUPABASE_SECRET_KEY: "sb_secret_test",
    };

    expect(parseServerEnv(input)).toEqual(input);
  });

  it("reports missing variable names without printing configured secrets", () => {
    const secret = "sb_secret_must_not_appear";

    expect(() =>
      parseServerEnv({
        ...validPublicEnv,
        SUPABASE_SECRET_KEY: secret,
      }),
    ).toThrowError(
      expect.objectContaining({
        message: expect.not.stringContaining(secret),
      }),
    );
    expect(() =>
      parseServerEnv({
        ...validPublicEnv,
        SUPABASE_SECRET_KEY: secret,
      }),
    ).toThrow(/APP_ORIGIN/);
  });

  it("rejects an application origin containing credentials or a path", () => {
    expect(() =>
      parseServerEnv({
        ...validPublicEnv,
        APP_ORIGIN: "https://user:pass@example.com/orders",
        SUPABASE_SECRET_KEY: "sb_secret_test",
      }),
    ).toThrow(/APP_ORIGIN/);
  });

  it("normalizes an origin before exact request Origin comparison", () => {
    expect(
      parseServerEnv({
        ...validPublicEnv,
        APP_ORIGIN: "https://orders.example.test:443/",
        SUPABASE_SECRET_KEY: "sb_secret_test",
      }).APP_ORIGIN,
    ).toBe("https://orders.example.test");
  });

  it("requires HTTPS for the production application origin", () => {
    expect(() =>
      parseServerEnv({
        ...validPublicEnv,
        APP_ORIGIN: "http://orders.example.test",
        NODE_ENV: "production",
        SUPABASE_SECRET_KEY: "sb_secret_test",
      }),
    ).toThrow(/APP_ORIGIN/);
    expect(
      parseServerEnv({
        ...validPublicEnv,
        APP_ORIGIN: "https://orders.example.test",
        NODE_ENV: "production",
        SUPABASE_SECRET_KEY: "sb_secret_test",
      }).APP_ORIGIN,
    ).toBe("https://orders.example.test");
  });
});

describe("parseOrderConfirmationWorkerEnv", () => {
  it("accepts a dedicated token derivation secret", () => {
    const input = { ORDER_EMAIL_ACCESS_TOKEN_SECRET: "s".repeat(32) };

    expect(parseOrderConfirmationWorkerEnv(input)).toEqual(input);
  });

  it("rejects a missing or short secret without exposing its value", () => {
    const shortSecret = "must-not-appear";

    expect(() => parseOrderConfirmationWorkerEnv({})).toThrow(
      /ORDER_EMAIL_ACCESS_TOKEN_SECRET/,
    );
    expect(() =>
      parseOrderConfirmationWorkerEnv({
        ORDER_EMAIL_ACCESS_TOKEN_SECRET: shortSecret,
      }),
    ).toThrowError(
      expect.objectContaining({
        message: expect.not.stringContaining(shortSecret),
      }),
    );
  });
});

describe("parseCronEnv", () => {
  it("accepts a dedicated Cron bearer secret", () => {
    const input = { CRON_SECRET: "c".repeat(16) };

    expect(parseCronEnv(input)).toEqual(input);
  });

  it("rejects a missing or short secret without exposing its value", () => {
    const shortSecret = "cron-secret";

    expect(() => parseCronEnv({})).toThrow(/CRON_SECRET/);
    expect(() => parseCronEnv({ CRON_SECRET: shortSecret })).toThrowError(
      expect.objectContaining({
        message: expect.not.stringContaining(shortSecret),
      }),
    );
  });
});
