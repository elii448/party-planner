import { normalizeEmail } from "@/lib/validation";

import { prisma } from "./db";
import { sendEmailChangedNotice } from "./mail";

/** The outcome of a display-name change; the action turns it into an ActionState. */
export type NameUpdateResult = "ok" | "unchanged" | "not_found";

/**
 * A display name is free-form: trimming it is the only normalisation, and
 * re-submitting the current name is a no-op rather than a write. The rule lives
 * here so it is testable without a request context.
 */
export async function updateFullName(
  userId: string,
  fullName: string,
): Promise<NameUpdateResult> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { fullName: true },
  });
  if (!user) return "not_found";

  const name = fullName.trim();
  if (name === user.fullName) return "unchanged";

  await prisma.user.update({ where: { id: userId }, data: { fullName: name } });
  return "ok";
}

export type IdentityField = "username" | "email";

export type IdentityInput = {
  username: string;
  /** `null` means "no recovery address"; a blank string is normalised to it too. */
  email: string | null;
};

/**
 * A discriminated result rather than a thrown `DomainError`: a conflict can name
 * more than one field, and the action has to render a message per field.
 */
export type IdentityResult =
  | { status: "ok"; username: string; email: string | null }
  | { status: "unchanged" }
  | { status: "conflict"; fields: IdentityField[] }
  | { status: "not_found" };

/**
 * The rule: the sign-in identifier and the recovery address are unique across
 * accounts. The caller's own row is never a conflict with itself, a blank
 * address means `null`, and a uniqueness race is re-read instead of surfaced.
 *
 * Only the values that actually changed are written: a stale form must not
 * revert a field it was not editing.
 */
export async function updateIdentity(
  userId: string,
  input: IdentityInput,
): Promise<IdentityResult> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { fullName: true, username: true, email: true },
  });
  if (!user) return { status: "not_found" };

  const username = input.username.trim().toLowerCase();
  const email =
    input.email === null || input.email.trim() === "" ? null : normalizeEmail(input.email);

  const changed: IdentityField[] = [];
  if (username !== user.username) changed.push("username");
  if (email !== user.email) changed.push("email");
  if (changed.length === 0) return { status: "unchanged" };

  const taken = await takenIdentityFields(userId, { username, email }, changed);
  if (taken.length > 0) return { status: "conflict", fields: taken };

  const data: { username?: string; email?: string | null } = {};
  if (changed.includes("username")) data.username = username;
  if (changed.includes("email")) data.email = email;

  const previousEmail = user.email;

  try {
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data });
      // A reset link is bound to the account, not the address, so an address
      // change must retire links minted for the old one in the same write.
      if (changed.includes("email")) {
        await tx.passwordResetToken.deleteMany({ where: { userId } });
      }
    });
  } catch (error) {
    // Unique-constraint race: another account claimed one of these values
    // between the pre-check and the write. Re-read so the reader still gets a
    // field-level message rather than a raw P2002.
    if ((error as { code?: string }).code === "P2002") {
      return {
        status: "conflict",
        fields: await takenIdentityFields(userId, { username, email }, changed),
      };
    }
    throw error;
  }

  // Tell the address that was just dropped. A change of recovery address is
  // otherwise silent, and silence is what lets a hijacked session go unnoticed.
  if (changed.includes("email") && previousEmail !== null) {
    try {
      await sendEmailChangedNotice({
        to: previousEmail,
        fullName: user.fullName,
        nextEmail: email,
      });
    } catch (error) {
      // The write is committed and the user is not at fault; log for the
      // operator rather than reporting the whole change as failed.
      console.error("sign-in email change notice failed", error);
    }
  }

  return { status: "ok", username, email };
}

/**
 * Which of the changed fields another account already owns. `fields` is the set
 * worth checking, so an unchanged value costs no query and the caller's own row
 * can never collide with itself.
 */
async function takenIdentityFields(
  userId: string,
  candidate: { username: string; email: string | null },
  fields: IdentityField[],
): Promise<IdentityField[]> {
  const taken: IdentityField[] = [];

  if (fields.includes("username")) {
    const takenUsername = await prisma.user.findFirst({
      where: { username: candidate.username, id: { not: userId } },
      select: { id: true },
    });
    if (takenUsername) taken.push("username");
  }

  if (fields.includes("email") && candidate.email !== null) {
    const takenEmail = await prisma.user.findFirst({
      where: { email: candidate.email, id: { not: userId } },
      select: { id: true },
    });
    if (takenEmail) taken.push("email");
  }

  return taken;
}
