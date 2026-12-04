import { execFileSync } from "node:child_process";

import { TEST_DATABASE_URL } from "./database-urls";

/**
 * The suite owns a real Postgres database: empty its schema, then apply every
 * migration once for the whole run. A cluster that also hosts the dev, E2E and
 * smoke databases keeps the suites isolated without a container per run.
 */
export default function globalSetup() {
  const env = {
    ...process.env,
    DATABASE_URL: TEST_DATABASE_URL,
    DATABASE_URL_UNPOOLED: TEST_DATABASE_URL,
  };

  // The connection string travels in `env`, never `argv`: `execFileSync` errors
  // echo argv, and argv is visible in `ps`.
  execFileSync("pnpm", ["exec", "tsx", "scripts/db-reset.ts"], {
    cwd: process.cwd(),
    env,
    stdio: "pipe",
  });

  execFileSync("pnpm", ["exec", "prisma", "migrate", "deploy"], {
    cwd: process.cwd(),
    env,
    stdio: "pipe",
  });
}
