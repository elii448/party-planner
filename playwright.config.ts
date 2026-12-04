import { defineConfig, devices } from "@playwright/test";

import { E2E_OUTBOX_PATH } from "./e2e/outbox";
import { E2E_DATABASE_URL } from "./test/database-urls";

const PORT = 3100;
const BASE_URL = `http://127.0.0.1:${PORT}`;

// `directUrl` must resolve for every CLI command, so both variables are set.
// They go through the environment, never the shell command: a connection string
// in `command` is visible in `ps`, echoes on failure, and its `&`/`;`/`'` would
// be parsed by bash.
const databaseEnv: Record<string, string> = {
  ...(process.env as Record<string, string>),
  DATABASE_URL: E2E_DATABASE_URL,
  DATABASE_URL_UNPOOLED: E2E_DATABASE_URL,
  // Keeps the dev-tools button out of the header, where it intercepts clicks
  // meant for "Sign out" after a recompile.
  NEXT_DISABLE_DEV_INDICATORS: "1",
  MAIL_TRANSPORT: "outbox",
  MAIL_OUTBOX_PATH: E2E_OUTBOX_PATH,
  APP_ORIGIN: BASE_URL,
};

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "mobile-chromium",
      // The MVP must work on a phone; every spec runs at a phone viewport.
      use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 } },
    },
  ],
  webServer: {
    // An empty schema then `migrate deploy` replaces the old `rm -f /tmp/…db`.
    command: `pnpm exec tsx scripts/db-reset.ts && pnpm exec prisma migrate deploy && pnpm dev --port ${PORT}`,
    env: databaseEnv,
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
