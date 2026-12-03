import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";

// The test database lives outside the repo so a failed run never looks like a
// dev database. Migrations run once for the whole suite.
export const TEST_DATABASE_PATH = "/tmp/party-planner-test.db";
export const TEST_DATABASE_URL = `file:${TEST_DATABASE_PATH}`;

export default function globalSetup() {
  rmSync(TEST_DATABASE_PATH, { force: true });
  execFileSync("pnpm", ["exec", "prisma", "migrate", "deploy"], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
    stdio: "pipe",
  });
}
