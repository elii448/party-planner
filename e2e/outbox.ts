import { existsSync, readFileSync } from "node:fs";

/**
 * The E2E inbox. `playwright.config.ts` points the dev server's outbox transport
 * at this exact path, so a spec can read the link a real reader would click.
 */
export const E2E_OUTBOX_PATH =
  process.env.MAIL_OUTBOX_PATH ?? "/tmp/party-planner-e2e-outbox.jsonl";

export type OutboxRecord = {
  to: string;
  subject: string;
  text: string;
  url?: string;
  sentAt: string;
};

export function readOutbox(): OutboxRecord[] {
  if (!existsSync(E2E_OUTBOX_PATH)) return [];
  return readFileSync(E2E_OUTBOX_PATH, "utf8")
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as OutboxRecord);
}

/**
 * Waits for the newest link addressed to `to`. Matching on the recipient (unique
 * per test) stays correct when Playwright reuses an already-running dev server
 * and therefore skipped clearing the file.
 */
export async function waitForResetUrl(to: string, timeoutMs = 15_000): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  let lastError = "";

  while (Date.now() < deadline) {
    try {
      const match = readOutbox()
        .filter((record) => record.to === to)
        .at(-1);
      if (match?.url) return match.url;
    } catch (error) {
      lastError = String(error);
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  throw new Error(
    `No reset email for ${to} within ${timeoutMs}ms (outbox: ${E2E_OUTBOX_PATH}). ` +
      `If a dev server was already running it has no outbox configured: stop it with pkill -f "next dev". ${lastError}`,
  );
}
