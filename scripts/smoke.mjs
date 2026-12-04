#!/usr/bin/env node
/**
 * Smoke test — is the app alive and are the main screens sane?
 *
 * By default it boots a throwaway server on port 3200 against a fresh Postgres
 * database seeded with the demo party, walks the app as a phone-sized user, and
 * tears everything down. Nothing touches the development database.
 *
 *   pnpm smoke                                  # isolated server + fresh seed (recommended)
 *   BASE_URL=http://127.0.0.1:3000 pnpm smoke   # check an already-running server
 *   SMOKE_PORT=3210 pnpm smoke                  # different port
 *   pnpm smoke --keep-db                        # do not empty the smoke database first
 *
 * Exit code 0 = every step passed. 1 = at least one step failed (details printed).
 *
 * This is deliberately not part of `pnpm test` or `pnpm test:e2e`: it answers
 * "did I break the app for a human?" in under a minute, including a real login.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";

import { chromium } from "@playwright/test";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const PORT = Number(process.env.SMOKE_PORT ?? 3200);
const EXTERNAL_BASE = process.env.BASE_URL;
const BASE = EXTERNAL_BASE ?? `http://127.0.0.1:${PORT}`;
// Mirrors test/database-urls.ts — this file runs as plain Node, so it cannot
// import that TypeScript module. Change both defaults together.
const DB_URL =
  process.env.SMOKE_DATABASE_URL ??
  "postgresql://postgres:party@127.0.0.1:5432/party_planner_smoke";
// `directUrl` must resolve for every Prisma CLI command, so export both.
const DB_ENV = { DATABASE_URL: DB_URL, DATABASE_URL_UNPOOLED: DB_URL };
const USERNAME = process.env.SMOKE_USER ?? "ada";
const PASSWORD = process.env.SMOKE_PASSWORD ?? "party1234";
const KEEP_DB = process.argv.includes("--keep-db");
const STARTUP_TIMEOUT_MS = 180_000;

// Chromium on this WSL image needs the extra system libraries extracted without
// root by .dev/chromium-libs.sh. Harmless elsewhere: the directory just won't exist.
const libsDir = join(homedir(), ".local/chromium-libs/usr/lib/x86_64-linux-gnu");
if (existsSync(libsDir) && !(process.env.LD_LIBRARY_PATH ?? "").includes(libsDir)) {
  process.env.LD_LIBRARY_PATH = [libsDir, process.env.LD_LIBRARY_PATH]
    .filter(Boolean)
    .join(":");
}

const results = [];
const overflowPages = [];
const consoleErrors = [];
let serverLog = [];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function step(name, fn) {
  const startedAt = Date.now();
  try {
    await fn();
    results.push({ name, ok: true, ms: Date.now() - startedAt });
    console.log(`  PASS  ${name}  (${Date.now() - startedAt} ms)`);
  } catch (error) {
    const ms = Date.now() - startedAt;
    results.push({ name, ok: false, ms, error: String(error?.message ?? error) });
    console.log(`  FAIL  ${name}  (${ms} ms)`);
    console.log(`        ${String(error?.message ?? error).split("\n")[0]}`);
  }
}

function runPnpm(args, env = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn("pnpm", args, {
      cwd: ROOT,
      env: { ...process.env, ...env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    const collect = (chunk) => {
      output += chunk.toString();
      if (output.length > 20_000) output = output.slice(-20_000);
    };
    child.stdout.on("data", collect);
    child.stderr.on("data", collect);
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) resolve(output);
      else reject(new Error(`pnpm ${args.join(" ")} exited ${code}\n${output}`));
    });
  });
}

/** Run a repo script through pnpm so it sees the same PATH as every other step. */
function runScript(args, env = {}) {
  return runPnpm(["exec", "tsx", ...args], env);
}

function startServer() {
  const child = spawn("pnpm", ["dev", "--port", String(PORT)], {
    cwd: ROOT,
    env: { ...process.env, ...DB_ENV },
    stdio: ["ignore", "pipe", "pipe"],
    detached: true, // own process group, so we can kill next + turbopack together
  });
  const collect = (chunk) => {
    serverLog.push(chunk.toString());
    if (serverLog.length > 200) serverLog = serverLog.slice(-200);
  };
  child.stdout.on("data", collect);
  child.stderr.on("data", collect);
  return child;
}

