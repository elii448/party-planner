import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MailConfigError, sendPasswordResetEmail } from "@/server/mail";

let dir: string;
let outbox: string;

function records(): Array<Record<string, string>> {
  if (!existsSync(outbox)) return [];
  return readFileSync(outbox, "utf8")
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as Record<string, string>);
}

const message = {
  to: "ada@example.test",
  fullName: "Ada Lovelace",
  resetUrl: "http://localhost:3000/reset-password/token-abc",
  expiresInMinutes: 60,
};

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "pp-mail-"));
  outbox = join(dir, "outbox.jsonl");
  vi.stubEnv("MAIL_TRANSPORT", "outbox");
  vi.stubEnv("MAIL_OUTBOX_PATH", outbox);
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

describe("mail transport", () => {
  it("appends one JSON line holding the reset link", async () => {
    await sendPasswordResetEmail(message);

    const [record, ...rest] = records();
    expect(rest).toHaveLength(0);
    expect(record?.to).toBe("ada@example.test");
    expect(record?.url).toBe(message.resetUrl);
    expect(record?.text).toContain(message.resetUrl);
  });

  it("refuses the outbox in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("MAIL_TRANSPORT", "outbox");

    await expect(sendPasswordResetEmail(message)).rejects.toThrow(/outbox/i);
    expect(existsSync(outbox)).toBe(false);
  });

  it("requires SMTP_URL for the smtp transport", async () => {
    vi.stubEnv("MAIL_TRANSPORT", "smtp");
    vi.stubEnv("SMTP_URL", "");
    vi.stubEnv("MAIL_FROM", "party@example.test");

    // Config faults are their own error class so the action can rethrow them.
    await expect(sendPasswordResetEmail(message)).rejects.toBeInstanceOf(MailConfigError);
  });
});
