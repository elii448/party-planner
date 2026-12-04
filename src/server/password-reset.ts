import { randomBytes } from "node:crypto";

import { normalizeEmail } from "@/lib/validation";

import { hashPassword, hashSessionToken } from "./auth";
import { prisma } from "./db";
import { sendPasswordResetEmail } from "./mail";

export const RESET_TOKEN_TTL_MINUTES = 60;
export const RESET_TOKEN_TTL_MS = RESET_TOKEN_TTL_MINUTES * 60 * 1000;

export type ResetRequestResult = { delivered: boolean };

export type ResetOutcome =
  | { status: "ok"; userId: string }
  | { status: "invalid" };


/**
 * Issues a fresh link for the account that owns `email`. An unknown address is a
 * deliberate no-op: the caller must never learn whether an account exists.
 * Requesting again invalidates every earlier link for that account.
 */
export async function requestPasswordReset(
  email: string,
  origin: string,
): Promise<ResetRequestResult> {
  const address = normalizeEmail(email);
  const user = await prisma.user.findUnique({ where: { email: address } });
  if (!user) return { delivered: false };

  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);

  await prisma.$transaction([
    // Housekeeping: expired rows are useless and would accumulate forever.
    prisma.passwordResetToken.deleteMany({ where: { expiresAt: { lt: new Date() } } }),
    prisma.passwordResetToken.create({
      data: { tokenHash, userId: user.id, expiresAt },
    }),
  ]);

  try {
    await sendPasswordResetEmail({
      to: address,
      fullName: user.fullName,
      resetUrl: `${origin}/reset-password/${token}`,
      expiresInMinutes: RESET_TOKEN_TTL_MINUTES,
    });
  } catch (error) {
    // The link never left, so drop it and leave any earlier one working.
    await prisma.passwordResetToken.deleteMany({ where: { tokenHash } });
    throw error;
  }

  // Retire earlier links only once this one has actually been delivered.
  await prisma.passwordResetToken.deleteMany({
    where: { userId: user.id, tokenHash: { not: tokenHash } },
  });

  return { delivered: true };
}

/** True when the link would still be accepted; drives the page's two states. */
export async function isResetTokenUsable(token: string): Promise<boolean> {
  const row = await prisma.passwordResetToken.findUnique({
    where: { tokenHash: hashSessionToken(token) },
    select: { expiresAt: true },
  });

  return row !== null && row.expiresAt.getTime() > Date.now();
}

/**
 * Claims the token, sets the new password, and signs the account out everywhere
 * in one transaction. The delete is the claim: a replayed link deletes nothing
 * and is refused.
 */
export async function resetPasswordWithToken(
  token: string,
  newPassword: string,
): Promise<ResetOutcome> {
  const row = await prisma.passwordResetToken.findUnique({
    where: { tokenHash: hashSessionToken(token) },
    select: { id: true, userId: true, expiresAt: true },
  });
  if (!row) return { status: "invalid" };

  if (row.expiresAt.getTime() <= Date.now()) {
    await prisma.passwordResetToken.deleteMany({ where: { id: row.id } });
    return { status: "invalid" };
  }

  // bcrypt is deliberately slow (~250 ms at cost 12); hashing inside the
  // transaction would pin a connection (and a pooler slot) for that long, so it
  // is computed before the transaction opens.
  const passwordHash = await hashPassword(newPassword);

  const claimed = await prisma.$transaction(async (tx) => {
    const deleted = await tx.passwordResetToken.deleteMany({ where: { id: row.id } });
    if (deleted.count !== 1) return false;

    await tx.user.update({ where: { id: row.userId }, data: { passwordHash } });
    await tx.session.deleteMany({ where: { userId: row.userId } });
    return true;
  });

  return claimed ? { status: "ok", userId: row.userId } : { status: "invalid" };
}
