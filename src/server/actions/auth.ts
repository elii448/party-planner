"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import {
  errorState,
  fieldErrorsFrom,
  readForm,
  safeRedirectPath,
  successState,
  type ActionState,
} from "@/lib/action-state";
import { changePasswordSchema, signInSchema, signUpSchema } from "@/lib/validation";
import {
  createSession,
  destroySession,
  getCurrentSession,
  hashPassword,
  revokeOtherSessions,
  verifyPassword,
} from "@/server/auth";
import { prisma } from "@/server/db";
import { rateLimit, resetRateLimit } from "@/server/rate-limit";

async function clientAddress(): Promise<string> {
  const headerList = await headers();
  const forwarded = headerList.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return headerList.get("x-real-ip") ?? "local";
}

export async function signUpAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const values = readForm(formData);
  const echo = { fullName: values.fullName ?? "", username: values.username ?? "" };

  const parsed = signUpSchema.safeParse(values);
  if (!parsed.success) {
    return errorState(
      "Check the highlighted fields.",
      fieldErrorsFrom(parsed.error),
      echo,
    );
  }

  const { fullName, username, password } = parsed.data;

  const existing = await prisma.user.findUnique({ where: { username } });
  if (existing) {
    return errorState(undefined, { username: "That username is taken." }, echo);
  }

  const passwordHash = await hashPassword(password);

  let userId: string;
  try {
    const user = await prisma.user.create({
      data: { fullName, username, passwordHash },
    });
    userId = user.id;
  } catch (error) {
    // Unique-constraint race: another request took the username.
    if ((error as { code?: string }).code === "P2002") {
      return errorState(undefined, { username: "That username is taken." }, echo);
    }
    throw error;
  }

  await createSession(userId);
  redirect("/parties");
}

export async function signInAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const values = readForm(formData);
  const echo = { username: values.username ?? "", next: values.next ?? "" };

  const parsed = signInSchema.safeParse(values);
  if (!parsed.success) {
    return errorState(
      "Check the highlighted fields.",
      fieldErrorsFrom(parsed.error),
      echo,
    );
  }

  const { username, password, next } = parsed.data;
  const limitKey = `login:${username}:${await clientAddress()}`;
  const limit = rateLimit(limitKey);
  if (!limit.allowed) {
    return errorState("Too many attempts. Try again in a few minutes.", undefined, echo);
  }

  const user = await prisma.user.findUnique({ where: { username } });
  const valid = user ? await verifyPassword(user.passwordHash, password) : false;

  if (!user || !valid) {
    return errorState("Incorrect username or password.", undefined, echo);
  }

  resetRateLimit(limitKey);
  await createSession(user.id);

  redirect(safeRedirectPath(next) ?? "/parties");
}

export async function signOutAction(): Promise<void> {
  await destroySession();
  redirect("/login");
}

export async function changePasswordAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const session = await getCurrentSession();
  if (!session) redirect("/login");

  const values = readForm(formData);
  const parsed = changePasswordSchema.safeParse(values);
  if (!parsed.success) {
    return errorState("Check the highlighted fields.", fieldErrorsFrom(parsed.error));
  }

  const { currentPassword, newPassword } = parsed.data;
  const record = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { passwordHash: true },
  });
  if (!record) redirect("/login");

  const valid = await verifyPassword(record.passwordHash, currentPassword);
  if (!valid) {
    return errorState(undefined, {
      currentPassword: "That is not your current password.",
    });
  }

  await prisma.user.update({
    where: { id: session.user.id },
    data: { passwordHash: await hashPassword(newPassword) },
  });
  await revokeOtherSessions(session.user.id, session.sessionId);

  return successState("Password changed. Other devices have been signed out.");
}
