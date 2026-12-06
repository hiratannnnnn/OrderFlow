import { execFileSync, spawn } from "node:child_process";
import {
  cleanupDevelopmentSql,
  fixture,
  readLocalSupabaseStatus,
  runLocalSql,
  setupFixtureAdministrator,
  setupDevelopmentSql,
} from "./local-supabase.mjs";

let startedSupabase = false;
let fixtureCreated = false;
let requestedSignal = null;
let cleanupFailed = false;

try {
  try {
    readLocalSupabaseStatus();
  } catch {
    console.log("Starting local Supabase…");
    execFileSync("pnpm", ["supabase:start"], { stdio: "inherit" });
    startedSupabase = true;
  }

  runLocalSql(setupDevelopmentSql);
  await setupFixtureAdministrator();
  fixtureCreated = true;
} catch (error) {
  await cleanup();
  throw error;
}

console.log("");
console.log("OrderFlow development home:");
console.log("  http://127.0.0.1:3100/");
console.log("Open it and select the customer or administrator flow.");
console.log(`Administrator email: ${fixture.adminEmail}`);
console.log(`Magic Link inbox: ${readLocalSupabaseStatus().MAILPIT_URL}`);
console.log("Run pnpm worker:email after payment before requesting a resend.");
console.log("");
console.log("Press Ctrl+C to remove the test fixture and stop.");
console.log("");

const server = spawn(process.execPath, ["e2e/support/start-server.mjs"], {
  stdio: "inherit",
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    requestedSignal = signal;
    server.kill(signal);
  });
}

server.on("exit", async (code) => {
  await cleanup();
  process.exit(cleanupFailed ? 1 : requestedSignal ? 0 : (code ?? 1));
});

async function cleanup() {
  if (fixtureCreated) {
    console.log("Removing development order and administrator data…");
    try {
      runLocalSql(cleanupDevelopmentSql);
    } catch (error) {
      console.error("Could not remove development runtime data.", error);
      cleanupFailed = true;
    }
    fixtureCreated = false;
  }

  if (startedSupabase) {
    console.log("Stopping local Supabase…");
    try {
      execFileSync("pnpm", ["supabase:stop"], { stdio: "inherit" });
    } catch (error) {
      console.error("Could not stop local Supabase.", error);
      cleanupFailed = true;
    }
    startedSupabase = false;
  }
}
