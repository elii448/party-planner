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
import { resolveAppOrigin, type OriginResolution } from "@/lib/app-origin";
import {
  changePasswordSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  signInSchema,
  signUpSchema,
} from "@/lib/validation";
import {
  createSession,
  destroySession,
  getCurrentSession,
  hashPassword,
  revokeOtherSessions,
  verifyPassword,
} from "@/server/auth";
import { prisma } from "@/server/db";
import { checkMailConfig, MailConfigError } from "@/server/mail";
import { requestPasswordReset, resetPasswordWithToken } from "@/server/password-reset";
import { rateLimit, resetRateLimit } from "@/server/rate-limit";

async function clientAddress(): Promise<string> {
  const headerList = await headers();
  const forwarded = headerList.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return headerList.get("x-real-ip") ?? "local";
}

/** Maps whichever unique column was taken back to the field that owns it. */
async function takenFieldErrors(
  username: string,
  email: string,
): Promise<Record<string, string>> {
  const taken = await prisma.user.findFirst({
    where: { OR: [{ username }, { email }] },
    select: { username: true, email: true },
  });
  if (!taken) return {};

  const fieldErrors: Record<string, string> = {};
  if (taken.username === username) fieldErrors.username = "That username is taken.";
  if (taken.email === email) fieldErrors.email = "That email is already registered.";
  return fieldErrors;
}

/** Resolves the absolute origin for the emailed link, or explains why it cannot. */
async function requestOrigin(): Promise<OriginResolution> {
  const headerList = await headers();
  return resolveAppOrigin({
    configured: process.env.APP_ORIGIN,
    nodeEnv: process.env.NODE_ENV,
    requestHost: headerList.get("x-forwarded-host") ?? headerList.get("host"),
    requestProtocol: headerList.get("x-forwarded-proto"),
  });
}

export async function signUpAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const values = readForm(formData);
  const echo = {
    fullName: values.fullName ?? "",
    username: values.username ?? "",
    email: values.email ?? "",
  };

  const parsed = signUpSchema.safeParse(values);
  if (!parsed.success) {
    return errorState(
      "Check the highlighted fields.",
      fieldErrorsFrom(parsed.error),
      echo,
    );
  }

  const { fullName, username, email, password } = parsed.data;

  const taken = await takenFieldErrors(username, email);
  if (Object.keys(taken).length > 0) {
    return errorState(undefined, taken, echo);
  }

  const passwordHash = await hashPassword(password);

  let userId: string;
  try {
    const user = await prisma.user.create({
      data: { fullName, username, email, passwordHash },
    });
    userId = user.id;
  } catch (error) {
    // Unique-constraint race: another request took the username or the email.
    if ((error as { code?: string }).code === "P2002") {
      const raced = await takenFieldErrors(username, email);
      // The re-read can miss the row the write just collided with; never
      // return an error state with no message and no field.
      return Object.keys(raced).length > 0
        ? errorState(undefined, raced, echo)
        : errorState(
            "That account already exists. Try a different username or email.",
            undefined,
            echo,
          );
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

/** Deliberately says the same thing whether or not the address has an account. */
const RESET_REQUESTED_MESSAGE =
  "If that email is registered, we sent a link to reset the password.";

export async function requestPasswordResetAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const values = readForm(formData);
  const echo = { email: values.email ?? "" };

  const parsed = forgotPasswordSchema.safeParse(values);
  if (!parsed.success) {
    return errorState(
      "Check the highlighted fields.",
      fieldErrorsFrom(parsed.error),
      echo,
    );
  }

  const address = await clientAddress();
  // The per-address bucket alone is trivially rotated (the address is chosen by
  // the caller), so a per-IP ceiling caps enumeration and mail volume too.
  const limited =
    !rateLimit(`reset-ip:${address}`, 50, 15 * 60 * 1000).allowed ||
    !rateLimit(`reset-request:${parsed.data.email}:${address}`, 5, 15 * 60 * 1000).allowed;
  if (limited) {
    return errorState("Too many requests. Try again in a few minutes.", undefined, echo);
  }

  // Resolved outside the catch: a broken origin is a broken deployment and must
  // not be reported as a successful send. The reader gets a plain refusal; the
  // log names the variable and the value that broke it, which is the only place
  // an operator can see it.
  const origin = await requestOrigin();
  if (!origin.ok) {
    console.error(`password reset is unavailable: ${origin.reason}`);
    return errorState(
      "Password reset is unavailable right now. Please try again later.",
      undefined,
      echo,
    );
  }
  if (origin.normalised) {
    console.warn(`password reset: APP_ORIGIN normalised to ${origin.normalised}`);
  }

  // Checked before the address is looked up: a transport that cannot deliver must
  // refuse every address identically, or only the accounts that exist would fail.
  const mail = checkMailConfig();
  if (!mail.ok) {
    console.error(`password reset is unavailable: ${mail.reason}`);
    return errorState(
      "Password reset is unavailable right now. Please try again later.",
      undefined,
      echo,
    );
  }

  try {
    await requestPasswordReset(parsed.data.email, origin.origin);
  } catch (error) {
    if (error instanceof MailConfigError) throw error;
    // A send fault must not reveal whether the account exists.
    console.error("password reset mail failed", error);
  }

  return successState(RESET_REQUESTED_MESSAGE);
}

export async function resetPasswordAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const values = readForm(formData);
  const parsed = resetPasswordSchema.safeParse(values);
  if (!parsed.success) {
    // A token problem is not a field the reader can correct; say what it means.
    const tokenProblem = parsed.error.issues.some((issue) => issue.path[0] === "token");
    if (tokenProblem) {
      return errorState("This reset link is not valid. Request a new one.");
    }
    return errorState("Check the highlighted fields.", fieldErrorsFrom(parsed.error));
  }

  // bcrypt runs only for a token that still exists, and this bounds how many
  // hashes one client can set off with a single valid link.
  if (!rateLimit(`reset-submit:${await clientAddress()}`, 30, 15 * 60 * 1000).allowed) {
    return errorState("Too many attempts. Try again in a few minutes.");
  }

  const outcome = await resetPasswordWithToken(
    parsed.data.token,
    parsed.data.newPassword,
  );
  if (outcome.status !== "ok") {
    return errorState("This reset link is not valid. Request a new one.");
  }

  redirect("/login?reset=1");
}
