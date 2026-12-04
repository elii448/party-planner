import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";

import { prisma } from "./db";

export const SESSION_COOKIE = "pp_session";
export const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days
const BCRYPT_ROUNDS = 12;

export type SessionUser = {
  id: string;
  fullName: string;
  username: string;
  email: string | null;
};

export type CurrentSession = {
  user: SessionUser;
  sessionId: string;
};

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export function verifyPassword(hash: string, password: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Persists a new session and returns the opaque token. Cookie handling is kept
 * out of this so the same logic is testable without a request context.
 */
export async function issueSession(
  userId: string,
): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await prisma.session.create({
    data: { tokenHash: hashSessionToken(token), userId, expiresAt },
  });

  return { token, expiresAt };
}

/** Resolves a session token to its user; expired sessions are deleted lazily. */
export async function resolveSessionByToken(
  token: string,
): Promise<CurrentSession | null> {
  const session = await prisma.session.findUnique({
    where: { tokenHash: hashSessionToken(token) },
    include: { user: true },
  });
  if (!session) return null;

  if (session.expiresAt.getTime() <= Date.now()) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
    return null;
  }

  return {
    sessionId: session.id,
    user: {
      id: session.user.id,
      fullName: session.user.fullName,
      username: session.user.username,
      email: session.user.email,
    },
  };
}

export async function deleteSessionByToken(token: string): Promise<void> {
  await prisma.session
    .deleteMany({ where: { tokenHash: hashSessionToken(token) } })
    .catch(() => undefined);
}

/** Creates a session row and sets the opaque cookie. Server actions only. */
export async function createSession(userId: string): Promise<void> {
  const { token, expiresAt } = await issueSession(userId);

  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

/**
 * Resolves the signed-in user from the cookie, or null. Safe to call from server
 * components: it never writes cookies.
 */
export async function getCurrentSession(): Promise<CurrentSession | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return resolveSessionByToken(token);
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  const session = await getCurrentSession();
  return session?.user ?? null;
}

/** Guard for pages: redirects to login (preserving the destination) when signed out. */
export async function requireUser(nextPath?: string): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) {
    const next = nextPath ? `?next=${encodeURIComponent(nextPath)}` : "";
    redirect(`/login${next}`);
  }
  return user;
}

/** Deletes the current session row and cookie. Server actions only. */
export async function destroySession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;

  if (token) {
    await deleteSessionByToken(token);
  }

  store.delete(SESSION_COOKIE);
}

/** Password changes should not leave old devices signed in. */
export async function revokeOtherSessions(
  userId: string,
  keepSessionId: string,
): Promise<void> {
  await prisma.session.deleteMany({
    where: { userId, id: { not: keepSessionId } },
  });
}
