"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  errorState,
  fieldErrorsFrom,
  readForm,
  successState,
  type ActionState,
} from "@/lib/action-state";
import { identitySuccessMessage } from "@/lib/labels";
import { changeIdentitySchema, changeNameSchema } from "@/lib/validation";
import { updateFullName, updateIdentity, type IdentityField } from "@/server/account";
import { getCurrentUser } from "@/server/auth";
import { rateLimit } from "@/server/rate-limit";

/** Matches the auth actions' window; enough for someone tidying their details. */
const CHANGE_WINDOW_MS = 15 * 60 * 1000;

/**
 * Your own name shows in the (app) layout header and on every party surface
 * other members read, so the layout scope is the honest one — the same call
 * `actions/tour.ts` makes for layout-level user data. `/account` prints the
 * value itself as well.
 */
function revalidateIdentity(): void {
  revalidatePath("/account");
  revalidatePath("/", "layout");
}

/** Reuses sign-up's wording so the same conflict reads the same everywhere. */
const conflictMessages: Record<IdentityField, string> = {
  username: "That username is taken.",
  email: "That email is already registered.",
};

export async function updateFullNameAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=%2Faccount");

  const values = readForm(formData);
  const echo = { fullName: values.fullName ?? "" };

  const parsed = changeNameSchema.safeParse(values);
  if (!parsed.success) {
    return errorState(
      "Check the highlighted fields.",
      fieldErrorsFrom(parsed.error),
      echo,
    );
  }

  if (!rateLimit(`account-name:${user.id}`, 20, CHANGE_WINDOW_MS).allowed) {
    return errorState("Too many changes. Try again in a few minutes.", undefined, echo);
  }

  const outcome = await updateFullName(user.id, parsed.data.fullName);
  if (outcome === "not_found") redirect("/login");
  if (outcome === "unchanged") return successState("Nothing to change.");

  revalidateIdentity();
  return successState("Name updated.");
}

export async function updateIdentityAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=%2Faccount");

  const values = readForm(formData);
  const echo = { username: values.username ?? "", email: values.email ?? "" };

  const parsed = changeIdentitySchema.safeParse(values);
  if (!parsed.success) {
    return errorState(
      "Check the highlighted fields.",
      fieldErrorsFrom(parsed.error),
      echo,
    );
  }

  // The conflict messages are a boolean oracle for "does this value exist", so
  // the authenticated bucket caps scripted enumeration and row churn.
  if (!rateLimit(`account-identity:${user.id}`, 10, CHANGE_WINDOW_MS).allowed) {
    return errorState("Too many changes. Try again in a few minutes.", undefined, echo);
  }

  const outcome = await updateIdentity(user.id, parsed.data);
  if (outcome.status === "not_found") redirect("/login");
  if (outcome.status === "unchanged") return successState("Nothing to change.");

  if (outcome.status === "conflict") {
    // An empty list means the row changed under us between the collision and
    // the re-read; there is no field to blame, so say so plainly.
    if (outcome.fields.length === 0) {
      return errorState("That change could not be saved. Try again.", undefined, echo);
    }

    const fieldErrors: Record<string, string> = {};
    for (const field of outcome.fields) fieldErrors[field] = conflictMessages[field];
    return errorState(undefined, fieldErrors, echo);
  }

  revalidateIdentity();
  return successState(identitySuccessMessage(user, outcome));
}
