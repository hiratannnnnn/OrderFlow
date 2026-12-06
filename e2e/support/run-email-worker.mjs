import {
  customerTestCronSecret,
  customerTestOrigin,
} from "./development-runtime.mjs";

let response;
try {
  response = await fetch(`${customerTestOrigin}/api/cron/order-confirmations`, {
    headers: { authorization: `Bearer ${customerTestCronSecret}` },
  });
} catch (cause) {
  throw new Error("Development server is not running. Start pnpm dev first.", {
    cause,
  });
}

const body = await response.json().catch(() => null);
if (!response.ok) {
  const code =
    body &&
    typeof body === "object" &&
    "error" in body &&
    body.error &&
    typeof body.error === "object" &&
    "code" in body.error &&
    typeof body.error.code === "string"
      ? body.error.code
      : "UNKNOWN_ERROR";
  throw new Error(
    `Order confirmation worker failed (${response.status} ${code}).`,
  );
}

const result = body?.data;
console.log(
  `Order confirmation worker: claimed=${result?.claimed ?? "?"}, completed=${result?.completed ?? "?"}, failed=${result?.failed ?? "?"}`,
);
