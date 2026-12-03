import { beforeEach, describe, expect, it } from "vitest";

import { prisma } from "@/server/db";
import {
  deleteSessionByToken,
  hashPassword,
  issueSession,
  resolveSessionByToken,
  revokeOtherSessions,
  verifyPassword,
} from "@/server/auth";

import { resetDatabase } from "./db";
import { createTestUser } from "./factories";

beforeEach(async () => {
  await resetDatabase();
});

describe("password hashing", () => {
  it("never stores the plaintext and verifies the right password", async () => {
    const hash = await hashPassword("correct horse battery");
    expect(hash).not.toContain("correct horse battery");
    expect(hash.startsWith("$2")).toBe(true);
    await expect(verifyPassword(hash, "correct horse battery")).resolves.toBe(true);
    await expect(verifyPassword(hash, "wrong password")).resolves.toBe(false);
  });

  it("produces a different hash for the same password (salted)", async () => {
    const first = await hashPassword("password123");
    const second = await hashPassword("password123");
    expect(first).not.toBe(second);
  });
});

describe("sessions", () => {
  it("issues an opaque token and resolves it to the user", async () => {
    const user = await createTestUser({ fullName: "Ada Lovelace" });
    const { token } = await issueSession(user.id);

    expect(token.length).toBeGreaterThanOrEqual(32);

    const session = await resolveSessionByToken(token);
    expect(session?.user.id).toBe(user.id);
    expect(session?.user.fullName).toBe("Ada Lovelace");

    const stored = await prisma.session.findFirstOrThrow();
    expect(stored.tokenHash).not.toBe(token);
    expect(stored.tokenHash).toHaveLength(64);
  });

  it("rejects unknown and deleted tokens", async () => {
    const user = await createTestUser();
    const { token } = await issueSession(user.id);

    await expect(resolveSessionByToken("nope")).resolves.toBeNull();

    await deleteSessionByToken(token);
    await expect(resolveSessionByToken(token)).resolves.toBeNull();
  });

  it("treats an expired session as signed out and removes the row", async () => {
    const user = await createTestUser();
    const { token } = await issueSession(user.id);

    await prisma.session.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });

    await expect(resolveSessionByToken(token)).resolves.toBeNull();
    await expect(prisma.session.count()).resolves.toBe(0);
  });

  it("revoking other sessions keeps the current one", async () => {
    const user = await createTestUser();
    const current = await issueSession(user.id);
    await issueSession(user.id);
    await issueSession(user.id);

    const currentSession = await resolveSessionByToken(current.token);
    expect(currentSession).not.toBeNull();
    await revokeOtherSessions(user.id, currentSession!.sessionId);

    await expect(prisma.session.count()).resolves.toBe(1);
    await expect(resolveSessionByToken(current.token)).resolves.not.toBeNull();
  });
});