async function waitForServer() {
  const deadline = Date.now() + STARTUP_TIMEOUT_MS;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${BASE}/login`, { redirect: "manual" });
      if (response.status < 500) return;
    } catch {
      // not listening yet
    }
    await sleep(500);
  }
  throw new Error(
    `server did not answer on ${BASE} within ${STARTUP_TIMEOUT_MS / 1000}s\n` +
      serverLog.join("").split("\n").slice(-25).join("\n"),
  );
}

function stopServer(child) {
  if (!child || child.exitCode !== null) return;
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch {
    child.kill("SIGTERM");
  }
}

async function main() {
  const fresh = !EXTERNAL_BASE;
  console.log(
    `smoke → ${BASE}${fresh ? " (fresh database, seeded demo data)" : " (existing server)"}`,
  );

  let server = null;
  let browser = null;

  try {
    if (fresh) {
      if (KEEP_DB) {
        console.log("  ... keeping the rows already in the smoke database");
      } else {
        console.log("  ... emptying the smoke database");
        await runScript(["scripts/db-reset.ts"], DB_ENV);
      }
      console.log("  ... applying migrations");
      await runPnpm(["exec", "prisma", "migrate", "deploy"], DB_ENV);
      // The seed is re-runnable, so it also covers --keep-db on a fresh database.
      console.log("  ... seeding demo data");
      await runPnpm(["exec", "tsx", "prisma/seed.ts"], DB_ENV);
      console.log("  ... starting dev server");
      server = startServer();
      await waitForServer();
    }

    browser = await chromium.launch();
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      baseURL: BASE,
    });
    const page = await context.newPage();

    page.on("console", (message) => {
      if (message.type() !== "error") return;
      const text = message.text();
      if (text.includes("Download the React DevTools")) return;
      consoleErrors.push(text);
    });
    page.on("pageerror", (error) => consoleErrors.push(String(error)));

    /** Navigate, wait for the render, and record any horizontal overflow at 390px. */
    async function visit(path) {
      await page.goto(path, { waitUntil: "networkidle", timeout: 60_000 });
      if (!page.url().includes(path)) return; // redirected on purpose (auth checks)
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      if (overflow > 1) overflowPages.push({ path, overflow });
    }

    let partyPath = "";

    await step("signed-out visit to /parties lands on the login page", async () => {
      await page.goto("/parties", { waitUntil: "networkidle" });
      // The (app) layout guard redirects to a bare /login; only server actions
      // (e.g. opening an invite link) carry a ?next= return path.
      assert(page.url().includes("/login"), `expected /login, got ${page.url()}`);
      await page.getByRole("heading", { name: "Welcome back" }).waitFor();
    });

    await step("login page links to the password reset flow", async () => {
      await page.getByRole("link", { name: "Forgot your password?" }).click();
      await page.waitForURL(/\/forgot-password$/);
      await page.getByRole("heading", { name: "Forgot password" }).waitFor();
    });

    await step("demo account can sign in", async () => {
      await visit("/login");
      await page.getByLabel("Username").fill(USERNAME);
      await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
      await page.getByRole("button", { name: "Log in" }).click();
      await page.waitForURL(/\/parties$/, { timeout: 30_000 }).catch(() => {
        throw new Error(
          `sign-in failed (still on ${page.url()}) — is the database seeded? try: pnpm db:deploy && pnpm db:seed`,
        );
      });
    });

    await step("parties list shows the seeded party", async () => {
      await visit("/parties");
      await page.getByRole("heading", { name: "Parties", exact: true }).waitFor();
      await page.getByRole("link", { name: /Ada's 30th/ }).waitFor();
    });

    await step("party overview shows the confirmed date and invite link", async () => {
      await page.getByRole("link", { name: /Ada's 30th/ }).click();
      await page.waitForURL(/\/parties\/[^/]+$/);
      partyPath = new URL(page.url()).pathname;
      await page.getByRole("heading", { name: "Ada's 30th", level: 1 }).waitFor();
      await page.getByText("Mon, 10 May 2027").first().waitFor();
      const invite = await page.locator("#invite-link").inputValue();
      assert(
        invite === "/join/ada-30th-demo-invite",
        `unexpected invite link: ${invite}`,
      );
    });

    await step("polls list shows only active polls", async () => {
      await visit(`${partyPath}/polls`);
      await page.getByRole("heading", { name: "Polls", exact: true }).waitFor();
      await page.getByRole("link", { name: /Place poll/ }).waitFor();
      await page.getByRole("link", { name: /What should everyone bring\?/ }).waitFor();
      assert(
        (await page.getByText("Completed").count()) === 0,
        "completed polls should not be listed",
      );
      assert(
        (await page.getByRole("link", { name: /Date poll/ }).count()) === 0,
        "the closed date poll should not be listed",
      );
    });

    await step("confirmed date row opens the settled poll", async () => {
      await visit(partyPath);
      await page.getByRole("link", { name: "Change date" }).click();
      await page.waitForURL(/\/polls\/[^/]+$/);
      await page.getByText("This is the party's confirmed date.").waitFor();
      await page.getByText(/Mon, 10 May 2027 · winner/).waitFor();
    });

    await step("roulette shows only the signed-in member's assignment", async () => {
      await visit(`${partyPath}/roulette`);
      await page.getByRole("heading", { name: "Roulette" }).waitFor();
      await page.getByText("You are buying a gift for").waitFor();
      await page.getByText("Grace Hopper").first().waitFor();
    });

    await step("members page lists roles", async () => {
      await visit(`${partyPath}/members`);
      await page.getByRole("heading", { name: "Members" }).waitFor();
      await page.getByText("Grace Hopper").first().waitFor();
      await page.getByText("Co-organizer").first().waitFor();
    });

    await step("calendar marks the confirmed date", async () => {
      await visit("/calendar");
      await page.getByRole("heading", { name: "Calendar" }).waitFor();
      await page.getByRole("link", { name: /Ada's 30th/ }).first().waitFor();
    });

    await step("account page renders for the session", async () => {
      await visit("/account");
      await page.getByRole("heading", { name: "Account" }).waitFor();
      await page.getByText("@ada").first().waitFor();
      await page.getByText("ada@example.com").first().waitFor();
    });

    await step("roulettes index lists the member's draw", async () => {
      await visit("/roulettes");
      await page.getByRole("heading", { name: "Roulettes" }).waitFor();
      await page.getByRole("link", { name: /Ada's 30th/ }).first().waitFor();
    });

    await step("an invalid reset link shows no form", async () => {
      await visit("/reset-password/not-a-real-token");
      await page.getByRole("heading", { name: /not valid/i }).waitFor();
      assert(
        (await page.getByRole("button", { name: "Save new password" }).count()) === 0,
        "an invalid link must not render the reset form",
      );
    });

    await step("no console or page errors", async () => {
      assert(
        consoleErrors.length === 0,
        `${consoleErrors.length} console error(s); first: ${consoleErrors[0]}`,
      );
    });

    await step("no horizontal overflow at 390px", async () => {
      assert(
        overflowPages.length === 0,
        overflowPages
          .map((entry) => `${entry.path} overflows by ${entry.overflow}px`)
          .join("; "),
      );
    });
  } finally {
    await browser?.close().catch(() => undefined);
    stopServer(server);
    await sleep(500);
  }

  const passed = results.filter((result) => result.ok).length;
  const failed = results.length - passed;
  console.log(`\n${passed}/${results.length} smoke steps passed`);
  if (failed > 0) {
    console.log("\nNext steps:");
    console.log("  • pnpm test:e2e --grep \"<area>\"   for the flow that failed");
    console.log("  • pnpm exec playwright test --headed for a visible browser");
    console.log("  • docs/DEBUGGING.md → common failures table");
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(`\nsmoke could not run: ${error?.stack ?? error}`);
  process.exitCode = 1;
});
