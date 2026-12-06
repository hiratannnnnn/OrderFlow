import { spawn } from "node:child_process";
import {
  customerTestCronSecret,
  customerTestOrigin,
} from "./development-runtime.mjs";
import { readLocalSupabaseStatus } from "./local-supabase.mjs";

const status = readLocalSupabaseStatus();
const server = spawn(
  "pnpm",
  ["dev:app", "--hostname", "127.0.0.1", "--port", "3100"],
  {
    env: {
      ...process.env,
      APP_ORIGIN: customerTestOrigin,
      ORDERFLOW_CUSTOMER_TEST_MODE: "1",
      CRON_SECRET: customerTestCronSecret,
      DELIVERY_QUOTE_PROVIDER: "fake",
      FAKE_DELIVERY_QUOTE_SCENARIO: "success",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: status.PUBLISHABLE_KEY,
      NEXT_PUBLIC_SUPABASE_URL: status.API_URL,
      ORDER_CONFIRMATION_EMAIL_PROVIDER: "fake",
      ORDER_EMAIL_ACCESS_TOKEN_SECRET:
        "e2e-order-email-token-secret-at-least-32-bytes",
      PAYMENT_CHECKOUT_PROVIDER: "fake",
      PUBLIC_API_RATE_LIMIT_SECRET:
        "e2e-public-rate-limit-secret-at-least-32-bytes",
      PUBLIC_API_TRUSTED_PROXY: "development",
      SUPABASE_SECRET_KEY: status.SECRET_KEY,
    },
    stdio: "inherit",
  },
);

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => server.kill(signal));
}

server.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 1);
});
