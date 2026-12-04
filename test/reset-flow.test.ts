import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { hashSessionToken, issueSession, verifyPassword } from "@/server/auth";
import { prisma } from "@/server/db";
import {
  isResetTokenUsable,
  requestPasswordReset,
  resetPasswordWithToken,
} from "@/server/password-reset";

import { resetDatabase } from "./db";
import { createTestUser } from "./factories";

let dir: string;
let outbox: string;

function outboxRecords(): Array<Record<string, string>> {
  return readFileSync(outbox, "utf8")
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as Record<string, string>);
}

/** Requests a link and returns the raw token a reader would have clicked. */
async function requestLink(email: string): Promise<string> {
  await requestPasswordReset(email, "http://localhost:3000");
  const record = outboxRecords().at(-1);
  const url = record?.url ?? "";
  return url.split("/").pop() ?? "";
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "pp-reset-"));
  outbox = join(dir, "outbox.jsonl");
  vi.stubEnv("MAIL_TRANSPORT", "outbox");
  vi.stubEnv("MAIL_OUTBOX_PATH", outbox);
  await resetDatabase();
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

describe("password reset tokens", () => {
  it("stores only the hash and consumes a token once", async () => {
    const user = await createTestUser({ email: "ada@example.test" });
    const token = await requestLink("ada@example.test");

    const row = await prisma.passwordResetToken.findUnique({
      where: { tokenHash: hashSessionToken(token) },
    });
    expect(row?.tokenHash).not.toBe(token);
    expect(row?.tokenHash).toHaveLength(64);

    await expect(resetPasswordWithToken(token, "new-password-1")).resolves.toEqual({
      status: "ok",
      userId: user.id,
    });
    await expect(resetPasswordWithToken(token, "new-password-2")).resolves.toEqual({
      status: "invalid",
    });
    expect(await prisma.passwordResetToken.count()).toBe(0);
  });

  it("rejects an expired token and drops it", async () => {
    const user = await createTestUser({ email: "ada@example.test" });
    const token = "expired-token-value";
    await prisma.passwordResetToken.create({
      data: {
        tokenHash: hashSessionToken(token),
        userId: user.id,
        expiresAt: new Date(Date.now() - 1000),
      },
    });

    await expect(resetPasswordWithToken(token, "new-password-1")).resolves.toEqual({
      status: "invalid",
    });
    expect(await prisma.passwordResetToken.count()).toBe(0);
  });

  it("sets the new password and revokes every session", async () => {
    const user = await createTestUser({
      email: "ada@example.test",
      password: "old-password",
    });
    await issueSession(user.id);
    await issueSession(user.id);
    const token = await requestLink("ada@example.test");

    await resetPasswordWithToken(token, "new-password-1");

    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(0);
    const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    await expect(verifyPassword(stored.passwordHash, "new-password-1")).resolves.toBe(true);
    await expect(verifyPassword(stored.passwordHash, "old-password")).resolves.toBe(false);
  });

  it("issues one link at a time, so an older link stops working", async () => {
    await createTestUser({ email: "ada@example.test" });
    const first = await requestLink("ada@example.test");
    const second = await requestLink("ada@example.test");

    expect(first).not.toBe(second);
    await expect(isResetTokenUsable(first)).resolves.toBe(false);
    await expect(isResetTokenUsable(second)).resolves.toBe(true);
  });

  it("keeps the previous link alive when the send fails", async () => {
    await createTestUser({ email: "ada@example.test" });
    const first = await requestLink("ada@example.test");

    vi.stubEnv("MAIL_TRANSPORT", "smtp");
    vi.stubEnv("SMTP_URL", "");
    await expect(
      requestPasswordReset("ada@example.test", "http://localhost:3000"),
    ).rejects.toThrow(/SMTP_URL/);

    // The undelivered link is dropped and the reader's earlier one still works.
    await expect(isResetTokenUsable(first)).resolves.toBe(true);
    expect(await prisma.passwordResetToken.count()).toBe(1);
  });

  it("silently no-ops for an address with no account", async () => {
    const result = await requestPasswordReset("ghost@example.test", "http://localhost:3000");

    expect(result).toEqual({ delivered: false });
    expect(await prisma.passwordResetToken.count()).toBe(0);
    expect(() => readFileSync(outbox, "utf8")).toThrow();
  });
});
