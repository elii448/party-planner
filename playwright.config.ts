import { defineConfig, devices } from "@playwright/test";

import { E2E_OUTBOX_PATH } from "./e2e/outbox";

const PORT = 3100;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const DATABASE_URL = "file:/tmp/party-planner-e2e.db";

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
    // NEXT_DISABLE_DEV_INDICATORS keeps the dev-tools button out of the header,
    // where it intercepts clicks meant for "Sign out" after a recompile.
    command:
      `bash -c 'rm -f /tmp/party-planner-e2e.db ${E2E_OUTBOX_PATH} && DATABASE_URL=${DATABASE_URL} pnpm exec prisma migrate deploy && NEXT_DISABLE_DEV_INDICATORS=1 MAIL_TRANSPORT=outbox MAIL_OUTBOX_PATH=${E2E_OUTBOX_PATH} APP_ORIGIN=${BASE_URL} DATABASE_URL=${DATABASE_URL} pnpm dev --port ${PORT}'`,
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
