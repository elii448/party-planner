#!/usr/bin/env tsx
/**
 * Reset a throwaway Postgres database by dropping and recreating `public`.
 *
 * Prisma cannot roll a database back to empty, and a `file:` database used to be
 * reset by deleting the file. The harnesses (Vitest global setup, Playwright's
 * webServer, `pnpm smoke`) now call this instead, then apply migrations.
 *
 *   pnpm exec tsx scripts/db-reset.ts              # DATABASE_URL from the env or .env
 *   pnpm exec tsx scripts/db-reset.ts --force      # also allow a local dev database
 *
 * The URL travels in the environment, never in argv: Node echoes argv in its
 * "Command failed:" messages and argv is world-readable in `ps`. Every message
 * that could contain a connection string is redacted.
 *
 * The rules (loopback host, non-pooled, throwaway database name, no ?schema=)
 * live in `db-reset-guard.ts` and are unit-tested.
 */
import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { assertResettable, redactUrl } from "./db-reset-guard";

const SQL = "DROP SCHEMA IF EXISTS public CASCADE;\nCREATE SCHEMA public;\n";

/**
 * The harnesses export DATABASE_URL for us; a human running this by hand relies
 * on `.env`, which Prisma would have loaded but plain tsx does not.
 */
function loadDotEnv(): void {
  if (process.env.DATABASE_URL) return;
  const path = resolve(process.cwd(), ".env");
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const match = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (!match) continue;
    process.env[match[1]] ??= match[2].replace(/^"(.*)"$/, "$1");
  }
}

function reset(url: string): Promise<void> {
  return new Promise((resolvePromise, reject) => {
    const child = execFile(
      "pnpm",
      ["exec", "prisma", "db", "execute", "--schema", "prisma/schema.prisma", "--stdin"],
      { env: { ...process.env, DATABASE_URL: url, DATABASE_URL_UNPOOLED: url } },
      (error, stdout, stderr) => {
        if (!error) return resolvePromise();
        // Never `error.message`: it repeats argv and the command line.
        reject(new Error(redactUrl((stderr || stdout || `exit ${error.code ?? "?"}`).trim())));
      },
    );
    if (!child.stdin) {
      reject(new Error("db-reset: could not open stdin for prisma"));
      return;
    }
    child.stdin.end(SQL);
  });
}

async function main(): Promise<void> {
  loadDotEnv();
  const url = process.env.DATABASE_URL ?? "";
  const { database } = assertResettable(url, {
    force: process.argv.includes("--force"),
    allowRemote: process.env.DB_RESET_ALLOW_REMOTE === "1",
  });

  await reset(url);
  console.log(`db-reset: emptied ${database}`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(redactUrl(message));
  process.exitCode = 1;
});
