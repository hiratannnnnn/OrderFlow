import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import {
  cleanupDevelopmentSql,
  readLocalSupabaseStatus,
  runLocalSql,
} from "./local-supabase.mjs";

const workspace = realpathSync(resolve(process.cwd()));
let failed = false;
let changed = false;

const runners = findRelatedProcesses().filter((processInfo) =>
  processInfo.command.includes("e2e/support/dev-customer.mjs"),
);
await stopProcesses(runners);
await stopProcesses(findRelatedProcesses());

if (isSupabaseRunning()) {
  console.log("Removing development order and administrator data…");
  try {
    runLocalSql(cleanupDevelopmentSql);
  } catch (error) {
    failed = true;
    console.error("Could not remove development runtime data.", error);
  }

  console.log("Stopping local Supabase…");
  try {
    execFileSync("pnpm", ["supabase:stop"], { stdio: "inherit" });
    changed = true;
  } catch (error) {
    failed = true;
    console.error("Could not stop local Supabase.", error);
  }
}

if (!changed && !failed)
  console.log("OrderFlow development services are stopped.");
if (failed) process.exitCode = 1;

async function stopProcesses(processes) {
  for (const processInfo of processes) {
    if (!isSameRelatedProcess(processInfo)) continue;
    console.log(`Stopping process ${processInfo.pid}: ${processInfo.label}`);
    try {
      process.kill(processInfo.pid, "SIGTERM");
      changed = true;
    } catch (error) {
      if (error?.code !== "ESRCH") {
        failed = true;
        console.error(`Could not stop process ${processInfo.pid}.`, error);
      }
    }
  }

  const deadline = Date.now() + 5_000;
  while (processes.some((processInfo) => processExists(processInfo.pid))) {
    if (Date.now() >= deadline) {
      failed = true;
      const remaining = processes
        .filter((processInfo) => processExists(processInfo.pid))
        .map((processInfo) => processInfo.pid)
        .join(", ");
      console.error(`Processes did not stop after SIGTERM: ${remaining}`);
      return;
    }
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 100));
  }
}

function findRelatedProcesses() {
  const result = [];
  for (const entry of readdirSync("/proc", { withFileTypes: true })) {
    if (!entry.isDirectory() || !/^\d+$/.test(entry.name)) continue;
    const pid = Number(entry.name);
    if (pid === process.pid) continue;

    const processInfo = readProcess(pid);
    if (processInfo && isRelatedCommand(processInfo.command)) {
      result.push(processInfo);
    }
  }
  return result;
}

function readProcess(pid) {
  try {
    const cwd = realpathSync(`/proc/${pid}/cwd`);
    if (cwd !== workspace) return null;
    const command = readFileSync(`/proc/${pid}/cmdline`, "utf8")
      .replaceAll("\0", " ")
      .trim();
    return { command, label: processLabel(command), pid };
  } catch {
    return null;
  }
}

function isRelatedCommand(command) {
  return (
    command.includes("e2e/support/dev-customer.mjs") ||
    command.includes("e2e/support/start-server.mjs") ||
    (command.includes("/next/dist/bin/next") && command.includes(" dev")) ||
    command.includes("next-server (v")
  );
}

function processLabel(command) {
  if (command.includes("dev-customer.mjs")) return "customer test runner";
  if (command.includes("start-server.mjs")) return "customer test server";
  return "Next.js development server";
}

function isSameRelatedProcess(processInfo) {
  const current = readProcess(processInfo.pid);
  return current !== null && current.command === processInfo.command;
}

function processExists(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === "EPERM";
  }
}

function isSupabaseRunning() {
  try {
    readLocalSupabaseStatus();
    return true;
  } catch {
    return false;
  }
}
