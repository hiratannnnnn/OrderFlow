import type { NextConfig } from "next";

export const SECURITY_HEADERS = [
  {
    key: "Content-Security-Policy",
    value:
      "base-uri 'self'; form-action 'self'; frame-ancestors 'none'; object-src 'none'",
  },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
] as const;

export const PRODUCTION_SECURITY_HEADERS = [
  ...SECURITY_HEADERS,
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
] as const;

const nextConfig: NextConfig = {
  async headers() {
    const headers =
      process.env.NODE_ENV === "production"
        ? PRODUCTION_SECURITY_HEADERS
        : SECURITY_HEADERS;
    return [{ headers: [...headers], source: "/(.*)" }];
  },
  poweredByHeader: false,
};

export default nextConfig;
