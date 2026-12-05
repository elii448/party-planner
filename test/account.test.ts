import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { identitySuccessMessage } from "@/lib/labels";
import { updateFullName, updateIdentity } from "@/server/account";
import { prisma } from "@/server/db";

import { resetDatabase } from "./db";
import { createTestUser } from "./factories";

beforeEach(async () => {
  await resetDatabase();
});

describe("updateFullName", () => {
  it("trims the new full name and stores it", async () => {
    const user = await createTestUser({ fullName: "Ada Lovelace" });

    await expect(updateFullName(user.id, "  Ada Byron  ")).resolves.toBe("ok");

    const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(stored.fullName).toBe("Ada Byron");
  });

  it("returns unchanged when the trimmed name is the current one", async () => {
    const user = await createTestUser({ fullName: "Ada Lovelace" });

    await expect(updateFullName(user.id, " Ada Lovelace ")).resolves.toBe("unchanged");
  });

  it("returns not_found for a user that does not exist", async () => {
    await expect(updateFullName("missing", "Nobody")).resolves.toBe("not_found");
  });
});

describe("updateIdentity", () => {
  it("changes the username and keeps the email", async () => {
    const user = await createTestUser({ username: "ada", email: "ada@example.test" });

    const result = await updateIdentity(user.id, {
      username: "Ada_Byron",
      email: "ada@example.test",
    });

    expect(result).toEqual({ status: "ok", username: "ada_byron", email: "ada@example.test" });

    const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(stored.username).toBe("ada_byron");
  });

  it("stores a new email lowercased and trimmed", async () => {
    const user = await createTestUser({ username: "ada", email: null });

    await expect(
      updateIdentity(user.id, { username: "ada", email: "  Ada@Example.TEST " }),
    ).resolves.toEqual({
      status: "ok",
      username: "ada",
      email: "ada@example.test",
    });

    const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(stored.email).toBe("ada@example.test");
  });

  it("sets the email back to null when the submitted email is blank", async () => {
    const user = await createTestUser({ username: "ada", email: "ada@example.test" });

    await expect(
      updateIdentity(user.id, { username: "ada", email: "   " }),
    ).resolves.toEqual({ status: "ok", username: "ada", email: null });

    const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(stored.email).toBeNull();
  });

  it("refuses a username another account already has", async () => {
    const user = await createTestUser({ username: "ada" });
    await createTestUser({ username: "grace" });

    await expect(
      updateIdentity(user.id, { username: "grace", email: null }),
    ).resolves.toEqual({ status: "conflict", fields: ["username"] });

    const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(stored.username).toBe("ada");
  });

  it("refuses an email another account already has", async () => {
    const user = await createTestUser({ username: "ada", email: null });
    await createTestUser({ username: "grace", email: "grace@example.test" });

    await expect(
      updateIdentity(user.id, { username: "ada", email: "Grace@Example.test" }),
    ).resolves.toEqual({ status: "conflict", fields: ["email"] });

    const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(stored.email).toBeNull();
  });

  it("names every field that conflicts", async () => {
    const user = await createTestUser({ username: "ada", email: "ada@example.test" });
    await createTestUser({ username: "grace", email: "grace@example.test" });

    await expect(
      updateIdentity(user.id, { username: "grace", email: "grace@example.test" }),
    ).resolves.toEqual({ status: "conflict", fields: ["username", "email"] });
  });

  it("does not report a conflict against the caller's own row", async () => {
    const user = await createTestUser({ username: "ada", email: "ada@example.test" });

    await expect(
      updateIdentity(user.id, { username: "ada", email: "ada@new.test" }),
    ).resolves.toEqual({ status: "ok", username: "ada", email: "ada@new.test" });
  });

  it("returns unchanged when neither value differs", async () => {
    const user = await createTestUser({ username: "ada", email: "ada@example.test" });

    await expect(
      updateIdentity(user.id, { username: " ADA ", email: "Ada@Example.test" }),
    ).resolves.toEqual({ status: "unchanged" });
  });

  it("returns not_found for a user that does not exist", async () => {
    await expect(
      updateIdentity("missing", { username: "ada", email: null }),
    ).resolves.toEqual({ status: "not_found" });
  });

  it("re-reads the conflict when two accounts claim the same username at once", async () => {
    const first = await createTestUser({ username: "ada" });
    const second = await createTestUser({ username: "grace" });

    const results = await Promise.all([
      updateIdentity(first.id, { username: "shared", email: null }),
      updateIdentity(second.id, { username: "shared", email: null }),
    ]);

    expect(results.filter((result) => result.status === "ok")).toHaveLength(1);
    expect(results.filter((result) => result.status === "conflict")).toHaveLength(1);
    await expect(
      prisma.user.count({ where: { username: "shared" } }),
    ).resolves.toBe(1);
  });

  it("retires password reset links when the email changes", async () => {
    const user = await createTestUser({ username: "ada", email: "ada@example.test" });
    await createOutstandingResetLink(user.id);

    await expect(
      updateIdentity(user.id, { username: "ada", email: "new@example.test" }),
    ).resolves.toMatchObject({ status: "ok" });

    await expect(
      prisma.passwordResetToken.count({ where: { userId: user.id } }),
    ).resolves.toBe(0);
  });

  it("retires password reset links when the email is removed", async () => {
    const user = await createTestUser({ username: "ada", email: "ada@example.test" });
    await createOutstandingResetLink(user.id);

    await expect(
      updateIdentity(user.id, { username: "ada", email: "" }),
    ).resolves.toMatchObject({ status: "ok" });

    await expect(
      prisma.passwordResetToken.count({ where: { userId: user.id } }),
    ).resolves.toBe(0);
  });

  it("keeps password reset links when only the username changes", async () => {
    const user = await createTestUser({ username: "ada", email: "ada@example.test" });
    await createOutstandingResetLink(user.id);

    await expect(
      updateIdentity(user.id, { username: "bob", email: "ada@example.test" }),
    ).resolves.toMatchObject({ status: "ok" });

    await expect(
      prisma.passwordResetToken.count({ where: { userId: user.id } }),
    ).resolves.toBe(1);
  });
});

describe("identitySuccessMessage", () => {
  const base = { username: "ada", email: "ada@example.test" };

  it("says the username changed and how to sign in", () => {
    expect(identitySuccessMessage(base, { username: "bob", email: base.email })).toBe(
      "Username updated. Use your new username to sign in next time.",
    );
  });

  it("says where reset links go when the email changes", () => {
    expect(
      identitySuccessMessage(base, { username: base.username, email: "new@example.test" }),
    ).toBe("Email updated. Password reset links now go to the new address.");
  });

  it("never promises reset links when the email is removed", () => {
    expect(identitySuccessMessage(base, { username: base.username, email: null })).toBe(
      "Email removed. Password reset is no longer available for this account.",
    );
  });

  it("covers a username change that also removes the email", () => {
    expect(identitySuccessMessage(base, { username: "bob", email: null })).toBe(
      "Username updated and email removed. Password reset is no longer available.",
    );
  });

  it("covers a username and email change together", () => {
    expect(identitySuccessMessage(base, { username: "bob", email: "new@example.test" })).toBe(
      "Username and email updated. Use your new username to sign in next time.",
    );
  });
});

describe("email change notice", () => {
  it("emails the previous address when the email changes", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pp-account-"));
    const outbox = join(dir, "outbox.jsonl");
    vi.stubEnv("MAIL_TRANSPORT", "outbox");
    vi.stubEnv("MAIL_OUTBOX_PATH", outbox);

    try {
      const user = await createTestUser({ username: "ada", email: "old@example.test" });
      await updateIdentity(user.id, { username: "ada", email: "new@example.test" });

      const records = readFileSync(outbox, "utf8")
        .split("\n")
        .filter((line) => line.trim().length > 0)
        .map((line) => JSON.parse(line) as Record<string, string>);

      expect(records).toHaveLength(1);
      expect(records[0]?.to).toBe("old@example.test");
      expect(records[0]?.text).toContain("new@example.test");
    } finally {
      vi.unstubAllEnvs();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("does not email when only the username changes", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pp-account-"));
    const outbox = join(dir, "outbox.jsonl");
    vi.stubEnv("MAIL_TRANSPORT", "outbox");
    vi.stubEnv("MAIL_OUTBOX_PATH", outbox);

    try {
      const user = await createTestUser({ username: "ada", email: "ada@example.test" });
      await updateIdentity(user.id, { username: "bob", email: "ada@example.test" });
      expect(existsSync(outbox)).toBe(false);
    } finally {
      vi.unstubAllEnvs();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("does not email when the account had no address to notify", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pp-account-"));
    const outbox = join(dir, "outbox.jsonl");
    vi.stubEnv("MAIL_TRANSPORT", "outbox");
    vi.stubEnv("MAIL_OUTBOX_PATH", outbox);

    try {
      const user = await createTestUser({ username: "ada", email: null });
      await updateIdentity(user.id, { username: "ada", email: "new@example.test" });
      expect(existsSync(outbox)).toBe(false);
    } finally {
      vi.unstubAllEnvs();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

/** A reset link is bound to the user, not the address, so its survival matters. */
async function createOutstandingResetLink(userId: string) {
  await prisma.passwordResetToken.create({
    data: {
      tokenHash: "a".repeat(64),
      userId,
      expiresAt: new Date(Date.now() + 60_000),
    },
  });
}
